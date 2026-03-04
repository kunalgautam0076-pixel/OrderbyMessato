const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { generateBill } = require("../controllers/billController");


/* =========================
   📄 GET ALL BILLS (ADMIN)
========================= */
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        b.id,
        b.order_id,
        b.total_amount,
        b.bill_url,
        u.user_number AS phone
      FROM bills b
      JOIN users u ON b.user_id = u.id
      ORDER BY b.created_at DESC
    `);

    res.json(rows);
  } catch (err) {
    console.error("Fetch Bills Error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   🧾 GENERATE BILL
========================= */
router.post("/generate/:orderId", generateBill);

// /* =========================
//    📤 SEND WHATSAPP BILL
// ========================= */
// router.post("/:billId/send", async (req, res) => {
//   try {
//     const { billId } = req.params;

//     const [[bill]] = await db.query(`
//   SELECT b.*, u.user_number
//   FROM bills b
//   JOIN users u ON b.user_id = u.id
//   WHERE b.id = ?
// `, [billId]);


//     if (!bill) {
//       return res.status(404).json({ message: "Bill not found" });
//     }

//     await sendWhatsApp(
//       bill.user_number,
//       `Download Bill:/https://messatoweb-beryl.vercel.app${bill.bill_url}`
//     );

//     res.json({ success: true, message: "Bill sent on WhatsApp" });

//   } catch (err) {
//     console.error("🔥 FULL ERROR:", err);
//     res.status(500).json({ message: err.message });
//   }
// });


router.get("/summary", async (req, res) => {
  try {

    // Revenue from PAID orders (same as dashboard)
    const [[revenue]] = await db.query(`
      SELECT COALESCE(SUM(total_amount),0) as totalRevenue
      FROM orders
      WHERE payment_status IN ('Paid','paid','Completed','Success')
    `);

    // Bills count from bills table
    const [[count]] = await db.query(`
      SELECT COUNT(*) as totalBills
      FROM bills
    `);

    res.json({
      totalRevenue: revenue.totalRevenue,
      totalBills: count.totalBills
    });

  } catch (err) {
    console.error("Summary error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
