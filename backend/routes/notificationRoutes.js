const express = require("express");
const router = express.Router();

const { URL } = require("url");
require("dotenv").config();

const verifyToken = require("../middleware/verifytoken");

/* =========================
   DB SETUP
========================= */
const Notification = require("../models/notificationMongoModel");

router.get("/", verifyToken, async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.json([]);
    }

    const userId = req.user.id;

    const notifications = await Notification.find({ user_id: userId })
      .sort({ createdAt: -1 });

    const rows = notifications.map(n => ({
      id: n._id,
      order_id: n.order_id,
      message: n.message,
      is_read: n.is_read ? 1 : 0,
      created_at: n.createdAt || n.created_at || new Date()
    }));

    res.json(rows);
  } catch (err) {
    console.error("❌ Notification fetch error:", err);
    res.json([]);
  }
});

router.put("/:id/read", verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    await Notification.findOneAndUpdate(
      { _id: id, user_id: userId },
      { is_read: true }
    );

    res.json({ success: true });
  } catch (err) {
    console.error("❌ Mark read error:", err);
    res.status(500).json({ success: false });
  }
});

module.exports = router;
