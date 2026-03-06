const express = require("express");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const mysql = require("mysql2/promise");

const router = express.Router();
const { generateBillAuto } = require("../controllers/billController");

require("dotenv").config();

// ============================
// DATABASE CONNECTION
// ============================
const db = mysql.createPool({
  uri: process.env.MYSQL_SERVICE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// ============================
// RAZORPAY INSTANCE
// ============================
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// ============================
// CREATE RAZORPAY ORDER
// ============================
router.post("/create-order", async (req, res) => {
  try {
    let { amount, order_id } = req.body;

    /* ================= VALIDATION ================= */

    if (!order_id || !amount) {
      return res.status(400).json({
        message: "Order ID and amount are required",
      });
    }

    amount = Number(amount);

    if (isNaN(amount)) {
      return res.status(400).json({
        message: "Invalid amount",
      });
    }

    /* ================= CHECK ORDER ================= */

    const [rows] = await db.query(
      "SELECT payment_status FROM orders WHERE id = ?",
      [order_id]
    );

    if (!rows.length) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    if (rows[0].payment_status === "Paid") {
      return res.status(400).json({
        message: "Payment already completed for this order",
      });
    }

    /* ================= AMOUNT IN PAISE ================= */

    const amountInPaise = Math.round(amount * 100);

    if (amountInPaise < 100) {
      return res.status(400).json({
        message: "Amount must be at least ₹1",
      });
    }

    /* ================= ENV CHECK ================= */

    if (!process.env.RAZORPAY_KEY_ID) {
      console.error("❌ RAZORPAY_KEY_ID missing in ENV");
      return res.status(500).json({
        message: "Payment configuration error",
      });
    }

    /* ================= CREATE RAZORPAY ORDER ================= */

    const razorpayOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: `order_rcpt_${order_id}`,
    });

    /* ================= RESPONSE ================= */

    res.json({
      razorpayOrderId: razorpayOrder.id,
      key: process.env.RAZORPAY_KEY_ID,
      amount: amountInPaise, // ✅ send back for frontend consistency
    });

  } catch (err) {
    console.error("❌ Create Razorpay order error:", err);

    res.status(500).json({
      message: "Payment order creation failed",
      error: err.message, // helpful for debugging
    });
  }
});
// router.post("/verify", async (req, res) => {
//   try {
//     const {
//       razorpay_order_id,
//       razorpay_payment_id,
//       razorpay_signature,
//       order_id,
//     } = req.body;

//     /* ================= VALIDATION ================= */

//     if (
//       !razorpay_order_id ||
//       !razorpay_payment_id ||
//       !razorpay_signature ||
//       !order_id
//     ) {
//       return res.status(400).json({
//         message: "Invalid payment data",
//       });
//     }

//     if (!process.env.RAZORPAY_KEY_SECRET) {
//       console.error("❌ RAZORPAY_KEY_SECRET missing");
//       return res.status(500).json({
//         message: "Payment configuration error",
//       });
//     }

//     /* ================= CHECK ORDER ================= */

//     const [orders] = await db.query(
//       "SELECT payment_status FROM orders WHERE id = ?",
//       [order_id]
//     );

//     if (!orders.length) {
//       return res.status(404).json({
//         message: "Order not found",
//       });
//     }

//     if (orders[0].payment_status === "Paid") {
//       return res.json({
//         message: "Payment already verified",
//       });
//     }

//     /* ================= SIGNATURE VERIFY ================= */

//     const body = `${razorpay_order_id}|${razorpay_payment_id}`;

//     const expectedSignature = crypto
//       .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
//       .update(body)
//       .digest("hex");

//     if (expectedSignature !== razorpay_signature) {
//       return res.status(400).json({
//         message: "Payment verification failed",
//       });
//     }

//     /* ================= UPDATE ORDER ================= */

//     const [result] = await db.query(
//       `
//       UPDATE orders
//       SET 
//         payment_status = 'Paid',
//         status = 'Preparing',
//         razorpay_payment_id = ?
//       WHERE id = ?
//       `,
//       [razorpay_payment_id, order_id]
//     );

//     if (result.affectedRows === 0) {
//       return res.status(500).json({
//         message: "Order update failed",
//       });
//     }

//     /* ================= SUCCESS ================= */

//     res.json({
//       message: "Payment verified and order updated successfully",
//     });

