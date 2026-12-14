const mongoose = require('mongoose');

const billSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  phone: { type: String },
  total_amount: { type: Number, default: 0 },
  bill_url: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('Bill', billSchema);
