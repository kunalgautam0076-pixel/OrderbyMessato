const Vendor = require("../models/vendorMongoModel");
const VendorProfile = require("../models/vendorProfileMongoModel");
const Order = require("../models/orderMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");
const WithdrawalRequest = require("../models/withdrawalRequestMongoModel");

const COMMISSION_PCT = 10;

const effectiveEarning = (row) => {
  const stored = Number(row.vendor_earning);
  if (stored > 0) return stored;
  return Number(row.total_amount) * (1 - COMMISSION_PCT / 100);
};

const getVendorEarningPanel = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id; // MongoDB _id string

    const vendor = await Vendor.findById(vendorMongoId).lean();
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const numericVendorId = vendor.vendor_id; // numeric id used in VendorProfile

    const vendorProfile = await VendorProfile.findOne({ vendor_id: numericVendorId }).lean();

    const deliveredOrders = await Order.find({ vendor_id: vendorMongoId, status: 'Delivered' });

    let grossTotal = 0;
    let totalVendorEarning = 0;
    let totalCommission = 0;
    let codCommissionDue = 0;

    for (const order of deliveredOrders) {
      const gross = Number(order.total_amount) || 0;
      const commission = Number(order.admin_commission) || parseFloat((gross * COMMISSION_PCT / 100).toFixed(2));
      const earning = Number(order.vendor_earning) || parseFloat((gross - commission).toFixed(2));

      grossTotal += gross;
      totalCommission += commission;
      totalVendorEarning += earning;

      if (
        order.payment_method === "COD" &&
        (!order.cod_commission_status || order.cod_commission_status === "Pending")
      ) {
        codCommissionDue += commission;
      }
    }

    const totalOrders = deliveredOrders.length;

    let availableBalance = 0;
    let processingBalance = 0;
    let totalWithdrawn = 0;

    const transactions = await VendorWalletTransaction.find({ vendor_id: vendorMongoId }).sort({ created_at: -1 }).limit(50);

    const walletAgg = await VendorWalletTransaction.aggregate([
      { $match: { vendor_id: vendor._id } },
      {
        $group: {
          _id: null,
          available: {
            $sum: {
              $cond: [{ $eq: ["$status", "Completed"] }, { $subtract: ["$credit", "$debit"] }, 0]
            }
          },
          processing: {
            $sum: {
              $cond: [{ $eq: ["$status", "Processing"] }, "$debit", 0]
            }
          },
          withdrawn: {
            $sum: {
              $cond: [{ $and: [{ $eq: ["$type", "WITHDRAWAL"] }, { $eq: ["$status", "Completed"] }] }, "$debit", 0]
            }
          }
        }
      }
    ]);

    if (walletAgg.length > 0) {
      availableBalance = walletAgg[0].available;
      processingBalance = walletAgg[0].processing;
      totalWithdrawn = walletAgg[0].withdrawn;
    } else {
      availableBalance = totalVendorEarning;
    }

    if (availableBalance === 0 && totalVendorEarning > 0) {
      availableBalance = totalVendorEarning - totalWithdrawn;
    }

    const todayStr = new Date().toISOString().split("T")[0];
    const stats = { today: 0, weekly: 0, monthly: 0 };

    const now = new Date();
    deliveredOrders.forEach(o => {
        const d = new Date(o.delivered_at || o.created_at);
        const earning = effectiveEarning(o);
        if (d.toISOString().split("T")[0] === todayStr) stats.today += earning;
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) stats.monthly += earning;
        if ((now - d) / (1000 * 60 * 60 * 24) <= 7) stats.weekly += earning;
    });

    const graph = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split("T")[0];
      
      let amount = 0;
      deliveredOrders.forEach(o => {
          const od = new Date(o.delivered_at || o.created_at).toISOString().split("T")[0];
          if (od === key) amount += effectiveEarning(o);
      });
      graph.push({ date: key, amount });
    }

    const codPendingOrders = await Order.find({
      vendor_id: vendorMongoId,
      status: 'Delivered',
      payment_method: 'COD',
      cod_commission_status: { $in: [null, 'Pending'] }
    }).sort({ created_at: -1 });

    let paymentMethod = null;
    if (vendorProfile?.account_number) {
      const masked = String(vendorProfile.account_number).slice(-4);
      paymentMethod = {
        label: "Bank Transfer",
        icon: "🏦",
        value: `${vendorProfile.bank_name || "Bank"} ****${masked}`,
        detail: {
          holder: vendorProfile.account_holder,
          bank: vendorProfile.bank_name,
          acc: vendorProfile.account_number,
          ifsc: vendorProfile.ifsc_code,
        },
      };
    }

    return res.json({
      vendor: {
        name: vendor?.shop_name || "My Store",
        ownerName: vendor?.owner_name || "",
      },
      wallet: {
        availableBalance: parseFloat(availableBalance.toFixed(2)),
        processingBalance: parseFloat(processingBalance.toFixed(2)),
        totalEarned: parseFloat(totalVendorEarning.toFixed(2)),
        grossTotal: parseFloat(grossTotal.toFixed(2)),
        totalCommission: parseFloat(totalCommission.toFixed(2)),
        withdrawn: parseFloat(totalWithdrawn.toFixed(2)),
        codCommissionDue: parseFloat(codCommissionDue.toFixed(2)),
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

const getVendorAnalytics = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id;
    const deliveredOrders = await Order.find({ vendor_id: vendorMongoId, status: 'Delivered' });

    let mealBreakdownMap = {};
    let paymentSplitMap = {};

    deliveredOrders.forEach(o => {
        const earning = effectiveEarning(o);

        const mealTime = o.meal_time || 'Unknown';
        if (!mealBreakdownMap[mealTime]) mealBreakdownMap[mealTime] = { orders: 0, amount: 0 };
        mealBreakdownMap[mealTime].orders++;
        mealBreakdownMap[mealTime].amount += earning;

        const paymentMethod = o.payment_method || 'Unknown';
        if (!paymentSplitMap[paymentMethod]) paymentSplitMap[paymentMethod] = { orders: 0, amount: 0 };
        paymentSplitMap[paymentMethod].orders++;
        paymentSplitMap[paymentMethod].amount += earning;
    });

    const mealBreakdown = Object.keys(mealBreakdownMap).map(k => ({ meal_time: k, ...mealBreakdownMap[k] }));
    const paymentSplit = Object.keys(paymentSplitMap).map(k => ({ payment_method: k, ...paymentSplitMap[k] }));

    res.json({ chart: [], mealBreakdown, paymentSplit });
  } catch (err) {
    console.error("VENDOR ANALYTICS ERROR:", err);
    res.status(500).json({ message: "Failed to load analytics" });
  }
};

const requestWithdrawal = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id;
    const amount = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount < 100)
      return res.status(400).json({ message: "Minimum withdrawal is ₹100" });
    if (amount > 500)
      return res.status(400).json({ message: "Maximum withdrawal per request is ₹500" });

    const deliveredOrders = await Order.find({ vendor_id: vendorMongoId, status: 'Delivered' });
    let available = deliveredOrders.reduce((sum, o) => sum + effectiveEarning(o), 0);

    const withdrawals = await VendorWalletTransaction.find({ vendor_id: vendorMongoId, type: 'WITHDRAWAL' });
    const totalWithdrawn = withdrawals.reduce((sum, w) => sum + Number(w.debit || 0), 0);
    available -= totalWithdrawn;

    if (amount > available)
      return res.status(400).json({ message: `Insufficient balance. Available: ₹${available.toFixed(2)}` });

    const pending = await WithdrawalRequest.findOne({ vendor_id: vendorMongoId, status: 'Pending' });
    if (pending)
      return res.status(400).json({ message: "You already have a pending withdrawal request" });

    const newRequest = new WithdrawalRequest({ vendor_id: vendorMongoId, amount, status: 'Pending' });
    await newRequest.save();

    const newTxn = new VendorWalletTransaction({
      vendor_id: vendorMongoId,
      type: "WITHDRAWAL",
      amount: -amount,
      credit: 0,
      debit: amount,
      status: "Processing",
      notes: `Withdrawal request`,
      source: "VENDOR",
    });
    await newTxn.save();

    res.json({ success: true, message: "Withdrawal requested successfully", requestId: newRequest._id });
  } catch (err) {
    console.error("WITHDRAW ERROR:", err);
    res.status(500).json({ message: "Withdrawal request failed" });
  }
};

