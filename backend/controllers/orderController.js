const Order = require("../models/orderMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");
const VendorProfile = require("../models/vendorProfileMongoModel");
const Vendor = require("../models/vendorMongoModel");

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

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: "Order not found" });

    order.status = order_status;
    if (reason) order.cancel_reason = reason;

    if (order_status === "Delivered") {
      const commissionPct = Number(order.commission_percentage || 10);
      const totalAmount = Number(order.total_amount);
      const adminCommission = parseFloat((totalAmount * commissionPct / 100).toFixed(2));
      const vendorEarning = parseFloat((totalAmount - adminCommission).toFixed(2));
      const isCashCOD = order.payment_method === "COD" && cod_payment_type === "cash";

      order.vendor_earning = vendorEarning;
      order.admin_commission = adminCommission;
      order.delivered_at = new Date();
      order.cod_commission_status = isCashCOD ? "Pending" : "NA";

      if (isCashCOD) {
        await walletModel.insertTransaction({
          vendor_id: order.vendor_id,
          order_id: orderId,
          type: "COD_COMMISSION",
          amount: adminCommission,
          credit: 0,
          debit: 0,
          status: "Pending",
          settlement_status: "Pending",
          notes: `COD cash — ₹${adminCommission} commission due to admin (Order #${orderId})`,
          source: "SYSTEM",
        });

        await walletModel.insertTransaction({
          vendor_id: order.vendor_id,
          order_id: orderId,
          type: "ONLINE_EARNING",
          amount: vendorEarning,
          credit: vendorEarning,
          debit: 0,
          status: "Completed",
          notes: `COD cash earning 90% — Order #${orderId}`,
          source: "SYSTEM",
        });
      } else {
        await walletModel.insertTransaction({
          vendor_id: order.vendor_id,
          order_id: orderId,
          type: "ONLINE_EARNING",
          amount: vendorEarning,
          credit: vendorEarning,
          debit: 0,
          status: "Completed",
          notes: `Online earning 90% — Order #${orderId}`,
          source: "SYSTEM",
        });
      }
    }

    await order.save();

    if (req.io) {
      req.io.to(`order_${orderId}`).emit("orderStatusUpdated", {
        orderId,
        status: order_status,
      });
    }

    res.json({ success: true });
  } catch (err) {
    console.error("STATUS UPDATE ERROR:", err);
    res.status(500).json({ message: "Failed to update order" });
  }
};

/* =====================================================
   📌 REQUEST WITHDRAWAL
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
===================================================== */
const depositCod = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const amount = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0)
      return res.status(400).json({ message: "Invalid deposit amount" });

    const codDue = await walletModel.getCodCommissionDue(vendorId);
    if (amount > codDue)
      return res.status(400).json({
        message: `Deposit amount exceeds COD commission due of ₹${codDue}`,
      });

    await VendorWalletTransaction.updateMany(
      {
        vendor_id: vendorId,
        type: 'COD_COMMISSION',
        status: 'Pending',
        settlement_status: 'Pending'
      },
      {
        status: 'Completed',
        settlement_status: 'Settled'
      }
    );

    await Order.updateMany(
      {
        vendor_id: vendorId,
        payment_method: 'COD',
        status: 'Delivered',
        cod_commission_status: 'Pending'
      },
      { cod_commission_status: 'Deducted' }
    );

    await walletModel.insertTransaction({
      vendor_id: vendorId,
      type: "SETTLEMENT",
      amount: amount,
      credit: 0,
      debit: amount,
      status: "Completed",
      notes: `COD commission deposit of ₹${amount} to admin`,
      source: "VENDOR",
    });

    res.json({ success: true, message: "COD deposited successfully", amount });
  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

/* =====================================================
   📌 GET VENDOR PAYMENT METHODS
===================================================== */
const getPaymentMethods = async (req, res) => { 
  try {
    const vendorId = req.auth.id;
    const profile = await VendorProfile.findOne({ vendor_id: vendorId });

    const methods = [];
    if (profile && profile.account_number) {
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
   📌 COMPLETE EARNING PANEL
===================================================== */
const getVendorEarningPanel = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const profile = await VendorProfile.findOne({ vendor_id: vendorId });
    
    const walletAgg = await VendorWalletTransaction.aggregate([
      { $match: { vendor_id: vendorId } },
      { $group: {
          _id: null,
          availableBalance: { $sum: { $cond: [{ $eq: ["$status", "Completed"] }, { $subtract: ["$credit", "$debit"] }, 0] } },
          processingBalance: { $sum: { $cond: [{ $eq: ["$status", "Processing"] }, "$credit", 0] } },
          withdrawn: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "WITHDRAWAL"] }, { $eq: [{ $toLower: "$status" }, "completed"] }] }, { $abs: "$amount" }, 0] } },
          codHolding: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "COD_COMMISSION"] }, { $eq: [{ $toLower: "$status" }, "pending"] }] }, { $abs: "$amount" }, 0] } },
          codCommission: { $sum: { $cond: [{ $eq: ["$type", "COD_COMMISSION"] }, { $abs: "$amount" }, 0] } }
      }}
    ]);
    const walletStats = walletAgg[0] || { availableBalance: 0, processingBalance: 0, withdrawn: 0, codHolding: 0, codCommission: 0 };

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const todayAgg = await Order.aggregate([
      { $match: { vendor_id: vendorId, status: "Delivered", delivered_at: { $gte: startOfToday } } },
      { $group: { _id: null, amount: { $sum: "$vendor_earning" } } }
    ]);

    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    const weeklyAgg = await Order.aggregate([
      { $match: { vendor_id: vendorId, status: "Delivered", delivered_at: { $gte: startOfWeek } } },
      { $group: { _id: null, amount: { $sum: "$vendor_earning" } } }
    ]);

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const monthlyAgg = await Order.aggregate([
      { $match: { vendor_id: vendorId, status: "Delivered", delivered_at: { $gte: startOfMonth } } },
      { $group: { _id: null, amount: { $sum: "$vendor_earning" } } }
    ]);

    const stats = {
      today: todayAgg[0]?.amount || 0,
      weekly: weeklyAgg[0]?.amount || 0,
      monthly: monthlyAgg[0]?.amount || 0,
    };

    const graphAgg = await Order.aggregate([
      { $match: { vendor_id: vendorId, status: 'Delivered' } },
      { $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$created_at" } },
          amount: { $sum: "$vendor_earning" }
      }},
      { $sort: { _id: -1 } },
      { $limit: 7 }
    ]);
    const graph = graphAgg.map(g => ({ date: g._id, amount: g.amount })).reverse();

    const transactions = await VendorWalletTransaction.find({ vendor_id: vendorId })
      .sort({ created_at: -1 })
      .limit(20)
      .lean();

    const mappedTransactions = transactions.map(t => ({
      type: t.type,
      amount: t.amount,
      status: t.status,
      created_at: t.created_at,
      ref: t.reference_id || `TXN-${t._id}`
    }));

    res.json({
      vendor: { name: profile?.shop_name || "My Store" },
      wallet: {
        totalEarned: stats.today + stats.weekly + stats.monthly, // approx sum or adjust as needed
        availableBalance: walletStats.availableBalance,
        processingBalance: walletStats.processingBalance,
        withdrawn: walletStats.withdrawn,
        codHolding: walletStats.codHolding,
        codCommission: walletStats.codCommission,
      },
      stats,
      graph,
      transactions: mappedTransactions,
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