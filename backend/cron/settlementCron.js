const Order = require("../models/orderMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");

const runSettlement = async () => {
  try {
    console.log("⏳ Running settlement job...");

    const now = new Date();
    
    /* ==============================
       ✅ SETTLE ORDER EARNINGS
    ============================== */
    const pendingOrders = await Order.find({
      settlement_date: { $lte: now, $ne: null },
      $or: [{ settlement_status: null }, { settlement_status: { $ne: 'Settled' } }]
    });

    const orderIds = pendingOrders.map(o => o._id);

    const result = await VendorWalletTransaction.updateMany(
      {
        order_id: { $in: orderIds },
        status: { $regex: /^processing$/i },
        type: { $regex: /^online_earning$/i }
      },
      {
        $set: { status: 'Completed' }
      }
    );

    await Order.updateMany(
      { _id: { $in: orderIds } },
      { $set: { settlement_status: 'Settled' } }
    );

    console.log(`✅ Settlement done — Rows affected: ${result.modifiedCount}`);

    /* ==============================
       🔍 DEBUG — WHAT IS STILL PENDING?
    ============================== */
    const pending = await VendorWalletTransaction.aggregate([
      {
        $match: {
          status: { $regex: /^processing$/i },
          type: { $regex: /^online_earning$/i }
        }
      },
      {
        $lookup: {
          from: "orders",
          localField: "order_id",
          foreignField: "_id",
          as: "order"
        }
      },
      { $unwind: "$order" },
      {
        $project: {
          id: "$_id",
          status: 1,
          type: 1,
          settlement_date: "$order.settlement_date",
          nowTime: new Date(),
          seconds_left: {
            $divide: [
              { $subtract: ["$order.settlement_date", new Date()] },
              1000
            ]
          }
        }
      }
    ]);
    
    console.log(pending);

    if (pending.length > 0) {
      console.log("⚠️ Still waiting for settlement:");
      pending.forEach(row => {
        console.log(row);
      });
    } else {
      console.log("🎉 No pending settlements");
    }

  } catch (err) {
    console.error("❌ Settlement cron error:", err);
  }
};

module.exports = runSettlement;