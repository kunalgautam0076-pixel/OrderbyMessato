const AdminAudit = require("../models/adminAuditMongoModel");

const auditLog = ({ entity, action, description = "", getEntityId }) => {
  return (req, res, next) => {
    res.on("finish", async () => {
      if (!req.user) return;
      if (res.statusCode < 200 || res.statusCode >= 300) return;

      const entityId = getEntityId ? getEntityId(req) : null;

      try {
        await AdminAudit.create({
          admin_id: req.user.id,
          entity,
          entity_id: entityId ? String(entityId) : null,
          action,
          description,
          ip_address: req.ip,
        });
      } catch (err) {
        console.error("❌ AUDIT LOG ERROR:", err.message);
      }
    });

    next();
  };
};

module.exports = auditLog;
