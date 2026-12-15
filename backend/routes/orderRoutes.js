const express = require("express");
const router = express.Router();

const mongoose = require("mongoose");
const { URL } = require("url");
require("dotenv").config();
const controller = require("../controllers/orderController");
const { updateOrderStatus } = require("../controllers/vendorController");

const verifyToken = require("../middleware/verifytoken");

/* =========================
   DB SETUP
========================= */
const Order = require("../models/orderMongoModel");
const Bill = require("../models/billMongoModel");
const User = require("../models/userMongoModel");
const Menu = require("../models/menuMongoModel");
const Vendor = require("../models/vendorMongoModel");
const AppConfig = require("../models/appConfigMongoModel"); // Assuming there's a model for app_config

console.log("✅ orderRoutes loaded (JWT based)");

/* =========================
   TIME VALIDATION FUNCTION
========================= */
const isMealAllowed = (mealType) => {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 11 && mealType === "Breakfast") return false;
  if (hour >= 11 && hour < 17 && mealType === "Lunch") return false;
  if (hour >= 17 && mealType === "Dinner") return false;

  return true;
};

router.get("/my-orders", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;

    const orders = await Order.find({ user_id: userId })
      .populate("vendor_id", "shop_name")
      .sort({ _id: -1 })
      .lean();

    const backendUrl = process.env.VITE_API_BASE_URL || `${req.protocol}://${req.get("host")}`;

    for (const order of orders) {
      order.id = order._id.toString();
      if (order.vendor_id && typeof order.vendor_id === "object") {
        order.vendor_name = order.vendor_id.shop_name;
        order.vendor_id = order.vendor_id._id;
      }

      const populatedItems = [];
      if (order.items && Array.isArray(order.items)) {
        for (const item of order.items) {
          const menuData = item.menu_id && mongoose.Types.ObjectId.isValid(item.menu_id)
            ? await Menu.findById(item.menu_id).lean()
            : null;
          if (menuData) {
            let images = [];
            if (menuData.image) {
              try {
                const parsed = JSON.parse(menuData.image);
                images = Array.isArray(parsed) ? parsed : [menuData.image];
              } catch {
                images = menuData.image.includes(",") ? menuData.image.split(",") : [menuData.image];
              }
            }

            images = images.map(img => {
              if (!img) return img;
              if (img.startsWith("http")) return img;
              const cleanPath = img.replace(/^.*(uploads|bills)/, "$1").replace(/\\/g, "/");
              return `${backendUrl}/${cleanPath.replace(/^\/+/, "")}`;
            });

            populatedItems.push({
              ...item,
              name: menuData.name,
              image: images[0] || null,
              images
            });
          } else {
            let imgUrl = item.image || null;
            if (imgUrl && !imgUrl.startsWith("http")) {
              const cleanPath = imgUrl.replace(/^.*(uploads|bills)/, "$1").replace(/\\/g, "/");
              imgUrl = `${backendUrl}/${cleanPath.replace(/^\/+/, "")}`;
            }
            populatedItems.push({
              ...item,
              name: item.name || "Menu item",
              image: imgUrl,
            });
          }
        }
      }
      order.items = populatedItems;
      
      if (order.created_at) {
        const utc = new Date(order.created_at);
        order.created_at_ist = utc.toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
      }
    }
    res.json(orders);
  } catch (err) {
    console.error("❌ Get orders error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   PLACE ORDER
========================= */
router.post("/place", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized user" });
    }

    let {
      cart,
      total_amount,
      meal_time,
      address,
      order_date,
      payment_method,
      order_type,
      totalAmount,
      latitude,
      longitude
    } = req.body;

    latitude = latitude ?? null;
    longitude = longitude ?? null;

    /* ================= FALLBACKS ================= */
    total_amount = Number(total_amount ?? totalAmount ?? 0);
    payment_method = payment_method ?? "COD";
    order_type = order_type ?? "One-Time";

    if (payment_method === "ONLINE") {
      payment_method = "Razorpay";
    }

    const allowedOrderTypes = ["One-Time", "Subscription"];
    if (!allowedOrderTypes.includes(order_type)) {
      order_type = "One-Time";
    }

    /* ================= VALIDATION ================= */
    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ message: "Cart is empty" });
    }

    let vendor_id = cart[0].vendor_id;
    if (!vendor_id || !mongoose.Types.ObjectId.isValid(vendor_id)) {
      if (cart[0].id && mongoose.Types.ObjectId.isValid(cart[0].id)) {
        const firstMenu = await Menu.findById(cart[0].id).select("vendor_id").lean();
        if (firstMenu?.vendor_id) vendor_id = firstMenu.vendor_id;
      }
    }
    if (!vendor_id) {
      return res.status(400).json({ message: "Vendor not found" });
    }

    /* ================= ADDRESS ================= */
    if (!address) {
      const user = await User.findById(userId).lean();

      if (latitude == null || longitude == null) {
        return res.status(400).json({ message: "User location coordinates missing" });
      }

      if (!user?.location) {
        return res.status(400).json({ message: "User address not found" });
      }

      address = user.location;
    }

    /* ================= MEAL TIME ================= */
    if (!meal_time) {
      return res.status(400).json({ message: "Meal time missing" });
    }

    /* ================= TIME CHECK ================= */
    if (!isMealAllowed(meal_time)) {
      return res.status(400).json({ message: "This meal is out of stock for current time" });
    }

    /* ================= ORDER DATE ================= */
    if (!order_date) {
      order_date = new Date().toISOString().slice(0, 10);
    }

    /* ================= BILL CALCULATION ================= */
    let configRows = [];
    try {
      configRows = await AppConfig.find({}).lean();
    } catch (e) {
      console.warn("AppConfig model missing or error in /place, using defaults");
    }

    const config = {
      delivery_charge: 10,
      handling_charge: 5,
      gst_percent: 5
    };

    if (Array.isArray(configRows)) {
      configRows.forEach(c => {
        config[c.key] = Number(c.value) || 0;
      });
    }

    let itemTotal = 0;
    cart.forEach(item => {
      itemTotal += Number(item.price || 0) * Number(item.quantity || 0);
    });

    const deliveryCharge = Number(config.delivery_charge || 0);
    const handlingCharge = Number(config.handling_charge || 0);
    const gstPercent = Number(config.gst_percent || 0);
    const gst = (itemTotal * gstPercent) / 100;

    total_amount = itemTotal + deliveryCharge + handlingCharge + gst;

    /* ================= STATUS LOGIC ================= */
    let payment_status = "Pending";
    let order_status = "Pending";

    /* ================= INSERT ORDER ================= */
    const orderItems = await Promise.all(cart.map(async item => {
      let menu = null;
      if (item.id && mongoose.Types.ObjectId.isValid(item.id)) {
        menu = await Menu.findById(item.id).lean();
      }

      return {
        menu_id: item.id,
        name: menu?.name || item.name || "Menu Item",
        quantity: Number(item.quantity || 1),
        price: Number(item.price || menu?.price || 0),
        image: menu?.image || item.image || null
      };
    }));

    const newOrder = new Order({
      user_id: userId,
      vendor_id: vendor_id,
      total_amount: total_amount,
      item_total: itemTotal,
      delivery_charge: deliveryCharge,
      handling_charge: handlingCharge,
      gst_amount: gst,
      meal_time: meal_time,
      address: address,
      latitude: latitude,
      longitude: longitude,
      order_date: order_date,
      payment_status: payment_status,
      payment_method: payment_method,
      order_type: order_type,
      status: order_status,
      items: orderItems, // assuming items can be embedded
      created_at: new Date()
    });

    await newOrder.save();

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order_id: newOrder._id
    });

  } catch (err) {
    console.error("Place order error:", err);
    res.status(500).json({
      message: "Unable to place order",
      error: err.message
    });
  }
});