const depositCodCommission = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id;
    const amount = Number(req.body.amount);

    if (!amount || isNaN(amount) || amount <= 0)
      return res.status(400).json({ message: "Invalid deposit amount" });

    const codPendingOrders = await Order.find({
      vendor_id: vendorMongoId,
      status: 'Delivered',
      payment_method: 'COD',
      cod_commission_status: { $in: [null, 'Pending'] }
    });

    const codDue = codPendingOrders.reduce((sum, o) => sum + (Number(o.admin_commission) || parseFloat((Number(o.total_amount) * COMMISSION_PCT / 100).toFixed(2))), 0);

    if (amount > codDue)
      return res.status(400).json({ message: `Deposit exceeds COD commission due of ₹${codDue.toFixed(2)}` });

    await Order.updateMany(
      { vendor_id: vendorMongoId, payment_method: 'COD', status: 'Delivered', cod_commission_status: { $in: [null, 'Pending'] } },
      { $set: { cod_commission_status: 'Deducted' } }
    );

    await VendorWalletTransaction.updateMany(
      { vendor_id: vendorMongoId, type: 'COD_COMMISSION', settlement_status: 'Pending' },
      { $set: { settlement_status: 'Settled', settlement_date: new Date() } }
    );

    const newTxn = new VendorWalletTransaction({
      vendor_id: vendorMongoId,
      type: "SETTLEMENT",
      amount: amount,
      credit: 0,
      debit: amount,
      status: "Completed",
      notes: `COD commission deposit of ₹${amount}`,
      source: "VENDOR",
    });
    await newTxn.save();

    res.json({ success: true, message: "COD commission deposited successfully", amount });
  } catch (err) {
    console.error("COD DEPOSIT ERROR:", err);
    res.status(500).json({ message: "COD deposit failed" });
  }
};

