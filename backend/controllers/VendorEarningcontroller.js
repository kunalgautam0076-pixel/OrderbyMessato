const db            = require("../config/db");
const walletModel   = require("../models/walletModel");
const withdrawalModel = require("../models/withdrawalModel");

/* ─────────────────────────────────────────────────────
   vendorEarningController.js
   Handles all vendor-side earning / wallet endpoints
───────────────────────────────────────────────────── */

/* ══════════════════════════════════════════════════
   GET /wallet/panel
   Full earning panel data for vendor dashboard
══════════════════════════════════════════════════ */
const getVendorEarningPanel = async (req, res) => {
  try {
    const vendorId = req.auth.id;

    /* ── Vendor basic info ── */
    const [[vendor]] = await db.query(
      `SELECT v.shop_name, v.owner_name,
              vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
       FROM vendors v
       LEFT JOIN vendor_profiles vp ON vp.vendor_id = v.vendor_id
       WHERE v.vendor_id = ?`,
      [vendorId]
    );

    /* ── Wallet balances ── */
    const walletSummary   = await walletModel.getWalletSummary(vendorId);
    const codCommissionDue = await walletModel.getCodCommissionDue(vendorId);
    const totalWithdrawn  = await walletModel.getTotalWithdrawn(vendorId);
    const grossData       = await walletModel.getGrossOrderValue(vendorId);

    /* ── Earning stats ── */
    const stats = await walletModel.getEarningStats(vendorId);

    /* ── 7-day graph ── */
    const graph = await walletModel.getGraphData(vendorId);

    /* ── Recent transactions ── */
    const transactions = await walletModel.getTransactions(vendorId, 30);

    /* ── COD pending orders ── */
    const codPendingOrders = await walletModel.getCodPendingOrders(vendorId);

    /* ── Payment method (bank details) ── */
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

    res.json({
      vendor: {
        name:      vendor?.shop_name  || "My Store",
        ownerName: vendor?.owner_name || "",
      },
      wallet: {
        availableBalance:  Number(walletSummary.availableBalance),
        processingBalance: Number(walletSummary.processingBalance),
        totalEarned:       Number(grossData.totalVendorEarning),
        grossTotal:        Number(grossData.grossTotal),
        totalCommission:   Number(grossData.totalCommission),
        withdrawn:         totalWithdrawn,
        codCommissionDue,
        totalOrders:       Number(grossData.totalOrders),
      },
      stats,
      graph,
      transactions,
      codPendingOrders,
      paymentMethod,
    });
  } catch (err) {
    console.error("VENDOR EARNING PANEL ERROR:", err);
    res.status(500).json({ message: "Failed to load earning panel" });
  }
};

