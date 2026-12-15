const express = require("express");
const router = express.Router();
const User = require("../models/userMongoModel");
const Order = require("../models/orderMongoModel");
const Subscription = require("../models/subscriptionMongoModel");
const { verifyUser } = require("../middleware/authMiddleware");
const audit = require("../middleware/adminAuditMiddleware");
const auditLog = require("../middleware/auditLogger");

/* =============================
   GET USER STATS
============================= */
router.get(
  "/stats",
  verifyUser("admin"),
  audit("user", "view_user_stats"),
  async (req, res) => {
    try {
      const total = await User.countDocuments();
      const active = await User.countDocuments({ status: "active" });
      const blocked = await User.countDocuments({ status: "blocked" });
      
      const oneWeekAgo = new Date();
      oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
      const newWeek = await User.countDocuments({ createdAt: { $gte: oneWeekAgo } });

      res.json({ total, active, blocked, newWeek });
    } catch (err) {
      console.error("Stats error:", err);
      res.status(500).json({ message: "DB error" });
    }
  }
);

/* =============================
   GET USERS (SEARCH + PAGINATION)
============================= */
router.get(
  "/",
  verifyUser("admin"),
  audit("user", "view_users"),
  async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const search = req.query.search || "";
    const skip = (page - 1) * limit;

    let query = {};
    if (search) {
      const regex = new RegExp(search, "i");
      query = { $or: [{ name: regex }, { user_number: regex }] };
    }

    try {
      const usersData = await User.find(query).sort({ _id: -1 }).skip(skip).limit(limit).lean();
      const total = await User.countDocuments(query);

      const users = await Promise.all(usersData.map(async (u) => {
        const ordersCount = await Order.distinct('_id', { user_id: u._id }).then(res => res.length).catch(() => 0);
        const subsCount = await Subscription.distinct('_id', { user_id: u._id, status: 'active' }).then(res => res.length).catch(() => 0);
        
        return {
          id: u._id,
          name: u.name,
          email: u.email,
          user_number: u.user_number,
          status: u.status,
          block_reason: u.block_reason,
          location: u.location || null,
          created_at: u.createdAt || u.created_at,
          orders: ordersCount,
          subscriptions: subsCount
        };
      }));

      res.json({ users, total });
    } catch (err) {
      console.error("Users fetch error:", err);
      res.status(500).json({ message: "DB error" });
    }
  }
);

/* =============================
   BLOCK / UNBLOCK USER
============================= */
router.put(
  "/:id/status",
  verifyUser("admin"),
  auditLog({
    entity: "user",
    action: "update",
    description: "User status updated",
    getEntityId: (req) => req.params.id,
  }),
  async (req, res) => {
    const { status, reason } = req.body;
    const update = status === "blocked" 
      ? { status, block_reason: reason } 
      : { status, block_reason: null };

    try {
      await User.findByIdAndUpdate(req.params.id, update);
      res.json({ message: "User status updated" });
    } catch (err) {
      console.error("Status update error:", err);
      res.status(500).json({ message: "DB error" });
    }
  }
);

/* =============================
   USERS DROPDOWN
============================= */
router.get(
  "/list/simple",
  verifyUser("admin"),
  async (req, res) => {
    try {
      const users = await User.find({ status: "active" }).select("_id name").sort("name");
      res.json(users.map(u => ({ id: u._id, name: u.name })));
    } catch (err) {
      console.error("User dropdown error:", err);
      res.status(500).json([]);
    }
  }
);

/* =========================
   DELETE USER
========================= */
router.delete(
  "/:id",
  verifyUser("admin"),
  auditLog({
    entity: "user",
    action: "delete",
    description: "User deleted",
    getEntityId: (req) => req.params.id,
  }),
  async (req, res) => {
    try {
      await User.findByIdAndDelete(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("Delete error:", err);
      res.status(500).json({ message: "DB error" });
    }
  }
);

module.exports = router;
