const express = require("express");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/orderMongoModel");
const Bill = require("../models/billMongoModel");

const router = express.Router();
const { generateBillAuto } = require("../controllers/billController");

require("dotenv").config();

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

    const order = await Order.findById(order_id).select("payment_status");

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    if (order.payment_status === "Paid") {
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

// ============================
// VERIFY PAYMENT
// ============================
router.post("/verify", async (req, res) => {
  const session = await mongoose.startSession();
  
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

    session.startTransaction();

    const order = await Order.findById(order_id).session(session);

    if (!order) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: "Order not found" });
    }

    /* ================= SIGNATURE VERIFY ================= */

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: "Payment verification failed" });
    }

    /* ================= UPDATE PAYMENT ================= */

    if (order.payment_status !== "Paid") {
      order.payment_status = "Paid";
      order.status = "Preparing";
      order.razorpay_payment_id = razorpay_payment_id;
      await order.save({ session });
    } else if (order.status !== "Preparing") {
      order.status = "Preparing";
      await order.save({ session });
    }

    /* ================= CHECK EXISTING BILL ================= */

    const existingBill = await Bill.findOne({ order_id }).session(session);

    let invoiceUrl = null;

    /* ================= GENERATE BILL ================= */

    if (!existingBill) {
      try {
        await generateBillAuto(order_id);
        invoiceUrl = `https://messatoweb-beryl.vercel.app/bills/bill_${order_id}.pdf`;
      } catch (billErr) {
        console.error("⚠️ BILL GENERATION FAILED:", billErr.message);
      }
    } else {
      invoiceUrl = `https://messatoweb-beryl.vercel.app/bills/bill_${order_id}.pdf`;
    }

    await session.commitTransaction();
    session.endSession();

    res.json({
      message: "✅ Payment verified & order moved to Preparing",
      invoiceUrl,
    });

  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    console.error("❌ VERIFY ERROR:", err.message);

    res.status(500).json({
      message: "Payment verification error",
      error: err.message,
    });
  }
});

router.post("/payment-failed", async (req, res) => {
  const { order_id } = req.body;

  await Order.findOneAndUpdate(
    { _id: order_id, payment_status: 'Pending' },
    { payment_status: 'Failed' }
  );

  res.json({ message: "Payment marked as failed" });
});

router.post("/refund", async (req, res) => {
  const { payment_id, order_id, amount } = req.body;

  const refund = await razorpay.payments.refund(payment_id, {
    amount: amount * 100,
  });

  await Order.findByIdAndUpdate(order_id, {
    payment_status: 'Refunded',
    refund_id: refund.id
  });

  res.json({ success: true });
});

module.exports = router;