/* =========================
   PAYMENT SUCCESS
========================= */
router.post("/payment-success", verifyToken, async (req, res) => {
  try {
    const { order_id, razorpay_payment_id } = req.body;

    await Order.findByIdAndUpdate(order_id, {
      payment_status: 'Paid',
      status: 'Preparing',
      razorpay_payment_id: razorpay_payment_id
    });

    res.json({ message: "Payment updated successfully" });
  } catch (err) {
    console.error("Payment update failed:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   CANCEL ORDER
========================= */
router.put("/cancel/:id", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;
    const orderId = req.params.id;
    const { cancel_reason } = req.body;

    const order = await Order.findOne({ _id: orderId, user_id: userId }).lean();

    if (!order) {
      return res.status(403).json({ message: "Not allowed" });
    }

    if (["Delivered", "Cancelled"].includes(order.status)) {
      return res.status(400).json({ message: "Order cannot be cancelled now" });
    }

    await Order.updateOne(
      { _id: orderId, user_id: userId },
      { $set: { status: 'Cancelled', cancel_reason: cancel_reason || "User Cancelled" } }
    );

    res.json({ message: "Order cancelled successfully" });
  } catch (err) {
    console.error("Cancel order error:", err);
    res.status(500).json({ message: "Order cancel failed" });
  }
});

/* =========================
   OTP DELIVERY ROUTES
========================= */
router.get("/pending-otp", verifyToken, async (req, res) => {
  try {
    const query = req.auth.role === "vendor"
      ? { vendor_id: req.auth.id, status: { $in: ["Out for Delivery", "Arriving", "Delivered"] } }
      : { status: { $in: ["Out for Delivery", "Arriving"] } };
    const orders = await Order.find(query)
      .populate("user_id", "name user_number")
      .sort({ created_at: -1 })
      .lean();
    res.json(
      orders.map((o) => ({
        id: o._id,
        user_name: o.user_id?.name || "Customer",
        user_phone: o.user_id?.user_number || "-",
        delivery_status: o.status,
      }))
    );
  } catch (err) {
    console.error("PENDING OTP ERROR:", err);
    res.status(500).json({ message: "Failed to fetch OTP orders" });
  }
});

router.post("/verify-otp", verifyToken, async (req, res) => {
  try {
    const { orderId, otp } = req.body;
    if (!orderId || !otp) {
      return res.status(400).json({ message: "Order ID and OTP required" });
    }
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: "Order not found" });

    if (order.delivery_otp && String(order.delivery_otp) !== String(otp).trim()) {
      return res.status(400).json({ message: "Invalid OTP" });
    }

    order.status = "Delivered";
    order.delivered_at = new Date();
    if (order.payment_method === "COD") order.payment_status = "Paid";
    await order.save();

    res.json({ success: true, message: "OTP verified & order delivered" });
  } catch (err) {
    console.error("VERIFY OTP ERROR:", err);
    res.status(500).json({ message: "Failed to verify OTP" });
  }
});

