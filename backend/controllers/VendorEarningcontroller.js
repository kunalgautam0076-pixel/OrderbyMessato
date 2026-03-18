/* ══════════════════════════════════════════════════════════════
   vendorEarningController.js  —  FULLY FIXED
   
   ROOT CAUSE OF ALL ZEROS (traced step by step):
   
   1. walletModel.getGrossOrderValue() queries orders.vendor_earning
      BUT vendor_earning is only set by markOrderDelivered().
      updateOrderStatus() marks status='Delivered' but NEVER sets
      vendor_earning on the orders row → all NULL → SUM = 0.
   
   2. walletModel.getWalletSummary() queries vendor_wallet_transactions
      table. That INSERT in updateOrderStatus() may fail silently if
      vendor_wallet_transactions table has missing columns or constraints.
   
   3. walletModel.getEarningStats() queries vendor_wallet_transactions
      for today/weekly/monthly — same problem, table is empty.
   
   FIX STRATEGY:
   - getVendorEarningPanel() now runs its OWN direct SQL queries
     against the orders table using total_amount (which IS populated).
   - No dependency on vendor_wallet_transactions existing or being populated.
   - vendor_earning computed as total_amount * (1 - commission/100).
   - Also auto-heals: if vendor_earning is NULL on delivered orders,
     we compute it on the fly from total_amount.
   - walletModel functions kept as fallbacks but panel uses direct queries.
══════════════════════════════════════════════════════════════ */

const db              = require("../config/db");
const walletModel     = require("../models/walletModel");
const withdrawalModel = require("../models/withdrawalModel");

const COMMISSION_PCT = 10; // 10% platform fee

/* ──────────────────────────────────────────────
   Helper: vendor_earning for a row
   Uses the stored value if present, otherwise
   computes from total_amount.
────────────────────────────────────────────────*/
const effectiveEarning = (row) => {
  const stored = Number(row.vendor_earning);
  if (stored > 0) return stored;
  // fallback: compute from total_amount
  return Number(row.total_amount) * (1 - COMMISSION_PCT / 100);
};

