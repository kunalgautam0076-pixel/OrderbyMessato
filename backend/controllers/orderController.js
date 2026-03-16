const db = require("../config/db");
const earningService = require("../utils/earningService");
const walletModel = require("../models/walletModel");
const withdrawalModel = require("../models/withdrawalModel");

/* =====================================================
   📌 UPDATE ORDER STATUS
===================================================== */
const updateOrderStatus = async (req, res) => {
  try {
    const orderId = req.params.id;
    const { order_status, reason, cod_payment_type } = req.body;
    // cod_payment_type: 'cash' | 'online' — only required when order is COD + Delivered

    // Fetch the order first
    const [[order]] = await db.query(
      `SELECT id, vendor_id, total_amount, payment_method, status, commission_percentage
       FROM orders WHERE id = ?`,
      [orderId]
    );

    if (!order) return res.status(404).json({ message: "Order not found" });

    // Base update
    await db.query(
      "UPDATE orders SET status=?, cancel_reason=? WHERE id=?",
      [order_status, reason || null, orderId]
    );

    // ── Earning split logic on delivery ──
    if (order_status === "Delivered") {

      // Read commission % from orders table (set when order was placed)
      const commissionPct   = Number(order.commission_percentage || 10);
      const totalAmount     = Number(order.total_amount);
      const adminCommission = parseFloat((totalAmount * commissionPct / 100).toFixed(2));
      const vendorEarning   = parseFloat((totalAmount - adminCommission).toFixed(2));

      // Determine if this is a cash COD or online payment
      const isCashCOD = order.payment_method === "COD" && cod_payment_type === "cash";

      // Update order with split amounts and delivered_at
      await db.query(
        `UPDATE orders
         SET vendor_earning        = ?,
             admin_commission      = ?,
             delivered_at          = NOW(),
             cod_commission_status = ?
         WHERE id = ?`,
        [
          vendorEarning,
          adminCommission,
          isCashCOD ? "Pending" : "NA",
          orderId,
        ]
      );

      if (isCashCOD) {
        // Vendor collected full cash physically.
        // Their 90% earning is noted but NOT added to wallet balance yet —
        // only the 10% commission due is tracked until they deposit it.
        await walletModel.insertTransaction({
          vendor_id:         order.vendor_id,
          order_id:          orderId,
          type:              "COD_COMMISSION",
          amount:            adminCommission,
          credit:            0,      // nothing hits wallet until deposited
          debit:             0,      // not debited either — just tracked as due
          status:            "Pending",
          settlement_status: "Pending",
          notes:             `COD cash — ₹${adminCommission} commission due to admin (Order #${orderId})`,
          source:            "SYSTEM",
        });

        // Also credit vendor their 90% earning into available balance
        await walletModel.insertTransaction({
          vendor_id: order.vendor_id,
          order_id:  orderId,
          type:      "ONLINE_EARNING",
          amount:    vendorEarning,
          credit:    vendorEarning,
          debit:     0,
          status:    "Completed",
          notes:     `COD cash earning 90% — Order #${orderId}`,
          source:    "SYSTEM",
        });

      } else {
        // Online payment (including COD paid online at door)
        // Full vendor earning goes straight to available balance
        await walletModel.insertTransaction({
          vendor_id: order.vendor_id,
          order_id:  orderId,
          type:      "ONLINE_EARNING",
          amount:    vendorEarning,
          credit:    vendorEarning,
          debit:     0,
          status:    "Completed",
          notes:     `Online earning 90% — Order #${orderId}`,
          source:    "SYSTEM",
        });
      }
    }

    // Socket emit
    req.io.to(`order_${orderId}`).emit("orderStatusUpdated", {
      orderId,
      status: order_status,
    });

    res.json({ success: true });

  } catch (err) {
    console.error("STATUS UPDATE ERROR:", err);
    res.status(500).json({ message: "Failed to update order" });
  }
};

