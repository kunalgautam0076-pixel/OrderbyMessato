const express = require("express");
const router = express.Router();

const { verifyUser } = require("../middleware/authMiddleware");
const User = require("../models/userMongoModel");
const Vendor = require("../models/vendorMongoModel");
const Order = require("../models/orderMongoModel");

/* =====================================================
   🔥 GLOBAL DEBUG (ADD ONLY – helps trace 401 issues)
===================================================== */


/* =============================
   📊 DASHBOARD STATS (ADMIN)
   🔐 Protected Route
============================= */
router.get("/stats", verifyUser("admin"), async (req, res) => {
  const stats = {};

  // 🔍 DEBUG (will run ONLY if token is valid)
  console.log("✅ Admin authenticated:", req.user);

  try {
    stats.users = await User.countDocuments();
    stats.vendors = await Vendor.countDocuments();
    stats.orders = await Order.countDocuments({ payment_status: { $in: ['Paid', 'paid'] } });

    const revenueResult = await Order.aggregate([
      { $match: { payment_status: { $in: ['Paid', 'paid'] } } },
      { $group: { _id: null, revenue: { $sum: "$total_amount" } } }
    ]);
    stats.revenue = revenueResult.length > 0 ? revenueResult[0].revenue : 0;

    return res.json(stats);
  } catch (err) {
    console.error("❌ Admin dashboard error:", err);
    return res.status(500).json({ message: "Dashboard error" });
  }
});

/* =============================
   📈 MONTHLY REVENUE (CHART)
   🔐 Admin only
============================= */
router.get("/monthly-revenue", verifyUser("admin"), async (req, res) => {
  try {
    const result = await Order.aggregate([
      { $match: { payment_status: { $in: ['Paid', 'paid'] } } },
      {
        $group: {
          _id: {
            year: { $year: "$created_at" },
            month: { $month: "$created_at" }
          },
          value: { $sum: "$total_amount" }
        }
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } }
    ]);

    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    
    const rows = result.map(r => ({
      year: r._id.year,
      month: r._id.month,
      label: monthNames[r._id.month - 1],
      value: r.value
    }));

    res.json(rows);
  } catch (err) {
    console.error("❌ Monthly revenue error:", err);
    return res.status(500).json({ message: "DB error" });
  }
});

module.exports = router;
