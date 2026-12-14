/* ─────────────────────────────────────────────────────
   orderModel.js  (Mongoose / MongoDB — no MySQL)
   Legacy helper wrappers kept for backward compatibility.
───────────────────────────────────────────────────── */
const Order = require("./orderMongoModel");

exports.getOrderById = async (orderId) => {
  return Order.findById(orderId).lean();
};

exports.updateOrderEarning = async (orderId, adminCommission, vendorEarning) => {
  await Order.findByIdAndUpdate(orderId, {
    $set: { admin_commission: adminCommission, vendor_earning: vendorEarning },
  });
};