/* =====================================================
   📌 REQUEST WITHDRAWAL
   Rules: Min ₹100, Max ₹500 per request
===================================================== */
const requestWithdrawal = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount < 100) {
      return res.status(400).json({ message: "Minimum withdrawal is ₹100" });
    }
    if (amount > 500) {
      return res.status(400).json({ message: "Maximum withdrawal per request is ₹500" });
    }

    const summary = await walletModel.getWalletSummary(vendorId);
    if (amount > summary.availableBalance) {
      return res.status(400).json({ message: "Insufficient available balance" });
    }

    await withdrawalModel.createRequest(vendorId, amount);
    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type: "WITHDRAWAL",
      amount: -amount,
      status: "Processing",
    });

    res.json({ message: "Withdrawal requested successfully" });
  } catch (err) {
    console.error("WITHDRAW ERROR:", err);
    res.status(500).json({ message: "Withdrawal failed" });
  }
};

/* =====================================================
   📌 DEPOSIT COD CASH
   Moves amount from COD Holding → Available Balance
===================================================== */
const depositCod = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount   = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0)
      return res.status(400).json({ message: "Invalid deposit amount" });

    // Check actual COD commission due
    const codDue = await walletModel.getCodCommissionDue(vendorId);
    if (amount > codDue)
      return res.status(400).json({
        message: `Deposit amount exceeds COD commission due of ₹${codDue}`,
      });

    // Mark COD_COMMISSION rows as settled
    await db.query(
      `UPDATE vendor_wallet_transactions
       SET status = 'Completed', settlement_status = 'Settled'
       WHERE vendor_id = ?
         AND type = 'COD_COMMISSION'
         AND status = 'Pending'
         AND settlement_status = 'Pending'
       ORDER BY created_at ASC`,
      [vendorId]
    );

    // Mark orders cod_commission_status as Deducted
    await db.query(
      `UPDATE orders
       SET cod_commission_status = 'Deducted'
       WHERE vendor_id = ?
         AND payment_method = 'COD'
         AND status = 'Delivered'
         AND cod_commission_status = 'Pending'`,
      [vendorId]
    );

    // Log the deposit as a SETTLEMENT debit (vendor pays admin)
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

    res.json({ success: true, message: "COD deposited successfully", amount });

  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

/* =====================================================
   📌 GET VENDOR PAYMENT METHODS (Bank from vendor_profiles)
===================================================== */
const getPaymentMethods = async (req, res) => { 
  try {
    const vendorId = req.auth.id;

    const [[profile]] = await db.query(
      `SELECT account_holder, bank_name, account_number, ifsc_code, branch_name
       FROM vendor_profiles WHERE vendor_id = ?`,
      [vendorId]
    );

    const methods = [];

    if (profile?.account_number) {
      const masked = String(profile.account_number).slice(-4);
      methods.push({
        id: 1,
        label: "Bank Transfer",
        value: `${profile.bank_name || "Bank"} ****${masked}${profile.ifsc_code ? " · " + profile.ifsc_code : ""}`,
        icon: "🏦",
        detail: {
          holder: profile.account_holder,
          bank:   profile.bank_name,
          acc:    profile.account_number,
          ifsc:   profile.ifsc_code,
          branch: profile.branch_name,
        },
      });
    }

    // If no bank details found, return a helpful message
    if (methods.length === 0) {
      return res.status(404).json({
        message: "No payment methods found. Please update your bank details in your vendor profile.",
        methods: [],
      });
    }

    res.json({ methods });
  } catch (err) {
    console.error("PAYMENT METHODS ERROR:", err);
    res.status(500).json({ message: "Could not fetch payment methods" });
  }
};