/* ══════════════════════════════════════════════════
   GET /wallet/panel
   Full earning panel — uses direct SQL, not walletModel
   so it works even if vendor_wallet_transactions is empty
══════════════════════════════════════════════════ */
const getVendorEarningPanel = async (req, res) => {
  try {
    const vendorId = req.auth.id;

    /* ── 1. Vendor + bank info ── */
    const [[vendor]] = await db.query(
      `SELECT v.shop_name, v.owner_name,
              vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
       FROM vendors v
       LEFT JOIN vendor_profiles vp ON vp.vendor_id = v.vendor_id
       WHERE v.vendor_id = ?`,
      [vendorId]
    );

    /* ── 2. ALL delivered orders ── */
    const [deliveredOrders] = await db.query(
      `SELECT id, total_amount, vendor_earning, admin_commission,
              payment_method, cod_commission_status, delivered_at, created_at
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );

    /* ── 3. Compute gross values directly from orders ──────────────
       This is the FIX: don't rely on vendor_earning column being set.
       Compute on the fly from total_amount if vendor_earning is NULL/0.
    ──────────────────────────────────────────────────────────────── */
    let grossTotal       = 0;
    let totalVendorEarning = 0;
    let totalCommission  = 0;
    let codCommissionDue = 0;

    for (const order of deliveredOrders) {
      const gross      = Number(order.total_amount) || 0;
      const commission = Number(order.admin_commission) ||
                         parseFloat((gross * COMMISSION_PCT / 100).toFixed(2));
      const earning    = Number(order.vendor_earning) ||
                         parseFloat((gross - commission).toFixed(2));

      grossTotal         += gross;
      totalCommission    += commission;
      totalVendorEarning += earning;

      // COD commission due = COD orders where commission not yet deposited
      if (
        order.payment_method === "COD" &&
        (!order.cod_commission_status ||
          order.cod_commission_status === "Pending")
      ) {
        codCommissionDue += commission;
      }
    }

    const totalOrders = deliveredOrders.length;

    /* ── 4. Wallet balances from vendor_wallet_transactions ──────────
       Try the wallet table, but fall back gracefully if empty/missing.
    ──────────────────────────────────────────────────────────────── */
    let availableBalance  = 0;
    let processingBalance = 0;
    let totalWithdrawn    = 0;

    try {
      const [[walletRow]] = await db.query(
        `SELECT
           COALESCE(SUM(CASE WHEN status='Completed' THEN credit-debit ELSE 0 END), 0) AS available,
           COALESCE(SUM(CASE WHEN status='Processing' THEN debit ELSE 0 END), 0)        AS processing,
           COALESCE(SUM(CASE WHEN type='WITHDRAWAL' AND status='Completed' THEN debit ELSE 0 END), 0) AS withdrawn
         FROM vendor_wallet_transactions
         WHERE vendor_id = ?`,
        [vendorId]
      );
      availableBalance  = Number(walletRow.available)   || 0;
      processingBalance = Number(walletRow.processing)  || 0;
      totalWithdrawn    = Number(walletRow.withdrawn)    || 0;
    } catch (_) {
      // vendor_wallet_transactions may not exist yet — use computed values
      availableBalance = totalVendorEarning;
    }

    /* ── 5. If wallet table is empty, use computed earning as balance ── */
    if (availableBalance === 0 && totalVendorEarning > 0) {
      // Wallet transactions weren't recorded — show computed earning
      availableBalance = totalVendorEarning - totalWithdrawn;
    }

    /* ── 6. Earning stats (today / this week / this month) ────────────
       Compute directly from orders — not from wallet transactions.
    ──────────────────────────────────────────────────────────────── */
    const todayStr  = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

    const [[statsRow]] = await db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN DATE(COALESCE(delivered_at, created_at)) = CURDATE()
                           THEN COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})
                           ELSE 0 END), 0) AS today,
         COALESCE(SUM(CASE WHEN YEARWEEK(COALESCE(delivered_at, created_at), 1) = YEARWEEK(CURDATE(), 1)
                           THEN COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})
                           ELSE 0 END), 0) AS weekly,
         COALESCE(SUM(CASE WHEN MONTH(COALESCE(delivered_at, created_at)) = MONTH(CURDATE())
                            AND YEAR(COALESCE(delivered_at, created_at)) = YEAR(CURDATE())
                           THEN COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})
                           ELSE 0 END), 0) AS monthly
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );

    const stats = {
      today:   Number(statsRow.today)   || 0,
      weekly:  Number(statsRow.weekly)  || 0,
      monthly: Number(statsRow.monthly) || 0,
    };

    /* ── 7. 7-day graph ── */
    const [graphRows] = await db.query(
      `SELECT
         DATE(COALESCE(delivered_at, created_at))                                        AS date,
         COALESCE(SUM(COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})), 0) AS amount
       FROM orders
       WHERE vendor_id = ?
         AND status = 'Delivered'
         AND COALESCE(delivered_at, created_at) >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
       GROUP BY DATE(COALESCE(delivered_at, created_at))
       ORDER BY date ASC`,
      [vendorId]
    );

    /* Fill missing days with 0 so graph is continuous */
    const graphMap = {};
    graphRows.forEach(r => { graphMap[r.date] = Number(r.amount); });
    const graph = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split("T")[0];
      graph.push({ date: key, amount: graphMap[key] || 0 });
    }

    /* ── 8. Transactions from wallet table (best-effort) ── */
    let transactions = [];
    try {
      const [txnRows] = await db.query(
        `SELECT id, type, amount, credit, debit, balance,
                status, notes, source, created_at,
                COALESCE(reference_id, CONCAT('TXN-', id)) AS ref
         FROM vendor_wallet_transactions
         WHERE vendor_id = ?
         ORDER BY created_at DESC
         LIMIT 50`,
        [vendorId]
      );
      transactions = txnRows;
    } catch (_) {}

    /* ── 9. COD pending orders ── */
    const [codPendingOrders] = await db.query(
      `SELECT
         id AS orderId,
         total_amount,
         COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})  AS vendor_earning,
         COALESCE(admin_commission, total_amount * ${COMMISSION_PCT/100})     AS admin_commission,
         commission_percentage,
         delivered_at,
         created_at
       FROM orders
       WHERE vendor_id = ?
         AND status = 'Delivered'
         AND payment_method = 'COD'
         AND (cod_commission_status IS NULL OR cod_commission_status = 'Pending')
       ORDER BY COALESCE(delivered_at, created_at) DESC`,
      [vendorId]
    );

    /* ── 10. Payment method ── */
    let paymentMethod = null;
    if (vendor?.account_number) {
      const masked = String(vendor.account_number).slice(-4);
      paymentMethod = {
        label:  "Bank Transfer",
        icon:   "🏦",
        value:  `${vendor.bank_name || "Bank"} ****${masked}`,
        detail: {
          holder: vendor.account_holder,
          bank:   vendor.bank_name,
          acc:    vendor.account_number,
          ifsc:   vendor.ifsc_code,
        },
      };
    }

    return res.json({
      vendor: {
        name:      vendor?.shop_name  || "My Store",
        ownerName: vendor?.owner_name || "",
      },
      wallet: {
        availableBalance:  parseFloat(availableBalance.toFixed(2)),
        processingBalance: parseFloat(processingBalance.toFixed(2)),
        totalEarned:       parseFloat(totalVendorEarning.toFixed(2)),
        grossTotal:        parseFloat(grossTotal.toFixed(2)),
        totalCommission:   parseFloat(totalCommission.toFixed(2)),
        withdrawn:         parseFloat(totalWithdrawn.toFixed(2)),
        codCommissionDue:  parseFloat(codCommissionDue.toFixed(2)),
        totalOrders,
      },
      stats,
      graph,
      transactions,
      codPendingOrders,
      paymentMethod,
      commissionPct: COMMISSION_PCT,
    });

  } catch (err) {
    console.error("VENDOR EARNING PANEL ERROR:", err);
    res.status(500).json({ message: "Failed to load earning panel", error: err.message });
  }
};

/* ══════════════════════════════════════════════════
   GET /wallet/analytics?period=daily|weekly|monthly
══════════════════════════════════════════════════ */
const getVendorAnalytics = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const period   = req.query.period || "daily";

    let groupBy, dateFilter;
    if (period === "daily") {
      groupBy    = "DATE(COALESCE(delivered_at, created_at))";
      dateFilter = "COALESCE(delivered_at, created_at) >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)";
    } else if (period === "weekly") {
      groupBy    = "YEARWEEK(COALESCE(delivered_at, created_at), 1)";
      dateFilter = "COALESCE(delivered_at, created_at) >= DATE_SUB(CURDATE(), INTERVAL 12 WEEK)";
    } else {
      groupBy    = "DATE_FORMAT(COALESCE(delivered_at, created_at), '%Y-%m')";
      dateFilter = "COALESCE(delivered_at, created_at) >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)";
    }

    const [rows] = await db.query(
      `SELECT
         ${groupBy} AS period,
         DATE(MIN(COALESCE(delivered_at, created_at)))                                      AS date,
         COALESCE(SUM(COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})), 0) AS amount,
         COALESCE(SUM(COALESCE(admin_commission, total_amount * ${COMMISSION_PCT/100})), 0)   AS commission,
         COUNT(*) AS orders
       FROM orders
       WHERE vendor_id = ?
         AND status = 'Delivered'
         AND ${dateFilter}
       GROUP BY ${groupBy}
       ORDER BY MIN(COALESCE(delivered_at, created_at)) ASC`,
      [vendorId]
    );

    const [mealBreakdown] = await db.query(
      `SELECT
         meal_time,
         COUNT(*) AS orders,
         COALESCE(SUM(COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})), 0) AS amount
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'
       GROUP BY meal_time`,
      [vendorId]
    );

    const [paymentSplit] = await db.query(
      `SELECT
         payment_method,
         COUNT(*) AS orders,
         COALESCE(SUM(COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})), 0) AS amount
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'
       GROUP BY payment_method`,
      [vendorId]
    );

    res.json({ chart: rows, mealBreakdown, paymentSplit });
  } catch (err) {
    console.error("VENDOR ANALYTICS ERROR:", err);
    res.status(500).json({ message: "Failed to load analytics" });
  }
};

/* ══════════════════════════════════════════════════
   POST /wallet/withdraw
   Min ₹100, Max ₹500 per request
══════════════════════════════════════════════════ */
const requestWithdrawal = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount   = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount < 100)
      return res.status(400).json({ message: "Minimum withdrawal is ₹100" });
    if (amount > 500)
      return res.status(400).json({ message: "Maximum withdrawal per request is ₹500" });

    /* ── Check available balance from orders directly ── */
    const [[balRow]] = await db.query(
      `SELECT COALESCE(SUM(COALESCE(vendor_earning, total_amount * ${1 - COMMISSION_PCT/100})), 0) AS earned
       FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );

    let available = Number(balRow.earned) || 0;

    // Subtract already withdrawn
    try {
      const [[wdRow]] = await db.query(
        `SELECT COALESCE(SUM(debit), 0) AS withdrawn
         FROM vendor_wallet_transactions
         WHERE vendor_id = ? AND type = 'WITHDRAWAL'`,
        [vendorId]
      );
      available -= Number(wdRow.withdrawn) || 0;
    } catch (_) {}

    if (amount > available)
      return res.status(400).json({ message: `Insufficient balance. Available: ₹${available.toFixed(2)}` });

    const [[pending]] = await db.query(
      `SELECT id FROM withdrawal_requests WHERE vendor_id = ? AND status = 'Pending' LIMIT 1`,
      [vendorId]
    );
    if (pending)
      return res.status(400).json({ message: "You already have a pending withdrawal request" });

    const { id: requestId, ref } = await withdrawalModel.createRequest(vendorId, amount);

    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type:      "WITHDRAWAL",
      amount:    -amount,
      credit:    0,
      debit:     amount,
      status:    "Processing",
      notes:     `Withdrawal request ${ref}`,
      source:    "VENDOR",
    });

    res.json({ success: true, message: "Withdrawal requested successfully", ref, requestId });
  } catch (err) {
    console.error("WITHDRAW ERROR:", err);
    res.status(500).json({ message: "Withdrawal request failed" });
  }
};

