const Order = require("../models/orderMongoModel");
const Vendor = require("../models/vendorMongoModel");
const VendorProfile = require("../models/vendorProfileMongoModel");
const WithdrawalRequest = require("../models/withdrawalRequestMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");

const withdrawalModel = require("../models/withdrawalModel");
const walletModel     = require("../models/walletModel");

/* ─────────────────────────────────────────────────────
   adminEarningController.js
   All admin-side earning / commission / vendor overview (Mongoose Refactored)
───────────────────────────────────────────────────── */

/* ══════════════════════════════════════════════════
   GET /admin/earnings/panel
══════════════════════════════════════════════════ */
const getAdminEarningPanel = async (req, res) => {
  try {
    const overviewAgg = await Order.aggregate([
      { $match: { status: 'Delivered' } },
      { $group: {
          _id: null,
          grossTotal: { $sum: "$total_amount" },
          totalVendorPaid: { $sum: "$vendor_earning" },
          totalCommission: { $sum: "$admin_commission" },
          totalOrders: { $sum: 1 }
      }}
    ]);
    const overview = overviewAgg[0] || { grossTotal: 0, totalVendorPaid: 0, totalCommission: 0, totalOrders: 0 };

    const codOverviewAgg = await Order.aggregate([
      { $match: { status: 'Delivered', payment_method: 'COD' } },
      { $group: {
          _id: null,
          totalCodCommission: { $sum: "$admin_commission" },
          codPending: { $sum: { $cond: [{ $eq: ["$cod_commission_status", "Pending"] }, "$admin_commission", 0] } },
          codCollected: { $sum: { $cond: [{ $eq: ["$cod_commission_status", "Deducted"] }, "$admin_commission", 0] } }
      }}
    ]);
    const codOverview = codOverviewAgg[0] || { totalCodCommission: 0, codPending: 0, codCollected: 0 };

    const pendingWithdrawalsAgg = await WithdrawalRequest.aggregate([
      { $match: { status: 'Pending' } },
      { $group: {
          _id: null,
          pendingCount: { $sum: 1 },
          pendingTotal: { $sum: "$amount" }
      }}
    ]);
    const pendingWithdrawals = pendingWithdrawalsAgg[0] || { pendingCount: 0, pendingTotal: 0 };

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const monthlyRevenue = await Order.aggregate([
      { $match: { status: 'Delivered', delivered_at: { $gte: sixMonthsAgo } } },
      { $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$delivered_at" } },
          month: { $dateToString: { format: "%b", date: "$delivered_at" } },
          online: { $sum: { $cond: [{ $ne: ["$payment_method", "COD"] }, "$admin_commission", 0] } },
          cod: { $sum: { $cond: [{ $eq: ["$payment_method", "COD"] }, "$admin_commission", 0] } }
      }},
      { $sort: { _id: 1 } },
      { $project: { _id: 0, monthKey: "$_id", month: 1, online: 1, cod: 1 } }
    ]);

    const vendorsAgg = await Vendor.aggregate([
      { $match: { status: 'approved' } },
      { $lookup: {
          from: "orders",
          let: { vendorId: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [ { $eq: ["$vendor_id", "$$vendorId"] }, { $eq: ["$status", "Delivered"] } ] } } },
            { $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                grossValue: { $sum: "$total_amount" },
                vendorShare: { $sum: "$vendor_earning" },
                commission: { $sum: "$admin_commission" },
                codTotal: { $sum: { $cond: [{ $eq: ["$payment_method", "COD"] }, "$admin_commission", 0] } },
                codDue: { $sum: { $cond: [{ $and: [{ $eq: ["$payment_method", "COD"] }, { $eq: ["$cod_commission_status", "Pending"] }] }, "$admin_commission", 0] } },
                avgCommission: { $avg: "$commission_percentage" }
            }}
          ],
          as: "orderStats"
      }},
      { $unwind: { path: "$orderStats", preserveNullAndEmptyArrays: true } },
      { $project: {
          id: "$_id",
          name: "$shop_name",
          ownerName: "$owner_name",
          email: 1,
          active: "$is_active",
          orders: { $ifNull: ["$orderStats.totalOrders", 0] },
          grossValue: { $ifNull: ["$orderStats.grossValue", 0] },
          vendorShare: { $ifNull: ["$orderStats.vendorShare", 0] },
          commission: { $ifNull: ["$orderStats.commission", 0] },
          codTotal: { $ifNull: ["$orderStats.codTotal", 0] },
          codDue: { $ifNull: ["$orderStats.codDue", 0] },
          avgCommission: { $ifNull: ["$orderStats.avgCommission", 0] }
      }},
      { $sort: { vendorShare: -1 } }
    ]);

    const rawWithdrawals = await WithdrawalRequest.find()
      .populate("vendor_id", "shop_name owner_name")
      .sort({ created_at: -1 })
      .limit(100)
      .lean();
    const withdrawals = rawWithdrawals.map((w) => ({
      ...w,
      id: w._id,
      vendorName: w.vendor_id?.shop_name || "Vendor",
    }));

    const codSummaryAgg = await Vendor.aggregate([
      { $match: { status: 'approved' } },
      { $lookup: {
          from: "orders",
          let: { vendorId: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [ { $eq: ["$vendor_id", "$$vendorId"] }, { $eq: ["$status", "Delivered"] }, { $eq: ["$payment_method", "COD"] } ] } } }
          ],
          as: "orders"
      }},
      { $unwind: "$orders" },
      { $group: {
          _id: "$_id",
          vendorName: { $first: "$shop_name" },
          codTotal: { $sum: "$orders.total_amount" },
          commission: { $sum: "$orders.admin_commission" },
          deposited: { $sum: { $cond: [{ $eq: ["$orders.cod_commission_status", "Deducted"] }, "$orders.admin_commission", 0] } },
          remaining: { $sum: { $cond: [{ $eq: ["$orders.cod_commission_status", "Pending"] }, "$orders.admin_commission", 0] } }
      }},
      { $match: { codTotal: { $gt: 0 } } },
      { $sort: { remaining: -1 } },
      { $project: { vendorId: "$_id", vendorName: 1, codTotal: 1, commission: 1, deposited: 1, remaining: 1, _id: 0 } }
    ]);

    res.json({
      overview: {
        grossTotal: overview.grossTotal,
        totalVendorPaid: overview.totalVendorPaid,
        commissionEarned: overview.totalCommission,
        totalOrders: overview.totalOrders,
        codCommission: codOverview.totalCodCommission,
        codPending: codOverview.codPending,
        codCollected: codOverview.codCollected,
        onlineCommission: overview.totalCommission - codOverview.totalCodCommission,
        pendingWithdrawals: pendingWithdrawals.pendingTotal,
        pendingCount: pendingWithdrawals.pendingCount,
      },
      monthlyRevenue,
      vendors: vendorsAgg,
      withdrawals,
      codSummary: codSummaryAgg,
    });
  } catch (err) {
    console.error("ADMIN PANEL ERROR:", err);
    res.status(500).json({ message: "Failed to load admin panel" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/vendors
══════════════════════════════════════════════════ */
const getVendorList = async (req, res) => {
  try {
    const period = req.query.period || "all"; 
    let matchCondition = { status: "Delivered" };
    
    if (period === "month") {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0,0,0,0);
      matchCondition.delivered_at = { $gte: startOfMonth };
    } else if (period === "week") {
      const startOfWeek = new Date();
      startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
      startOfWeek.setHours(0,0,0,0);
      matchCondition.delivered_at = { $gte: startOfWeek };
    }

    const vendors = await Vendor.aggregate([
      { $match: { status: 'approved' } },
      { $lookup: {
          from: "orders",
          let: { vendorId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$vendor_id", "$$vendorId"] }, ...matchCondition } },
            { $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                grossValue: { $sum: "$total_amount" },
                vendorShare: { $sum: "$vendor_earning" },
                commission: { $sum: "$admin_commission" },
                codDue: { $sum: { $cond: [{ $and: [{ $eq: ["$payment_method", "COD"] }, { $eq: ["$cod_commission_status", "Pending"] }] }, "$admin_commission", 0] } }
            }}
          ],
          as: "o"
      }},
      { $unwind: { path: "$o", preserveNullAndEmptyArrays: true } },
      { $project: {
          id: "$_id",
          name: "$shop_name",
          ownerName: "$owner_name",
          email: 1,
          active: "$is_active",
          orders: { $ifNull: ["$o.totalOrders", 0] },
          grossValue: { $ifNull: ["$o.grossValue", 0] },
          vendorShare: { $ifNull: ["$o.vendorShare", 0] },
          commission: { $ifNull: ["$o.commission", 0] },
          codDue: { $ifNull: ["$o.codDue", 0] }
      }},
      { $sort: { vendorShare: -1 } }
    ]);

    res.json({ vendors });
  } catch (err) {
    console.error("VENDOR LIST ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor list" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/vendor/:vendorId
══════════════════════════════════════════════════ */
const getVendorDetail = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const vendor = await Vendor.findById(vendorId).lean();
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const profile = await VendorProfile.findOne({ vendor_id: vendor.vendor_id }).lean() || {};

    const stats = await walletModel.getEarningStats(vendorId);
    const walletSummary = await walletModel.getWalletSummary(vendorId);
    const graph = await walletModel.getGraphData(vendorId);
    const transactions = await walletModel.getTransactions(vendorId, 20);
    const codDue = await walletModel.getCodCommissionDue(vendorId);
    const withdrawn = await walletModel.getTotalWithdrawn(vendorId);
    const grossData = await walletModel.getGrossOrderValue(vendorId);

    res.json({
      vendor: {
        id: vendor._id,
        name: vendor.shop_name,
        ownerName: vendor.owner_name,
        email: vendor.email,
        phone: vendor.phone,
        isActive: vendor.is_active,
        bankName: profile.bank_name,
        accountNum: profile.account_number,
        ifsc: profile.ifsc_code,
        holder: profile.account_holder,
      },
      wallet: {
        availableBalance: Number(walletSummary.availableBalance),
        processingBalance: Number(walletSummary.processingBalance),
        totalEarned: Number(grossData.totalVendorEarning),
        grossTotal: Number(grossData.grossTotal),
        totalCommission: Number(grossData.totalCommission),
        withdrawn,
        codCommissionDue: codDue,
        totalOrders: Number(grossData.totalOrders),
      },
      stats,
      graph,
      transactions,
    });
  } catch (err) {
    console.error("VENDOR DETAIL ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor detail" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/approve
══════════════════════════════════════════════════ */
const approveWithdrawal = async (req, res) => {
  try {
    const adminId = req.auth.id;
    const requestId = req.params.id;

    const request = await WithdrawalRequest.findById(requestId);
    if (!request) return res.status(404).json({ message: "Withdrawal request not found" });
    if (request.status !== "Pending") return res.status(400).json({ message: `Request is already ${request.status}` });

    request.status = "Approved";
    request.admin_id = adminId;
    await request.save();

    await VendorWalletTransaction.findOneAndUpdate(
      { vendor_id: request.vendor_id, type: 'WITHDRAWAL', status: 'Processing' },
      { status: 'Completed' },
      { sort: { created_at: -1 } }
    );

    res.json({ success: true, message: "Withdrawal approved successfully" });
  } catch (err) {
    console.error("APPROVE WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to approve withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/complete
══════════════════════════════════════════════════ */
const completeWithdrawal = async (req, res) => {
  try {
    const requestId = req.params.id;
    const request = await WithdrawalRequest.findById(requestId);
    if (!request) return res.status(404).json({ message: "Request not found" });

    request.status = "Completed";
    await request.save();

    res.json({ success: true, message: "Withdrawal marked as completed" });
  } catch (err) {
    console.error("COMPLETE WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to complete withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/reject
══════════════════════════════════════════════════ */
const rejectWithdrawal = async (req, res) => {
  try {
    const adminId = req.auth.id;
    const requestId = req.params.id;
    const remarks = req.body.remarks || "Rejected by admin";

    const request = await WithdrawalRequest.findById(requestId);
    if (!request) return res.status(404).json({ message: "Request not found" });

    request.status = "Rejected";
    request.remarks = remarks;
    request.admin_id = adminId;
    await request.save();

    await walletModel.insertTransaction({
      vendor_id: request.vendor_id,
      type: "WITHDRAWAL",
      amount: request.amount,
      credit: request.amount,
      debit: 0,
      status: "Completed",
      notes: `Withdrawal rejected: ${remarks}`,
      source: "ADMIN",
    });

    res.json({ success: true, message: "Withdrawal rejected and amount reversed" });
  } catch (err) {
    console.error("REJECT WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to reject withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/withdrawals
══════════════════════════════════════════════════ */
const getAllWithdrawals = async (req, res) => {
  try {
    const status = req.query.status || null;
    const query = status ? { status } : {};
    
    const rawWithdrawals = await WithdrawalRequest.find(query)
      .populate('vendor_id', 'shop_name owner_name')
      .sort({ created_at: -1 })
      .limit(100)
      .lean();

    const withdrawals = rawWithdrawals.map((w) => ({
      ...w,
      id: w._id,
      vendorName: w.vendor_id?.shop_name || "Vendor",
    }));

    res.json({ withdrawals });
  } catch (err) {
    console.error("GET WITHDRAWALS ERROR:", err);
    res.status(500).json({ message: "Failed to load withdrawals" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/cod-summary
══════════════════════════════════════════════════ */
const getCodSummary = async (req, res) => {
  try {
    const codSummary = await Vendor.aggregate([
      { $match: { status: 'approved' } },
      { $lookup: {
          from: "orders",
          let: { vendorId: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [ { $eq: ["$vendor_id", "$$vendorId"] }, { $eq: ["$status", "Delivered"] }, { $eq: ["$payment_method", "COD"] } ] } } }
          ],
          as: "orders"
      }},
      { $unwind: "$orders" },
      { $group: {
          _id: "$_id",
          vendorName: { $first: "$shop_name" },
          ownerName: { $first: "$owner_name" },
          codTotal: { $sum: "$orders.total_amount" },
          commission: { $sum: "$orders.admin_commission" },
          deposited: { $sum: { $cond: [{ $eq: ["$orders.cod_commission_status", "Deducted"] }, "$orders.admin_commission", 0] } },
          remaining: { $sum: { $cond: [{ $eq: ["$orders.cod_commission_status", "Pending"] }, "$orders.admin_commission", 0] } },
          totalCodOrders: { $sum: 1 }
      }},
      { $match: { codTotal: { $gt: 0 } } },
      { $sort: { remaining: -1 } },
      { $project: { vendorId: "$_id", vendorName: 1, ownerName: 1, codTotal: 1, commission: 1, deposited: 1, remaining: 1, totalCodOrders: 1, _id: 0 } }
    ]);
    res.json({ codSummary });
  } catch (err) {
    console.error("COD SUMMARY ERROR:", err);
    res.status(500).json({ message: "Failed to load COD summary" });
  }
};

module.exports = {
  getAdminEarningPanel,
  getVendorList,
  getVendorDetail,
  approveWithdrawal,
  completeWithdrawal,
  rejectWithdrawal,
  getAllWithdrawals,
  getCodSummary,
};
