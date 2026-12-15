const mongoose = require('mongoose');

const adminAuditSchema = new mongoose.Schema({
  admin_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  entity: { type: String },
  entity_id: { type: String, default: null },
  action: { type: String },
  description: { type: String },
  ip_address: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('AdminAudit', adminAuditSchema);
