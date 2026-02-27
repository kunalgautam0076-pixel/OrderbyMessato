

const isMealAllowed = (mealType) => {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 11 && mealType === "Breakfast") return false;
  if (hour >= 11 && hour < 17 && mealType === "Lunch") return false;
  if (hour >= 17 && mealType === "Dinner") return false;

  return true;
};

const placeOrder = async (req, res) => {
  const { mealType } = req.body;

  if (!isMealAllowed(mealType)) {
    return res.status(400).json({
      message: "This meal is out of stock for current time"
    });
  }

  res.json({ success: true, message: "Order placed" });
};

module.exports = { placeOrder };

const db = require("../config/db");
const earningService = require("../utils/earningService");
const walletModel = require("../models/walletModel");
const withdrawalModel = require("../models/withdrawalModel");

/* =====================================================
   📌 UPDATE ORDER STATUS
===================================================== */
exports.updateOrderStatus = async (req, res) => {
  try {
    const { orderId, status } = req.body;
    await db.query("UPDATE orders SET status=? WHERE id=?", [status, orderId]);
    if (status === "Delivered") {
      await earningService.handleDeliveredOrder(orderId);
    }
    res.json({ message: "Order updated successfully" });
  } catch (err) {
    console.error("UPDATE ORDER STATUS ERROR:", err);
    res.status(500).json({ message: "Failed to update order" });
  }
};

/* =====================================================
   📌 REQUEST WITHDRAWAL
   Rules: Min ₹100, Max ₹500 per request
===================================================== */
exports.requestWithdrawal = async (req, res) => {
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
exports.depositCod = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0) {
      return res.status(400).json({ message: "Invalid deposit amount" });
    }

    // Check COD holding balance
    const [[cod]] = await db.query(
      `SELECT COALESCE(SUM(ABS(amount)),0) AS total
       FROM vendor_wallet_transactions
       WHERE vendor_id=? AND type='COD_COMMISSION' AND LOWER(status)='pending'`,
      [vendorId]
    );

    if (amount > Number(cod.total)) {
      return res.status(400).json({
        message: `Deposit amount exceeds COD holding of ₹${cod.total}`,
      });
    }

    // Update COD commissions to 'Completed' (up to amount)
    // and add a COD_DEPOSIT credit to wallet
    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type: "COD_DEPOSIT",
      amount: amount,
      status: "Completed",
    });

    // Mark equivalent COD_COMMISSION rows as completed
    await db.query(
      `UPDATE vendor_wallet_transactions
       SET status='Completed'
       WHERE vendor_id=? AND type='COD_COMMISSION' AND LOWER(status)='pending'
       LIMIT 1`,
      [vendorId]
    );

    res.json({ message: "COD deposited successfully", amount });
  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

/* =====================================================
   📌 GET VENDOR PAYMENT METHODS (Bank from vendor_profiles)
===================================================== */
exports.getPaymentMethods = async (req, res) => {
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
exports.getVendorEarningPanel = async (req, res) => {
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
  COALESCE(SUM(
    CASE 
      WHEN LOWER(status)='completed' THEN amount
      ELSE 0 
    END
  ),0) AS availableBalance,

 COALESCE(SUM(
  CASE 
    WHEN LOWER(status)='processing' AND amount > 0 THEN amount
    ELSE 0
  END
),0) AS processingBalance

FROM vendor_wallet_transactions
WHERE vendor_id = ?`,
      [vendorId]
    );

    /* Total earned from delivered orders */
    const [[total]] = await db.query(
      `SELECT COALESCE(SUM(vendor_earning),0) AS total
       FROM orders WHERE vendor_id=? AND status='Delivered'`,
      [vendorId]
    );

    /* Today */
    const [[today]] = await db.query(
      `SELECT COALESCE(SUM(vendor_earning),0) AS amount
       FROM orders
       WHERE vendor_id=? AND status='Delivered' AND DATE(created_at)=CURDATE()`,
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
