const mongoose = require("mongoose");

const withdrawalRequestSchema = new mongoose.Schema(
  {
    vendor_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      index: true,
    },
    amount:      { type: Number, required: true },
    status:      { type: String, default: "Pending", index: true,
                   enum: ["Pending", "Processing", "Approved", "Completed", "Rejected"] },
    reference_id: { type: String },
    approved_by:  { type: String },
    approved_at:  { type: Date },
    admin_id:     { type: String },
    remarks:      { type: String },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

module.exports =
  mongoose.models.WithdrawalRequest ||
  mongoose.model("WithdrawalRequest", withdrawalRequestSchema);
