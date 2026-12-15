const express = require("express");
const router  = express.Router();
const axios   = require("axios");

const vendorController   = require("../controllers/vendorController");
const upload             = require("../middleware/upload");
const verifyToken        = require("../middleware/verifytoken");
const checkVendorApproved = require("../middleware/checkVendorApproved");
const Vendor             = require("../models/vendorMongoModel");
const VendorProfile      = require("../models/vendorProfileMongoModel");
const VendorNotification = require("../models/vendorNotificationMongoModel");

/* ======================================================
   AUTH
====================================================== */
router.post("/signup", vendorController.vendorSignup);
router.post("/login",  vendorController.vendorLogin);

router.get("/notifications", verifyToken, async (req, res) => {
  try {
    if (req.auth.role !== "vendor") {
      return res.status(403).json({ message: "Vendor access required" });
    }

    const notifications = await VendorNotification.find({
      vendor_id: req.auth.id,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json(
      notifications.map((notification) => ({
        id: notification._id,
        title: notification.title,
        message: notification.message,
        is_read: notification.read,
        created_at: notification.createdAt,
      }))
    );
  } catch (err) {
    console.error("VENDOR NOTIFICATIONS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch notifications" });
  }
});

/* ======================================================
   VENDOR STATUS CHECK
====================================================== */
router.get("/status", verifyToken, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.auth.id).select('status reject_reason');

    // Role Safety Check
    if (req.auth.role !== "vendor") {
      return res.status(403).json({ 
        message: "Access Denied: You are logged in as an Admin. Please login as a Vendor.",
        role: req.auth.role 
      });
    }

    if (!vendor) {
      console.warn(`⚠️ Status check: Vendor ID ${req.auth.id} not found in Mongo.`);
      return res.status(404).json({ message: "Vendor not found. Are you using the correct account?" });
    }

    const vendorData = {
      status: vendor.status || "incomplete",
      reject_reason: vendor.reject_reason,
      vendor_id: req.auth.id
    };

    res.json(vendorData);
  } catch (err) {
    console.error("STATUS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch status" });
  }
});

/* ======================================================
   DASHBOARD
====================================================== */
router.get("/dashboard", verifyToken, checkVendorApproved, vendorController.vendorDashboard);

/* ======================================================
   MENU
====================================================== */
router.post("/menu", verifyToken, checkVendorApproved, upload.array("images", 4), vendorController.addMenu);
router.get(  "/menu",     verifyToken, checkVendorApproved, vendorController.getVendorMenu);
router.put(  "/menu/:id", verifyToken, checkVendorApproved, upload.array("images", 5), vendorController.updateMenu);
router.delete("/menu/:id", verifyToken, checkVendorApproved, vendorController.deleteMenu);
router.patch("/menu/:id/reschedule",verifyToken,checkVendorApproved,vendorController.rescheduleMenu);

/* ======================================================
   ORDERS
   ⚠️  /orders  MUST come BEFORE  /orders/:id
====================================================== */
router.get("/orders",    verifyToken, checkVendorApproved, vendorController.getVendorOrders);
router.get("/orders/:id", verifyToken, checkVendorApproved, vendorController.getVendorOrderDetails);
router.put(   "/orders/:id", verifyToken, checkVendorApproved, vendorController.updateOrderStatus);
router.delete("/orders/:id", verifyToken, checkVendorApproved, vendorController.deleteOrder);

/* ======================================================
   PAYMENTS
====================================================== */
router.get("/payments", verifyToken, checkVendorApproved, vendorController.getVendorPayments);

/* ======================================================
   REPORTS
====================================================== */
router.get("/reports", verifyToken, checkVendorApproved, vendorController.getVendorReports);

/* ======================================================
   EARNINGS DASHBOARD
====================================================== */
router.get("/earnings-dashboard", verifyToken, vendorController.getVendorEarningsDashboard);

/* ======================================================
   PROFILE — SAVE
====================================================== */
router.post(
  "/profile",
  verifyToken,
  (req, res, next) => {
    upload.fields([
      { name: "profileImage", maxCount: 1 },
      { name: "fssaiCert", maxCount: 1 },
      { name: "gstCert", maxCount: 1 },
      { name: "shopAct", maxCount: 1 },
      { name: "aadhaarDoc", maxCount: 1 },
      { name: "panDoc", maxCount: 1 },
      { name: "ownerId", maxCount: 1 }
    ])(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message });
      }
      next();
    });
  },
  vendorController.saveVendorProfile
);

/* ======================================================
   PROFILE — GET
====================================================== */
router.get("/profile", verifyToken, async (req, res) => {
  try {
    if (req.auth.role !== "vendor") {
      return res.status(403).json({ message: "Vendor access required" });
    }

    const vendor = await Vendor.findById(req.auth.id).select("vendor_id");
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const profile = await VendorProfile.findOne({ vendor_id: vendor.vendor_id });

    if (!profile) {
      return res.json(null);
    }
    
    const backendUrl = process.env.VITE_API_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const prefix = (url) => (url && !url.startsWith("http") ? `${backendUrl}${url.startsWith("/") ? "" : "/"}${url}` : url);

    const p = profile.toObject ? profile.toObject() : profile;

    const formattedProfile = {
      ...p,
      profile_image: prefix(p.profile_image),
      fssai_certificate: prefix(p.fssai_certificate),
      gst_certificate: prefix(p.gst_certificate),
      shop_act_license: prefix(p.shop_act_license),
      aadhaar_doc: prefix(p.aadhaar_doc),
      pan_doc: prefix(p.pan_doc),
    };

    res.json(formattedProfile);
  } catch (err) {
    console.error("PROFILE FETCH ERROR:", err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
});

/* ======================================================
   REVERSE GEOCODE
====================================================== */
router.get("/reverse-geocode", async (req, res) => {
  try {
    const { lat, lng } = req.query;
    const response = await axios.get("https://nominatim.openstreetmap.org/reverse", {
      params: { format: "json", lat, lon: lng, "accept-language": "en" },
      headers: { "User-Agent": "messato-app" },
    });
    res.json(response.data);
  } catch (error) {
    console.error("Reverse geocode error:", error.message);
    res.status(500).json({ message: "Failed to fetch location" });
  }
});

/* ======================================================
   TOGGLE ACTIVE STATUS & QUICK SETTINGS
====================================================== */
router.put("/toggle-active", verifyToken, vendorController.toggleVendorActive);
router.put("/toggle-meal", verifyToken, vendorController.toggleVendorMeal);
router.put("/update-profile", verifyToken, vendorController.updateVendorQuickProfile);

module.exports = router;