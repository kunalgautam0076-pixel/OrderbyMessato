const express = require("express");
const router = express.Router();

const { generateBill } = require("../controllers/billController");
const Bill = require("../models/billMongoModel");
const User = require("../models/userMongoModel");
const Order = require("../models/orderMongoModel");

/* =========================
   📄 GET ALL BILLS (ADMIN)
========================= */
router.get("/", async (req, res) => {
  try {
    const bills = await Bill.find().sort({ createdAt: -1 });
    const results = [];
    for (const b of bills) {
      const u = await User.findById(b.user_id);
      results.push({
        id: b._id,
        order_id: b.order_id,
        total_amount: b.total_amount,
        bill_url: b.bill_url,
        phone: u ? u.user_number : b.phone || null
      });
    }

    res.json(results);
  } catch (err) {
    console.error("Fetch Bills Error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   🧾 GENERATE BILL
========================= */
router.post("/generate/:orderId", generateBill);

router.get("/summary", async (req, res) => {
  try {
    // Revenue from PAID orders (same as dashboard)
    const paidOrders = await Order.find({ payment_status: { $in: ['Paid', 'paid', 'Completed', 'Success'] } });
    const totalRevenue = paidOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);

    // Bills count from bills table
    const totalBills = await Bill.countDocuments();

    res.json({
      totalRevenue,
      totalBills
    });

  } catch (err) {
    console.error("Summary error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
