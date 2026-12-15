const express = require("express");
const router = express.Router();
const Notification = require("../models/notificationMongoModel");
const { verifyUser } = require("../middleware/authMiddleware");

/* =========================
   GET ALL NOTIFICATIONS
========================= */
router.get("/", verifyUser("admin"), async (req, res) => {
  try {
    const rows = await Notification.find().sort({ createdAt: -1 }).limit(20);
    res.json(rows);
  } catch (err) {
    console.error("Notification fetch error:", err);
    res.status(500).json({ error: "DB error" });
  }
});

/* =========================
   UNREAD COUNT
========================= */
router.get("/count", verifyUser("admin"), async (req, res) => {
  try {
    const count = await Notification.countDocuments({ is_read: false });
    res.json({ count });
  } catch (err) {
    console.error("NOTIFICATION COUNT ERROR:", err.message);
    res.status(500).json({ message: "Notification count failed" });
  }
});

/* =========================
   MARK AS READ
========================= */
router.put("/:id/read", verifyUser("admin"), async (req, res) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { is_read: true });
    res.json({ success: true });
  } catch (err) {
    console.error("Notification read error:", err);
    res.status(500).json({ error: "DB error" });
  }
});

module.exports = router;
