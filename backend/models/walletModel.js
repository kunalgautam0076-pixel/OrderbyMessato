/* ─────────────────────────────────────────────────────
   walletModel.js  (Mongoose / MongoDB — no MySQL)
   All helper queries for vendor wallet / earnings.
───────────────────────────────────────────────────── */
const mongoose = require("mongoose");
const VendorWalletTransaction = require("./vendorWalletTransactionMongoModel");
const Order = require("./orderMongoModel");

// Helper: cast to ObjectId only when the string is a valid 24-hex ObjectId
const toId = (id) => {
  try {
    return new mongoose.Types.ObjectId(id);
  } catch {
    return id; // leave as-is; Mongoose will reject it if invalid
  }
};

/* ── 1. Wallet balance summary ── */
const getWalletSummary = async (vendorId) => {
  const vid = toId(vendorId);
  const agg = await VendorWalletTransaction.aggregate([
    { $match: { vendor_id: vid } },
    {
      $group: {
        _id: null,
        totalCredit: { $sum: "$credit" },
        totalDebit:  { $sum: "$debit"  },
        availableBalance: {
          $sum: {
            $cond: [{ $eq: ["$status", "Completed"] },
              { $subtract: ["$credit", "$debit"] }, 0]
          }
        },
        processingBalance: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$status", "Processing"] }, { $gt: ["$credit", 0] }] },
              "$credit", 0
            ]
          }
        },
      }
    }
  ]);
  return agg[0] || {
    totalCredit: 0, totalDebit: 0, availableBalance: 0, processingBalance: 0
  };
};

/* ── 2. COD commission due ── */
const getCodCommissionDue = async (vendorId) => {
  const vid = toId(vendorId);
  const agg = await VendorWalletTransaction.aggregate([
    {
      $match: {
        vendor_id: vid,
        type: "COD_COMMISSION",
        status: "Completed",
        settlement_status: "Pending",
      }
    },
    { $group: { _id: null, codDue: { $sum: { $abs: "$debit" } } } }
  ]);
  return Number(agg[0]?.codDue || 0);
};

/* ── 3. Total withdrawn ── */
const getTotalWithdrawn = async (vendorId) => {
  const vid = toId(vendorId);
  const agg = await VendorWalletTransaction.aggregate([
    { $match: { vendor_id: vid, type: "WITHDRAWAL", status: "Completed" } },
    { $group: { _id: null, totalWithdrawn: { $sum: "$debit" } } }
  ]);
  return Number(agg[0]?.totalWithdrawn || 0);
};

/* ── 4. Earning stats (today / weekly / monthly / all-time) ── */
const getEarningStats = async (vendorId) => {
  const vid = toId(vendorId);
  const now = new Date();

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const base = { vendor_id: vid, status: "Delivered" };

  const run = async (extra) => {
    const agg = await Order.aggregate([
      { $match: { ...base, ...extra } },
      { $group: { _id: null, amount: { $sum: "$vendor_earning" } } }
    ]);
    return Number(agg[0]?.amount || 0);
  };

  const [today, weekly, monthly, allTime] = await Promise.all([
    run({ delivered_at: { $gte: startOfToday } }),
    run({ delivered_at: { $gte: startOfWeek } }),
    run({ delivered_at: { $gte: startOfMonth } }),
    run({}),
  ]);

  return { today, weekly, monthly, allTime };
};

/* ── 5. 7-day graph data ── */
const getGraphData = async (vendorId) => {
  const vid = toId(vendorId);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const rows = await Order.aggregate([
    {
      $match: {
        vendor_id: vid,
        status: "Delivered",
        delivered_at: { $gte: sevenDaysAgo },
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$delivered_at" } },
        amount: { $sum: "$vendor_earning" }
      }
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: "$_id", amount: 1 } }
  ]);
  return rows;
};

/* ── 6. Recent transactions ── */
const getTransactions = async (vendorId, limit = 30) => {
  const vid = toId(vendorId);
  const rows = await VendorWalletTransaction.find({ vendor_id: vid })
    .sort({ created_at: -1 })
    .limit(limit)
    .lean();

  return rows.map((t) => ({
    id:         t._id,
    type:       t.type,
    amount:     t.amount,
    credit:     t.credit,
    debit:      t.debit,
    balance:    t.balance,
    status:     t.status,
    notes:      t.notes,
    source:     t.source,
    created_at: t.created_at,
    ref:        t.reference_id || `TXN-${t._id}`,
  }));
};

/* ── 7. COD orders pending deposit ── */
const getCodPendingOrders = async (vendorId) => {
  const vid = toId(vendorId);
  return Order.find({
    vendor_id: vid,
    payment_method: "COD",
    status: "Delivered",
    cod_commission_status: "Pending",
  })
    .sort({ delivered_at: -1 })
    .lean();
};

/* ── 8. Insert a wallet transaction ── */
const insertTransaction = async ({
  vendor_id,
  order_id  = null,
  type,
  amount,
  credit           = 0,
  debit            = 0,
  status           = "Completed",
  notes            = null,
  source           = "SYSTEM",
  settlement_status = null,
}) => {
  const vid = toId(vendor_id);

  // Compute running balance
  const lastTxn = await VendorWalletTransaction.findOne({ vendor_id: vid })
    .sort({ created_at: -1 })
    .lean();
  const lastBalance = Number(lastTxn?.balance || 0);
  const newBalance  = lastBalance + credit - debit;

  const txn = new VendorWalletTransaction({
    vendor_id: vid,
    order_id:  order_id ? toId(order_id) : null,
    type,
    amount,
    credit,
    debit,
    balance: newBalance,
    status,
    notes,
    source,
    settlement_status,
  });

  const saved = await txn.save();
  return saved._id;
};

/* ── 9. Gross order value ── */
const getGrossOrderValue = async (vendorId) => {
  const vid = toId(vendorId);
  const agg = await Order.aggregate([
    { $match: { vendor_id: vid, status: "Delivered" } },
    {
      $group: {
        _id: null,
        grossTotal:          { $sum: "$total_amount"     },
        totalCommission:     { $sum: "$admin_commission" },
        totalVendorEarning:  { $sum: "$vendor_earning"   },
        totalOrders:         { $sum: 1 },
      }
    }
  ]);
  return agg[0] || {
    grossTotal: 0, totalCommission: 0, totalVendorEarning: 0, totalOrders: 0
  };
};

module.exports = {
  getWalletSummary,
  getCodCommissionDue,
  getTotalWithdrawn,
  getEarningStats,
  getGraphData,
  getTransactions,
  getCodPendingOrders,
  insertTransaction,
  getGrossOrderValue,
};
