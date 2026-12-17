const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  vendor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
  type: { type: String },
  title: { type: String, required: true },
  message: { type: String, required: true },
  is_read: { type: Boolean, default: false }
}, { timestamps: true });

notificationSchema.index({ user_id: 1, is_read: 1, createdAt: -1 });
notificationSchema.index({ vendor_id: 1, is_read: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