/* =====================================================
   📌 COMPLETE EARNING PANEL (ALL IN ONE)
===================================================== */
const getVendorEarningPanel = async (req, res) => {
  try {
    const vendorId = req.auth.id;

    /* Vendor info */
    const [[vendor]] = await db.query(
      `SELECT shop_name AS name, owner_name FROM vendor_profiles WHERE vendor_id=?`,
      [vendorId]
    );

    /* Wallet balances */
const [[wallet]] = await db.query(
  `SELECT
     COALESCE(SUM(CASE WHEN status='Completed' THEN credit - debit ELSE 0 END), 0) AS availableBalance,
     COALESCE(SUM(CASE WHEN status='Processing' THEN credit ELSE 0 END), 0)         AS processingBalance
   FROM vendor_wallet_transactions
   WHERE vendor_id = ?`,
  [vendorId]
);

// Also fix stats to use delivered_at instead of created_at:
// Change all 3 stats queries (today/weekly/monthly) from created_at → delivered_at
// Example:
const [[today]] = await db.query(
  `SELECT COALESCE(SUM(vendor_earning), 0) AS amount
   FROM orders
   WHERE vendor_id=? AND status='Delivered' AND DATE(delivered_at)=CURDATE()`,
  [vendorId]
);

    /* Weekly */
    const [[weekly]] = await db.query(
      `SELECT COALESCE(SUM(vendor_earning),0) AS amount
       FROM orders
       WHERE vendor_id=? AND status='Delivered'
       AND YEARWEEK(created_at,1)=YEARWEEK(CURDATE(),1)`,
      [vendorId]
    );

    /* Monthly */
    const [[monthly]] = await db.query(
      `SELECT COALESCE(SUM(vendor_earning),0) AS amount
       FROM orders
       WHERE vendor_id=? AND status='Delivered'
       AND MONTH(created_at)=MONTH(CURDATE())
       AND YEAR(created_at)=YEAR(CURDATE())`,
      [vendorId]
    );

    /* Graph – last 7 days */
    const [graph] = await db.query(
      `SELECT DATE(created_at) AS date, SUM(vendor_earning) AS amount
       FROM orders
       WHERE vendor_id=? AND status='Delivered'
       GROUP BY DATE(created_at)
       ORDER BY date DESC
       LIMIT 7`,
      [vendorId]
    );

    /* Withdrawn */
    const [[withdrawn]] = await db.query(
      `SELECT COALESCE(SUM(ABS(amount)),0) AS total
       FROM vendor_wallet_transactions
       WHERE vendor_id=? AND type='WITHDRAWAL' AND LOWER(status)='completed'`,
      [vendorId]
    );

    /* COD Holding (pending COD commissions not yet deposited) */
    const [[cod]] = await db.query(
      `SELECT COALESCE(SUM(ABS(amount)),0) AS total
       FROM vendor_wallet_transactions
       WHERE vendor_id=? AND type='COD_COMMISSION' AND LOWER(status)='pending'`,
      [vendorId]
    );

    /* COD Commissions total deducted */
    const [[codCommission]] = await db.query(
      `SELECT COALESCE(SUM(ABS(amount)),0) AS total
       FROM vendor_wallet_transactions
       WHERE vendor_id=? AND type='COD_COMMISSION'`,
      [vendorId]
    );

    /* Recent transactions */
    const [transactions] = await db.query(
      `SELECT type, amount, status, created_at,
              COALESCE(reference_id, CONCAT('TXN-', id)) AS ref
       FROM vendor_wallet_transactions
       WHERE vendor_id=?
       ORDER BY created_at DESC
       LIMIT 20`,
      [vendorId]
    );

    res.json({
      vendor: { name: vendor?.name || "My Store" },
      wallet: {
        totalEarned:      Number(total.total),
        availableBalance: Number(wallet.availableBalance),
        processingBalance:Number(wallet.processingBalance),
        withdrawn:        Number(withdrawn.total),
        codHolding:       Number(cod.total),
        codCommission:    Number(codCommission.total),
      },
      stats: {
        today:   Number(today.amount),
        weekly:  Number(weekly.amount),
        monthly: Number(monthly.amount),
      },
      graph: graph.reverse(), // ASC order for chart
      transactions,
    });
  } catch (err) {
    console.error("EARNING PANEL ERROR:", err);
    res.status(500).json({ message: "Panel error" });
  }
};


module.exports = {
  updateOrderStatus,
  requestWithdrawal,
  depositCod,
  getPaymentMethods,
  getVendorEarningPanel
};