const mongoose = require("mongoose");

const vendorSchema = new mongoose.Schema(
  {
    vendor_id: {
      type: Number,
      required: true,
      unique: true,
    },
    shop_name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    owner_name: { type: String },

    phone: { type: String, required: true },
    location: { type: String },
    city: { type: String },
    area: { type: String },
    latitude: { type: Number },
    longitude: { type: Number },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "incomplete"],
      default: "incomplete",
    },
    reject_reason: { type: String },
    resubmitted: { type: Number, default: 0 },
    is_active: {
      type: Boolean,
      default: true,
    },
    breakfast: { type: Boolean, default: false },
    lunch: { type: Boolean, default: false },
    dinner: { type: Boolean, default: false },
  },
  { timestamps: true }
);

vendorSchema.index({ status: 1, is_active: 1 });

module.exports = mongoose.model("Vendor", vendorSchema);
