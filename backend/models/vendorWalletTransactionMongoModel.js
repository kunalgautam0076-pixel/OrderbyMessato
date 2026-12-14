const mongoose = require("mongoose");

/* ─────────────────────────────────────────────────────────
   VendorWalletTransaction — fully typed Mongoose schema.

   type values:
     ONLINE_EARNING   – vendor earns from an online-paid order
     COD_COMMISSION   – admin commission due on a COD order
     SETTLEMENT       – vendor deposits COD commission to admin
     WITHDRAWAL       – vendor withdraws from available balance
     REVERSAL         – rejected withdrawal amount credited back
───────────────────────────────────────────────────────── */
const walletTransactionSchema = new mongoose.Schema(
  {
    vendor_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      index: true,
    },
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    type: {
      type: String,
      required: true,
      enum: [
        "ONLINE_EARNING",
        "COD_COMMISSION",
        "SETTLEMENT",
        "WITHDRAWAL",
        "REVERSAL",
      ],
    },
    amount:  { type: Number, required: true },
    credit:  { type: Number, default: 0 },
    debit:   { type: Number, default: 0 },
    balance: { type: Number, default: 0 },   // running balance snapshot

    status: {
      type: String,
      default: "Completed",
      enum: ["Pending", "Processing", "Completed", "Rejected"],
    },

    settlement_status: {
      type: String,
      enum: ["Pending", "Settled", "NA", null],
      default: null,
    },
    settlement_date: { type: Date, default: null },

    notes:        { type: String, default: null },
    source:       { type: String, default: "SYSTEM" },
    reference_id: { type: String, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

module.exports =
  mongoose.models.VendorWalletTransaction ||
  mongoose.model("VendorWalletTransaction", walletTransactionSchema);
