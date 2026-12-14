const express = require("express");
const router = express.Router();

const { verifyUser } = require("../middleware/authMiddleware");

router.get("/", verifyUser("admin"), async (req, res) => {
  const { entity } = req.query;

  // ✅ Only allow these entities
  const allowedEntities = ["admin", "user", "vendor"];

  if (!allowedEntities.includes(entity)) {
    return res.status(400).json({ message: "Invalid entity type" });
  }

  try {
    const [rows] = await db.query(
      `
      SELECT 
        a.id,
        a.entity,
        a.action,
        a.description,
        a.ip_address,
        a.created_at,
        ad.email
      FROM admin_audit_logs a
      LEFT JOIN admins ad ON ad.id = a.admin_id
      WHERE a.entity = ?
      ORDER BY a.created_at DESC
      LIMIT 200
      `,
      [entity]
    );

    res.json(rows);

  } catch (err) {
    console.error("AUDIT ERROR:", err);
    res.status(500).json({ message: "Audit fetch failed" });
  }
});

module.exports = router;