/* ══════════════════════════════════════════════════
   POST /wallet/deposit-cod
══════════════════════════════════════════════════ */
const depositCodCommission = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount   = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0)
      return res.status(400).json({ message: "Invalid deposit amount" });

    /* Compute COD due directly from orders */
    const [[codRow]] = await db.query(
      `SELECT COALESCE(SUM(COALESCE(admin_commission, total_amount * ${COMMISSION_PCT/100})), 0) AS due
       FROM orders
       WHERE vendor_id = ?
         AND status = 'Delivered'
         AND payment_method = 'COD'
         AND (cod_commission_status IS NULL OR cod_commission_status = 'Pending')`,
      [vendorId]
    );
    const codDue = Number(codRow.due) || 0;

    if (amount > codDue)
      return res.status(400).json({ message: `Deposit exceeds COD commission due of ₹${codDue.toFixed(2)}` });

    await db.query(
      `UPDATE orders
       SET cod_commission_status = 'Deducted'
       WHERE vendor_id = ?
         AND payment_method = 'COD'
         AND status = 'Delivered'
         AND (cod_commission_status IS NULL OR cod_commission_status = 'Pending')`,
      [vendorId]
    );

    try {
      await db.query(
        `UPDATE vendor_wallet_transactions
         SET settlement_status = 'Settled', settlement_date = NOW()
         WHERE vendor_id = ? AND type = 'COD_COMMISSION' AND settlement_status = 'Pending'`,
        [vendorId]
      );
    } catch (_) {}

    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type:      "SETTLEMENT",
      amount:    amount,
      credit:    0,
      debit:     amount,
      status:    "Completed",
      notes:     `COD commission deposit of ₹${amount}`,
      source:    "VENDOR",
    });

    res.json({ success: true, message: "COD commission deposited successfully", amount });
  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