/* ══════════════════════════════════════════════════
   GET /wallet/analytics?period=daily|weekly|monthly
   Analytics data for charts
══════════════════════════════════════════════════ */
const getVendorAnalytics = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const period   = req.query.period || "daily";

    let groupBy, dateFilter;

    if (period === "daily") {
      groupBy    = "DATE(delivered_at)";
      dateFilter = "delivered_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)";
    } else if (period === "weekly") {
      groupBy    = "YEARWEEK(delivered_at, 1)";
      dateFilter = "delivered_at >= DATE_SUB(CURDATE(), INTERVAL 12 WEEK)";
    } else {
      groupBy    = "DATE_FORMAT(delivered_at, '%Y-%m')";
      dateFilter = "delivered_at >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)";
    }

    const [rows] = await db.query(
      `SELECT
         ${groupBy}                        AS period,
         DATE(MIN(delivered_at))           AS date,
         COALESCE(SUM(vendor_earning), 0)  AS amount,
         COALESCE(SUM(admin_commission), 0) AS commission,
         COUNT(*)                           AS orders
       FROM orders
       WHERE vendor_id = ?
         AND status = 'Delivered'
         AND ${dateFilter}
       GROUP BY ${groupBy}
       ORDER BY MIN(delivered_at) ASC`,
      [vendorId]
    );

    /* ── Meal type breakdown ── */
    const [mealBreakdown] = await db.query(
      `SELECT
         meal_time,
         COUNT(*) AS orders,
         COALESCE(SUM(vendor_earning), 0) AS amount
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'
       GROUP BY meal_time`,
      [vendorId]
    );

    /* ── Payment method split ── */
    const [paymentSplit] = await db.query(
      `SELECT
         payment_method,
         COUNT(*) AS orders,
         COALESCE(SUM(vendor_earning), 0) AS amount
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
   Vendor requests a withdrawal
   Rules: Min ₹100, Max ₹500 per request
══════════════════════════════════════════════════ */
const requestWithdrawal = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount   = Number(req.body.amount);

    /* ── Validation ── */
    if (!amount || isNaN(amount) || amount < 100)
      return res.status(400).json({ message: "Minimum withdrawal is ₹100" });
    if (amount > 500)
      return res.status(400).json({ message: "Maximum withdrawal per request is ₹500" });

    /* ── Check balance ── */
    const wallet = await walletModel.getWalletSummary(vendorId);
    if (amount > Number(wallet.availableBalance))
      return res.status(400).json({ message: "Insufficient available balance" });

    /* ── Check for already pending withdrawal ── */
    const [[pending]] = await db.query(
      `SELECT id FROM withdrawal_requests
       WHERE vendor_id = ? AND status = 'Pending'
       LIMIT 1`,
      [vendorId]
    );
    if (pending)
      return res.status(400).json({ message: "You already have a pending withdrawal request" });

    /* ── Create withdrawal request ── */
    const { id: requestId, ref } = await withdrawalModel.createRequest(vendorId, amount);

    /* ── Debit from wallet (Processing status until admin approves) ── */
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

    res.json({
      success: true,
      message: "Withdrawal requested successfully",
      ref,
      requestId,
    });
  } catch (err) {
    console.error("WITHDRAW ERROR:", err);
    res.status(500).json({ message: "Withdrawal request failed" });
  }
};

/* ══════════════════════════════════════════════════
   POST /wallet/deposit-cod
   Vendor deposits COD commission to admin
   Marks pending COD_COMMISSION txns as settled
══════════════════════════════════════════════════ */
const depositCodCommission = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount   = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0)
      return res.status(400).json({ message: "Invalid deposit amount" });

    /* ── Check COD commission due ── */
    const codDue = await walletModel.getCodCommissionDue(vendorId);
    if (amount > codDue)
      return res.status(400).json({
        message: `Deposit amount exceeds COD commission due of ₹${codDue}`,
      });

    /* ── Mark COD_COMMISSION rows as settled (up to amount) ── */
    await db.query(
      `UPDATE vendor_wallet_transactions
       SET settlement_status = 'Settled', settlement_date = NOW()
       WHERE vendor_id = ?
         AND type = 'COD_COMMISSION'
         AND settlement_status = 'Pending'
         AND status = 'Completed'
       ORDER BY created_at ASC
       LIMIT 999`,
      [vendorId]
    );

    /* ── Mark corresponding orders cod_commission_status as Deducted ── */
    await db.query(
      `UPDATE orders
       SET cod_commission_status = 'Deducted'
       WHERE vendor_id = ?
         AND payment_method = 'COD'
         AND status = 'Delivered'
         AND cod_commission_status = 'Pending'`,
      [vendorId]
    );

    /* ── Log deposit as SETTLEMENT transaction ── */
    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type:      "SETTLEMENT",
      amount:    amount,
      credit:    0,
      debit:     amount,
      status:    "Completed",
      notes:     `COD commission deposit of ₹${amount} to admin`,
      source:    "VENDOR",
    });

    res.json({
      success: true,
      message: "COD commission deposited successfully",
      amount,
    });
  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

/* ══════════════════════════════════════════════════
   GET /wallet/transactions
   Paginated transaction history for vendor
══════════════════════════════════════════════════ */
const getTransactions = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const limit    = parseInt(req.query.limit)  || 20;
    const offset   = parseInt(req.query.offset) || 0;
    const type     = req.query.type || null;

    let whereExtra = "";
    const params = [vendorId];

    if (type) {
      whereExtra = " AND type = ?";
      params.push(type);
    }

    const [rows] = await db.query(
      `SELECT id, type, amount, credit, debit, balance,
              status, notes, source, created_at,
              COALESCE(reference_id, CONCAT('TXN-', id)) AS ref
       FROM vendor_wallet_transactions
       WHERE vendor_id = ? ${whereExtra}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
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
   Returns bank details from vendor_profiles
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
      return res.status(404).json({
        message: "No bank details found. Please update your profile.",
        methods: [],
      });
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
