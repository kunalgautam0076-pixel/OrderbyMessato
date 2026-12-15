const express = require("express");
const router = express.Router();

const { verifyUser } = require("../middleware/authMiddleware");
const AdminAudit = require("../models/adminAuditMongoModel");

router.get("/", verifyUser("admin"), async (req, res) => {
  const { entity } = req.query;

  // ✅ Only allow these entities
  const allowedEntities = ["admin", "user", "vendor"];

  if (!allowedEntities.includes(entity)) {
    return res.status(400).json({ message: "Invalid entity type" });
  }

  try {
    const logs = await AdminAudit.find({ entity })
      .populate("admin_id", "email")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const rows = logs.map((a) => ({
      id: a._id,
      entity: a.entity,
      action: a.action,
      description: a.description,
      ip_address: a.ip_address,
      created_at: a.createdAt || a.created_at,
      email: a.admin_id?.email || null,
    }));

    res.json(rows);
  } catch (err) {
    console.error("AUDIT ERROR:", err);
    res.status(500).json({ message: "Audit fetch failed" });
  }
});

module.exports = router;
