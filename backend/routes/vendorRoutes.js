// const express = require("express");
// const router = express.Router();

// const db = require("../config/db");
// const vendorController = require("../controllers/vendorController");
// const upload = require("../middleware/upload");
// const verifyToken = require("../middleware/verifytoken");
// const checkVendorApproved = require("../middleware/checkVendorApproved");

// /* =======================
//    AUTH ROUTES
// ======================= */
// router.post("/signup", vendorController.vendorSignup);
// router.post("/login", vendorController.vendorLogin);


// /* =======================
//    STATUS CHECK (IMPORTANT)
// ======================= */
// router.get("/status", verifyToken, async (req, res) => {
//   try {
//     const [rows] = await db.query(
//       "SELECT status, reject_reason FROM vendors WHERE vendor_id = ?",
//       [req.auth.id]
//     );

//     if (!rows.length) {
//       return res.status(404).json({ message: "Vendor not found" });
//     }

//     res.json(rows[0]);
//   } catch (err) {
//     console.error("STATUS ERROR:", err);
//     res.status(500).json({ message: "Failed to fetch status" });
//   }
// });


// /* =======================
//    DASHBOARD (PROTECTED)
// ======================= */
// router.get(
//   "/dashboard",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.vendorDashboard
// );


// /* =======================
//    MENU ROUTES (APPROVED ONLY)
// ======================= */
// router.post(
//   "/menu",
//   verifyToken,
//   checkVendorApproved,
//   upload.array("images", 4),
//   vendorController.addMenu
// );

// router.get(
//   "/menu",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.getVendorMenu
// );

// router.put(
//   "/menu/:id",
//   verifyToken,
//   checkVendorApproved,
//   upload.array("images", 5),
//   vendorController.updateMenu
// );

// router.delete(
//   "/menu/:id",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.deleteMenu
// );


// /* =======================
//    ORDER ROUTES (APPROVED ONLY)
//    ⚠️  IMPORTANT: /orders  must come BEFORE  /orders/:id
//    otherwise Express matches "orders" as the :id param
// ======================= */
// router.get(
//   "/orders",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.getVendorOrders
// );

// // ✅ FIXED: moved below /orders  +  added checkVendorApproved
// router.get("/orders/:id", verifyToken, getVendorOrderDetails);

// router.put(
//   "/orders/:id",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.updateOrderStatus
// );

// router.delete(
//   "/orders/:id",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.deleteOrder
// );


// /* =======================
//    PAYMENTS
// ======================= */
// router.get(
//   "/payments",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.getVendorPayments
// );


// /* =======================
//    REPORTS
// ======================= */
// router.get(
//   "/reports",
//   verifyToken,
//   checkVendorApproved,
//   vendorController.getVendorReports
// );


// /* =======================
//    PROFILE SAVE
// ======================= */
// router.post(
//   "/profile",
//   verifyToken,
//   upload.fields([
//     { name: "profileImage", maxCount: 1 },
//     { name: "fssaiCert",    maxCount: 1 },
//     { name: "gstCert",      maxCount: 1 },
//     { name: "aadhaarDoc",   maxCount: 1 },
//     { name: "panDoc",       maxCount: 1 },
//     { name: "ownerId",      maxCount: 1 },
//   ]),
//   vendorController.saveVendorProfile
// );


// /* =======================
//    GET VENDOR PROFILE
// ======================= */
// router.get("/profile", verifyToken, async (req, res) => {
//   try {
//     const [rows] = await db.query(
//       `SELECT 
//         vendor_id,
//         shop_name,
//         owner_name,
//         email,
//         mobile,
//         description,
//         profile_image,
//         location,
//         town,
//         pincode,
//         service_radius,
//         pure_veg,
//         jain_food,
//         satvik,
//         meal_type,
//         daily_capacity,
//         account_holder,
//         bank_name,
//         account_number,
//         ifsc_code   AS ifsc,
//         branch_name AS branch
//       FROM vendor_profiles
//       WHERE vendor_id = ?
//       LIMIT 1`,
//       [req.auth.id]
//     );

//     if (!rows.length) {
//       return res.json(null);
//     }

//     res.json(rows[0]);
//   } catch (err) {
//     console.error("PROFILE FETCH ERROR:", err);
//     res.status(500).json({ message: "Failed to fetch profile" });
//   }
// });


// /* =======================
//    REVERSE GEOCODE
// ======================= */
// const axios = require("axios");

// router.get("/reverse-geocode", async (req, res) => {
//   try {
//     const { lat, lng } = req.query;

//     const response = await axios.get(
//       "https://nominatim.openstreetmap.org/reverse",
//       {
//         params: {
//           format: "json",
//           lat,
//           lon: lng,
//           "accept-language": "en",
//         },
//         headers: { "User-Agent": "mess-app" },
//       }
//     );

//     res.json(response.data);
//   } catch (error) {
//     console.error("Reverse geocode error:", error.message);
//     res.status(500).json({ message: "Failed to fetch location" });
//   }
// });


// /* =======================
//    NOTIFICATIONS (temp)
// ======================= */
// router.get("/notifications", verifyToken, async (req, res) => {
//   res.json([]);
// });


// /* =======================
//    EARNINGS DASHBOARD
// ======================= */
// router.get(
//   "/earnings-dashboard",
//   verifyToken,
//   vendorController.getVendorEarningsDashboard
// );


// module.exports = router;
const express = require("express");
const router  = express.Router();
const axios   = require("axios");

const db                 = require("../config/db");
const vendorController   = require("../controllers/vendorController");
const upload             = require("../middleware/upload");
const verifyToken        = require("../middleware/verifytoken");
const checkVendorApproved = require("../middleware/checkVendorApproved");

/* ======================================================
   AUTH
====================================================== */
router.post("/signup", vendorController.vendorSignup);
router.post("/login",  vendorController.vendorLogin);

/* ======================================================
   VENDOR STATUS CHECK
====================================================== */
router.get("/status", verifyToken, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT status, reject_reason FROM vendors WHERE vendor_id = ?",
      [req.auth.id]
    );
    if (!rows.length) return res.status(404).json({ message: "Vendor not found" });
    res.json(rows[0]);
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

// ✅ FIX: was `getVendorOrderDetails` (undefined variable) — now vendorController.getVendorOrderDetails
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
    const [rows] = await db.query(
      `SELECT
        vendor_id, shop_name, owner_name, email, mobile, alt_mobile,
        description, profile_image, location, town, pincode,
        service_radius, pure_veg, jain_food, satvik, meal_type,
        daily_capacity, food_type, breakfast, lunch, dinner,
        fssai_number,
        /* bank details */
        account_holder, bank_name, account_number,
        ifsc_code, branch_name,
        /* identity numbers (masked in frontend, sent raw here) */
        aadhaar_number, pan_number,
        /* document file paths */
        aadhaar_doc, pan_doc, fssai_certificate,
        gst_certificate, shop_act_license,
        /* misc */
        cuisine, operating_days, special_diet, onion_garlic,
        latitude, longitude
       FROM vendor_profiles
       WHERE vendor_id = ?
       LIMIT 1`,
      [req.auth.id]
    );
    if (!rows.length) return res.json(null);
    res.json(rows[0]);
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
   NOTIFICATIONS (stub)
====================================================== */
router.get("/notifications", verifyToken, async (_req, res) => res.json([]));

module.exports = router;