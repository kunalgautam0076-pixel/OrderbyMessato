const orderModel = require("../models/orderModel");
const walletModel = require("../models/walletModel");
exports.handleDeliveredOrder = async (orderId) => {
  const order = await orderModel.getOrderById(orderId);
  if (!order || order.vendor_earning) return;

  const commission = order.total_amount * 0.1;
  const vendorEarning = order.total_amount - commission;

  const settlementDate = new Date();
  settlementDate.setDate(settlementDate.getDate() + 2);

  await orderModel.updateOrderEarning(
    orderId,
    commission,
    vendorEarning,
    settlementDate
  );

  if (order.payment_method !== "COD") {
    await walletModel.insertTransaction({
      vendor_id: order.vendor_id,
      order_id: orderId,
      type: "ONLINE_EARNING",
      amount: vendorEarning,
      status: "Processing",
    });
  } else {
    await walletModel.insertTransaction({
      vendor_id: order.vendor_id,
      order_id: orderId,
      type: "COD_COMMISSION",
      amount: -commission,
      status: "Completed",
    });
  }
};