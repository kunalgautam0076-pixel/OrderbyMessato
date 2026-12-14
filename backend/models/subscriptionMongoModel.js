const mongoose = require("mongoose");

const subscriptionPlanSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    duration_days: { type: Number, required: true },
    features: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, default: "active" },
  },
  { timestamps: true }
);

const userSubscriptionSchema = new mongoose.Schema(
  {
    user_id: { type: String, ref: "User", required: true },
    plan_id: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    start_date: { type: Date, default: null },
    end_date: { type: Date, default: null },
    status: { type: String, default: "active" },
  },
  { timestamps: true }
);

const vendorSubscriptionSchema = new mongoose.Schema(
  {
    vendor_id: { type: String, ref: "Vendor", required: true },
    plan_id: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    start_date: { type: Date, default: null },
    end_date: { type: Date, default: null },
    status: { type: String, default: "active" },
  },
  { timestamps: true }
);

module.exports = {
  SubscriptionPlan:
    mongoose.models.SubscriptionPlan || mongoose.model("SubscriptionPlan", subscriptionPlanSchema),
  UserSubscription:
    mongoose.models.UserSubscription || mongoose.model("UserSubscription", userSubscriptionSchema),
  VendorSubscription:
    mongoose.models.VendorSubscription || mongoose.model("VendorSubscription", vendorSubscriptionSchema),
};
