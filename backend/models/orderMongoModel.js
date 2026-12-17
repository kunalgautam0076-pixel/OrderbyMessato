const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    vendor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", required: true },
    user_id:   { type: mongoose.Schema.Types.ObjectId, ref: "User",   required: true },
    items: [
      {
        menu_id:  { type: String },
        name:     { type: String, required: true },
        price:    { type: Number, required: true },
        quantity: { type: Number, required: true },
        image:    { type: String },
      }
    ],
    status:             { type: String, default: "Pending" },
    payment_status:     { type: String, default: "Pending" },
    payment_method:     { type: String },
    razorpay_order_id:  { type: String },
    razorpay_payment_id:{ type: String },
    razorpay_signature: { type: String },

    total_amount:     { type: Number, default: 0 },
    item_total:       { type: Number, default: 0 },
    delivery_charge:  { type: Number, default: 0 },
    handling_charge:  { type: Number, default: 0 },
    gst_amount:       { type: Number, default: 0 },

    // Earnings / commission (set when order is Delivered)
    vendor_earning:        { type: Number, default: 0 },
    admin_commission:      { type: Number, default: 0 },
    commission_percentage: { type: Number, default: 10 },

    // COD commission tracking
    cod_commission_status: {
      type: String,
      enum: ["Pending", "Deducted", "NA"],
      default: "NA",
    },

    address:       { type: String },
    latitude:      { type: Number, default: null },
    longitude:     { type: Number, default: null },
    order_date:    { type: String },
    order_type:    { type: String, default: "One-Time" },
    refund_id:     { type: String },
    delivery_otp:  { type: String },
    meal_time:     { type: String },
    delivery_time: { type: Date },
    delivered_at:  { type: Date },

    cancel_reason: { type: String },
    reject_reason: { type: String },

    // Settlement tracking
    settlement_status: { type: String, default: null },
    settlement_date:   { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

orderSchema.index({ user_id: 1, created_at: -1 });
orderSchema.index({ vendor_id: 1, status: 1, created_at: -1 });

module.exports =
  mongoose.models.Order || mongoose.model("Order", orderSchema);
