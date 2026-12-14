const mongoose = require("mongoose");

const vendorDocumentSchema = new mongoose.Schema(
  {
    vendor_id: { type: String, required: true, index: true },
    document_type: { type: String },
    document_url: { type: String },
    status: { type: String, default: "pending" },
    reject_reason: { type: String },
    verified_by: { type: String },
    verified_at: { type: Date },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.VendorDocument ||
  mongoose.model("VendorDocument", vendorDocumentSchema);