/* =========================
   GET ORDER DETAILS BY ID
========================= */
router.get("/:id", verifyToken, async (req, res) => {
  try {
    const orderId = req.params.id;
    const userId = req.auth.id;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }

    console.log("========== ORDER DEBUG ==========");
    console.log("Requested Order ID:", orderId);
    console.log("Token User ID:", userId);
    console.log("=================================");

    const order = await Order.findOne({ _id: orderId, user_id: userId }).lean();

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    order.id = order._id.toString();

    let vendor = null;
    if (mongoose.Types.ObjectId.isValid(order.vendor_id)) {
      vendor = await Vendor.findById(order.vendor_id).lean();
    }
    if (!vendor && Number.isInteger(Number(order.vendor_id))) {
      vendor = await Vendor.findOne({ vendor_id: Number(order.vendor_id) }).lean();
    }
    if (vendor) {
      order.vendor_name = vendor.shop_name;
      order.vendor_latitude = vendor.latitude;
      order.vendor_longitude = vendor.longitude;
    }

    const bill = await Bill.findOne({ order_id: orderId }).lean();
    if (bill) {
      const backendUrl = process.env.VITE_API_BASE_URL || `${req.protocol}://${req.get("host")}`;
      order.bill_url = bill.bill_url?.startsWith("http")
        ? bill.bill_url
        : `${backendUrl}${bill.bill_url?.startsWith("/") ? "" : "/"}${bill.bill_url}`;
    }

    const formatTime = (date) => {
      if (!date) return null;
      return new Date(date).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    };

    order.placed_at = formatTime(order.created_at);
    order.arrived_at = formatTime(order.delivery_time);

    const populatedItems = [];
    if (order.items && Array.isArray(order.items)) {
      const backendUrl = process.env.VITE_API_BASE_URL || `${req.protocol}://${req.get("host")}`;
      for (const item of order.items) {
        const menuData = item.menu_id && mongoose.Types.ObjectId.isValid(item.menu_id)
          ? await Menu.findById(item.menu_id).lean()
          : null;
        if (menuData) {
          let images = [];
          if (menuData.image) {
            try {
              const parsed = JSON.parse(menuData.image);
              images = Array.isArray(parsed) ? parsed : [menuData.image];
            } catch {
              images = menuData.image.includes(",") ? menuData.image.split(",") : [menuData.image];
            }
          }
          images = images.map(img => {
            if (!img) return img;
            if (img.startsWith("http")) return img;
            const cleanPath = img.replace(/^.*(uploads|bills)/, "$1").replace(/\\/g, "/");
            return `${backendUrl}/${cleanPath.replace(/^\/+/, "")}`;
          });

          populatedItems.push({
            ...item,
            name: menuData.name,
            image: images[0] || null,
            images
          });
        } else {
          let imgUrl = item.image || null;
          if (imgUrl && !imgUrl.startsWith("http")) {
            const cleanPath = imgUrl.replace(/^.*(uploads|bills)/, "$1").replace(/\\/g, "/");
            imgUrl = `${backendUrl}/${cleanPath.replace(/^\/+/, "")}`;
          }
          populatedItems.push({
            ...item,
            name: item.name || "Menu item",
            image: imgUrl,
          });
        }
      }
    }
    order.items = populatedItems;

    res.json(order);

  } catch (err) {
    console.error("Order fetch error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/bill-preview", verifyToken, async (req, res) => {
  try {
    console.log("User:", req.user);

    const { cart } = req.body;

    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ message: "Cart empty" });
    }

    const ids = cart.map(i => i.id).filter(Boolean);
    if (ids.length === 0) return res.status(400).json({ message: "Invalid cart items" });

    const items = await Menu.find({ _id: { $in: ids } }).select('id price name').lean();

    let configRows = [];
    try {
      configRows = await AppConfig.find({}).lean();
    } catch (e) {
      console.warn("AppConfig model missing, using defaults");
    }

    const config = {
      delivery_charge: 0,
      handling_charge: 0,
      gst_percent: 5
    };

    if (Array.isArray(configRows)) {
      configRows.forEach(c => {
        config[c.key] = Number(c.value) || 0;
      });
    }

    let itemTotal = 0;

    const detailedItems = items.map(dbItem => {
      const cartItem = cart.find(c => String(c.id) === String(dbItem._id));
      const quantity = Number(cartItem?.quantity || 1);
      const total = dbItem.price * quantity;

      itemTotal += total;

      return {
        id: dbItem._id,
        name: dbItem.name,
        price: dbItem.price,
        quantity,
        total
      };
    });

    const gst = (itemTotal * config.gst_percent) / 100;
    const grandTotal = itemTotal + config.delivery_charge + config.handling_charge + gst;

    res.json({
      items: detailedItems,
      itemTotal,
      deliveryCharge: config.delivery_charge,
      handlingCharge: config.handling_charge,
      gst,
      grandTotal
    });

  } catch (err) {
    console.error("Bill preview error:", err);
    res.status(500).json({ message: "Bill preview failed" });
  }
});

router.post("/verify", verifyToken, async (req, res) => {
  try {
    const crypto = require("crypto");
    const { razorpay_payment_id, razorpay_order_id, razorpay_signature, order_id } = req.body;
    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature || !order_id) {
      return res.status(400).json({ success: false, message: "Invalid payment data" });
    }
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ success: false, message: "Signature verification failed" });
    }

    await Order.findByIdAndUpdate(order_id, {
      payment_status: "Paid",
      status: "Preparing",
      razorpay_payment_id,
    });

    res.json({ success: true });
  } catch (err) {
    console.error("Order verify error:", err);
    res.status(500).json({ success: false, message: "Verification failed" });
  }
});

/* ================= ORDER STATUS ================= */
router.put("/status/:id", verifyToken, controller.updateOrderStatus);

/* ================= WALLET ================= */
router.get("/wallet/panel", verifyToken, controller.getVendorEarningPanel);
router.post("/wallet/withdraw", verifyToken, controller.requestWithdrawal);
router.post('/wallet/deposit-cod',verifyToken, controller.depositCod);
router.get('/vendor/payment-methods',verifyToken, controller.getPaymentMethods);

module.exports = router;