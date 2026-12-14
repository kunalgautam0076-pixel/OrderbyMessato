const mongoose = require("mongoose");

const vendorNotificationSchema = new mongoose.Schema(
  {
    vendor_id: { type: String, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.VendorNotification ||
  mongoose.model("VendorNotification", vendorNotificationSchema);
