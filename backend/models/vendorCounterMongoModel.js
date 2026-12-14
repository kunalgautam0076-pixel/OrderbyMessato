const mongoose = require("mongoose");

const vendorCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true },
  },
  { versionKey: false }
);

module.exports = mongoose.model(
  "VendorCounter",
  vendorCounterSchema,
  "counters"
);