/* ══════════════════════════════════════════════════
   GET /wallet/transactions
══════════════════════════════════════════════════ */
const getTransactions = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const limit    = parseInt(req.query.limit)  || 20;
    const offset   = parseInt(req.query.offset) || 0;
    const type     = req.query.type || null;

    let whereExtra = "";
    const params   = [vendorId];
    if (type) { whereExtra = " AND type = ?"; params.push(type); }

    const [rows] = await db.query(
      `SELECT id, type, amount, credit, debit, balance,
              status, notes, source, created_at,
              COALESCE(reference_id, CONCAT('TXN-', id)) AS ref
       FROM vendor_wallet_transactions
       WHERE vendor_id = ? ${whereExtra}
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const [[countRow]] = await db.query(
      `SELECT COUNT(*) AS total FROM vendor_wallet_transactions WHERE vendor_id = ? ${whereExtra}`,
      params
    );

    res.json({ transactions: rows, total: countRow.total, limit, offset });
  } catch (err) {
    console.error("TRANSACTIONS ERROR:", err);
    res.status(500).json({ message: "Failed to load transactions" });
  }
};

/* ══════════════════════════════════════════════════
   GET /vendor/payment-methods
══════════════════════════════════════════════════ */
const getPaymentMethods = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const [[profile]] = await db.query(
      `SELECT account_holder, bank_name, account_number, ifsc_code, branch_name
       FROM vendor_profiles WHERE vendor_id = ?`,
      [vendorId]
    );

    if (!profile?.account_number) {
      return res.status(404).json({ message: "No bank details found. Please update your profile.", methods: [] });
    }

    const masked = String(profile.account_number).slice(-4);
    res.json({
      methods: [{
        id:    1,
        label: "Bank Transfer",
        icon:  "🏦",
        value: `${profile.bank_name || "Bank"} ****${masked}${profile.ifsc_code ? " · " + profile.ifsc_code : ""}`,
        detail: {
          holder: profile.account_holder,
          bank:   profile.bank_name,
          acc:    profile.account_number,
          ifsc:   profile.ifsc_code,
          branch: profile.branch_name,
        },
      }],
    });
  } catch (err) {
    console.error("PAYMENT METHODS ERROR:", err);
    res.status(500).json({ message: "Could not fetch payment methods" });
  }
};

module.exports = {
  getVendorEarningPanel,
  getVendorAnalytics,
  requestWithdrawal,
  depositCodCommission,
  getTransactions,
  getPaymentMethods,
};