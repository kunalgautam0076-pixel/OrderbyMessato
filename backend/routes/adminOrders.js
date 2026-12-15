const express = require("express");
const router = express.Router();
const Order = require("../models/orderMongoModel");
const { verifyUser } = require("../middleware/authMiddleware");

/* ===============================
   📦 GET ORDERS (ADMIN DASHBOARD)
=============================== */
router.get("/", verifyUser("admin"), async (req, res) => {
  let { status, from, to, search, page = 1, limit = 10 } = req.query;
  page = parseInt(page) || 1;
  limit = parseInt(limit) || 10;
  const skip = (page - 1) * limit;

  let match = {};

  if (status) {
    match.status = { $regex: new RegExp(`^${status}$`, "i") };
  }
  if (from || to) {
    match.created_at = {};
    if (from) match.created_at.$gte = new Date(from);
    if (to) {
      const toEnd = new Date(to);
      toEnd.setHours(23, 59, 59, 999);
      match.created_at.$lte = toEnd;
    }
  }

  try {
    let ordersQuery = Order.find(match)
      .populate("user_id", "name")
      .populate("vendor_id", "shop_name")
      .sort({ _id: -1 });

    let data = await ordersQuery;
    
    if (search) {
      const regex = new RegExp(search, "i");
      data = data.filter(o => 
        regex.test(String(o._id)) || 
        (o.user_id && regex.test(o.user_id.name || "")) || 
        (o.vendor_id && regex.test(o.vendor_id.shop_name || ""))
      );
    }
    
    const total = data.length;
    const totalPages = Math.ceil(total / limit);
    
    data = data.slice(skip, skip + limit);

    const formattedData = data.map(o => ({
      id: o._id,
      total_amount: o.total_amount,
      payment_status: o.payment_status,
      status: o.status,
      cancel_reason: o.cancel_reason,
      created_at: o.created_at,
      user_name: o.user_id?.name,
      vendor_name: o.vendor_id?.shop_name
    }));

    res.json({
      data: formattedData,
      pagination: { total, page, limit, totalPages },
    });
  } catch (err) {
    console.error("❌ Orders fetch error:", err);
    res.status(500).json({ message: "Orders fetch failed" });
  }
});

/* ===============================
   ✅ VENDOR ACCEPT ORDER
=============================== */
router.put("/:id/accept", async (req, res) => {
  try {
    await Order.findOneAndUpdate(
      { _id: req.params.id, payment_status: 'Paid' },
      { status: 'Accepted' }
    );
    res.json({ message: "Order accepted by vendor" });
  } catch (err) {
    res.status(500).json({ message: "Accept failed" });
  }
});

/* ===============================
   🚚 DELIVER ORDER
=============================== */
router.put("/:id/deliver", async (req, res) => {
  try {
    await Order.findByIdAndUpdate(req.params.id, { status: 'Delivered' });
    res.json({ message: "Order delivered" });
  } catch (err) {
    res.status(500).json({ message: "Deliver failed" });
  }
});

/* ===============================
   ❌ CANCEL ORDER
=============================== */
router.put("/:id/cancel", async (req, res) => {
  const { reason } = req.body;
  if (!reason || reason.trim().length < 3) {
    return res.status(400).json({ message: "Cancel reason required" });
  }
  try {
    await Order.findByIdAndUpdate(req.params.id, { 
      status: 'Cancelled', 
      cancel_reason: reason.trim() 
    });
    res.json({ message: "Order cancelled" });
  } catch (err) {
    res.status(500).json({ message: "Cancel failed" });
  }
});

module.exports = router;
