

const adminAuditLogger = (entityName = "admin", actionName = "access") => {
  return (req, res, next) => {

    res.on("finish", () => {

      if (res.statusCode >= 200 && res.statusCode < 400) {

        if (!req.user || req.user.role !== "admin") return;

        const adminId = req.user.id;

        const ip =
          req.headers["x-forwarded-for"] ||
          req.socket.remoteAddress ||
          "unknown";

        const description = `${req.method} ${req.originalUrl}`;

        db.query(
          `
          INSERT INTO admin_audit_logs
          (admin_id, entity, action, description, ip_address)
          VALUES (?, ?, ?, ?, ?)
          `,
          [adminId, entityName, actionName, description, ip],
          (err) => {
            if (err) {
              console.error("❌ AUDIT LOG FAIL:", err.message);
            }
          }
        );
      }
    });

    next();
  };
};

module.exports = adminAuditLogger;
