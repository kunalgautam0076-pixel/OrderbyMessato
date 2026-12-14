const express = require("express");
const router = express.Router();

const { verifyUser } = require("../middleware/authMiddleware");
const Order = require("../models/orderMongoModel");

/* =========================
   REVENUE CHART
========================= */
router.get("/revenue", verifyUser("admin"), async (req, res) => {
  const { type } = req.query;

  try {
    let rows = [];

    // ✅ WEEKLY (Mon–Sun always)
    if (type === "weekly") {
      const result = await Order.aggregate([
        { 
          $match: { 
            payment_status: { $in: ['paid', 'Paid'] }
          }
        },
        {
          $group: {
            _id: { $dayOfWeek: "$created_at" },
            value: { $sum: "$total_amount" }
          }
        }
      ]);
      const days = [
        { ord: 1, label: 'Sunday' },
        { ord: 2, label: 'Monday' },
        { ord: 3, label: 'Tuesday' },
        { ord: 4, label: 'Wednesday' },
        { ord: 5, label: 'Thursday' },
        { ord: 6, label: 'Friday' },
        { ord: 7, label: 'Saturday' }
      ];
      rows = days.map(d => {
        const found = result.find(r => r._id === d.ord);
        return { ord: d.ord, label: d.label, value: found ? found.value : 0 };
      });
    }

    // ✅ MONTHLY (Jan–Dec always)
    else if (type === "monthly") {
      const result = await Order.aggregate([
        { 
          $match: { 
            payment_status: { $in: ['paid', 'Paid'] }
          }
        },
        {
          $group: {
            _id: { $month: "$created_at" },
            value: { $sum: "$total_amount" }
          }
        }
      ]);
      const months = [
        { ord: 1, label: 'Jan' }, { ord: 2, label: 'Feb' }, { ord: 3, label: 'Mar' },
        { ord: 4, label: 'Apr' }, { ord: 5, label: 'May' }, { ord: 6, label: 'Jun' },
        { ord: 7, label: 'Jul' }, { ord: 8, label: 'Aug' }, { ord: 9, label: 'Sep' },
        { ord: 10, label: 'Oct' }, { ord: 11, label: 'Nov' }, { ord: 12, label: 'Dec' }
      ];
      rows = months.map(m => {
        const found = result.find(r => r._id === m.ord);
        return { ord: m.ord, label: m.label, value: found ? found.value : 0 };
      });
    }

    // ✅ DAILY (last 7 days)
    else if (type === "daily") {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      
      const result = await Order.aggregate([
        { 
          $match: { 
            payment_status: { $in: ['paid', 'Paid'] },
            created_at: { $gte: sevenDaysAgo }
          }
        },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$created_at" }
            },
            value: { $sum: "$total_amount" }
          }
        },
        { $sort: { _id: 1 } }
      ]);
      rows = result.map(r => ({ label: r._id, value: r.value }));
    }

    res.json(rows);
  } catch (err) {
    console.error("Chart revenue error:", err);
    return res.status(500).json({ error: "DB error" });
  }
});

/* =========================
   ORDERS CHART (WEEKLY)
========================= */
router.get("/orders", verifyUser("admin"), async (req, res) => {
  try {
    const result = await Order.aggregate([
      {
        $group: {
          _id: { $dayOfWeek: "$created_at" },
          value: { $sum: 1 }
        }
      }
    ]);
    const days = [
      { ord: 1, label: 'Sunday' },
      { ord: 2, label: 'Monday' },
      { ord: 3, label: 'Tuesday' },
      { ord: 4, label: 'Wednesday' },
      { ord: 5, label: 'Thursday' },
      { ord: 6, label: 'Friday' },
      { ord: 7, label: 'Saturday' }
    ];
    const rows = days.map(d => {
      const found = result.find(r => r._id === d.ord);
      return { ord: d.ord, label: d.label, value: found ? found.value : 0 };
    });
    res.json(rows);
  } catch (err) {
    console.error("Chart orders error:", err);
    return res.status(500).json({ error: "DB error" });
  }
});

module.exports = router;