//   } catch (err) {
//     console.error("❌ Payment verification error:", err);

//     res.status(500).json({
//       message: "Payment verification error",
//       error: err.message,
//     });
//   }
// });

// ============================
// VERIFY PAYMENT
// ============================
router.post("/verify", async (req, res) => {
  const connection = await db.getConnection();

  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      order_id,
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !order_id) {
      return res.status(400).json({ message: "Invalid payment data" });
    }

    if (!process.env.RAZORPAY_KEY_SECRET) {
      return res.status(500).json({ message: "Payment configuration error" });
    }

    console.log("🔍 VERIFY HIT FOR ORDER:", order_id);

    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT payment_status, status FROM orders WHERE id = ? FOR UPDATE`,
      [order_id]
    );

    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ message: "Order not found" });
    }

    const order = orders[0];

    /* ================= SIGNATURE VERIFY ================= */

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      await connection.rollback();
      return res.status(400).json({ message: "Payment verification failed" });
    }

    /* ================= UPDATE PAYMENT ================= */

    if (order.payment_status !== "Paid") {
      await connection.query(
        `UPDATE orders
         SET payment_status = 'Paid',
             status = 'Preparing',
             razorpay_payment_id = ?
         WHERE id = ?`,
        [razorpay_payment_id, order_id]
      );
    } else if (order.status !== "Preparing") {
      await connection.query(
        `UPDATE orders SET status = 'Preparing' WHERE id = ?`,
        [order_id]
      );
    }

    /* ================= GET ORDER DATA ================= */

    const [orderRows] = await connection.query(
      `
      SELECT 
        o.user_id,
        o.total_amount,
        o.payment_method,
        o.address,
        u.name AS customer_name,
        v.shop_name AS vendor_name
      FROM orders o
      JOIN users u ON o.user_id = u.id
      JOIN vendors v ON o.vendor_id = v.vendor_id
      WHERE o.id = ?
      `,
      [order_id]
    );

    const orderData = orderRows[0];

    /* ================= GET ORDER ITEMS (⭐ ADDED) ================= */

    const [items] = await connection.query(
      `
      SELECT 
        m.name,
        oi.quantity,
        oi.price
      FROM order_items oi
      JOIN menu m ON oi.menu_id = m.id
      WHERE oi.order_id = ?
      `,
      [order_id]
    );

    /* ================= CHECK EXISTING BILL ================= */

   const [existingBill] = await connection.query(
  `SELECT bill_url FROM bills WHERE order_id = ?`,
  [order_id]
);

    let invoiceUrl = null;

    /* ================= GENERATE BILL ================= */
/* ================= GENERATE BILL ================= */

if (!existingBill.length) {
  try {
    // ✅ Use premium generator instead of generateInvoice
    await generateBillAuto(order_id);

    // ✅ Set correct premium PDF URL
    invoiceUrl = `https://messatoweb-beryl.vercel.app/bills/bill_${order_id}.pdf`;

  } catch (billErr) {
    console.error("⚠️ BILL GENERATION FAILED:", billErr.message);
  }
} else {
  // ✅ If bill already exists, return existing one
  invoiceUrl = `https://messatoweb-beryl.vercel.app/bills/bill_${order_id}.pdf`;
}

    await connection.commit();

    res.json({
      message: "✅ Payment verified & order moved to Preparing",
      invoiceUrl,
    });

  } catch (err) {
    await connection.rollback();
    console.error("❌ VERIFY ERROR:", err.message);

    res.status(500).json({
      message: "Payment verification error",
      error: err.message,
    });
  } finally {
    connection.release();
  }
});

router.post("/payment-failed", async (req, res) => {
  const { order_id } = req.body;

  await db.query(
    `UPDATE orders 
     SET payment_status = 'Failed' 
     WHERE id = ? AND payment_status = 'Pending'`,
    [order_id]
  );

  res.json({ message: "Payment marked as failed" });
});
router.post("/refund", async (req, res) => {
  const { payment_id, order_id, amount } = req.body;

  const refund = await razorpay.payments.refund(payment_id, {
    amount: amount * 100,
  });

  await db.query(
    `UPDATE orders 
     SET payment_status = 'Refunded',
         refund_id = ?
     WHERE id = ?`,
    [refund.id, order_id]
  );

  res.json({ success: true });
});

module.exports = router;