const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  vendor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
  menu_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Menu' },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rating: { type: Number, required: true },
  comment: { type: String }
}, { timestamps: true });

reviewSchema.index({ menu_id: 1 });

module.exports = mongoose.model('Review', reviewSchema);
