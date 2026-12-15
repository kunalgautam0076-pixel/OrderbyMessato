

const AdminAudit = require("../models/adminAuditMongoModel");

const adminAuditLogger = (entityName = "admin", actionName = "access") => {
  return (req, res, next) => {
    res.on("finish", async () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        if (!req.user || req.user.role !== "admin") return;

        const adminId = req.user.id;
        const ip =
          req.headers["x-forwarded-for"] ||
          req.socket?.remoteAddress ||
          "unknown";
        const description = `${req.method} ${req.originalUrl}`;

        try {
          await AdminAudit.create({
            admin_id: adminId,
            entity: entityName,
            action: actionName,
            description,
            ip_address: ip,
          });
        } catch (err) {
          console.error("❌ AUDIT LOG FAIL:", err.message);
        }
      }
    });

    next();
  };
};

module.exports = adminAuditLogger;