const getTransactions = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id;
    const limit = parseInt(req.query.limit) || 20;
    const offset = parseInt(req.query.offset) || 0;
    const type = req.query.type || null;

    const query = { vendor_id: vendorMongoId };
    if (type) query.type = type;

    const transactions = await VendorWalletTransaction.find(query)
      .sort({ created_at: -1 })
      .skip(offset)
      .limit(limit);
    
    const total = await VendorWalletTransaction.countDocuments(query);

    res.json({ transactions, total, limit, offset });
  } catch (err) {
    console.error("TRANSACTIONS ERROR:", err);
    res.status(500).json({ message: "Failed to load transactions" });
  }
};

const getPaymentMethods = async (req, res) => {
  try {
    const vendorMongoId = req.auth.id;
    const vendor = await Vendor.findById(vendorMongoId).lean();
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const profile = await VendorProfile.findOne({ vendor_id: vendor.vendor_id }).lean();

    if (!profile?.account_number) {
      return res.status(404).json({ message: "No bank details found. Please update your profile.", methods: [] });
    }

    const masked = String(profile.account_number).slice(-4);
    res.json({
      methods: [{
        id: 1,
        label: "Bank Transfer",
        icon: "🏦",
        value: `${profile.bank_name || "Bank"} ****${masked}${profile.ifsc_code ? " · " + profile.ifsc_code : ""}`,
        detail: {
          holder: profile.account_holder,
          bank: profile.bank_name,
          acc: profile.account_number,
          ifsc: profile.ifsc_code,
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