const express = require("express");
const router = express.Router();

const db = require("../config/db"); // ✅ THIS WAS MISSING
const vendorController = require("../controllers/vendorController");
const upload = require("../middleware/upload");
const verifyToken = require("../middleware/verifytoken");
const checkVendorApproved = require("../middleware/checkVendorApproved");

/* =======================
   AUTH ROUTES
======================= */
router.post("/signup", vendorController.vendorSignup);
router.post("/login", vendorController.vendorLogin);


/* =======================
   STATUS CHECK (IMPORTANT)
======================= */
router.get("/status", verifyToken, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT status, reject_reason FROM vendors WHERE vendor_id = ?",
      [req.auth.id]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json(rows[0]);
  } catch (err) {
    console.error("STATUS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch status" });
  }
});


/* =======================
   DASHBOARD (PROTECTED)
======================= */
router.get(
  "/dashboard",
  verifyToken,
  checkVendorApproved,
  vendorController.vendorDashboard
);


/* =======================
   MENU ROUTES (APPROVED ONLY)
======================= */
  router.post(
  "/menu",
  verifyToken,
  checkVendorApproved,
  upload.array("images", 4),
  vendorController.addMenu
);


router.get(
  "/menu",
  verifyToken,
  checkVendorApproved,
  vendorController.getVendorMenu
);

router.put(
  "/menu/:id",
  verifyToken,
  checkVendorApproved,
  upload.array("images", 5),
  vendorController.updateMenu
);


router.delete(
  "/menu/:id",
  verifyToken,
  checkVendorApproved,
  vendorController.deleteMenu
);


/* =======================
   ORDER ROUTES (APPROVED ONLY)
======================= */
router.get(
  "/orders",
  verifyToken,
  checkVendorApproved,
  vendorController.getVendorOrders
);

router.put(
  "/orders/:id",
  verifyToken,
  checkVendorApproved,
  vendorController.updateOrderStatus
);

router.delete(
  "/orders/:id",
  verifyToken,
  checkVendorApproved,
  vendorController.deleteOrder
);


/* =======================
   PAYMENTS
======================= */
router.get(
  "/payments",
  verifyToken,
  checkVendorApproved,
  vendorController.getVendorPayments
);


/* =======================
   REPORTS
======================= */
router.get(
  "/reports",
  verifyToken,
  checkVendorApproved,
  vendorController.getVendorReports
);


/* =======================
   PROFILE SAVE
======================= */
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


/* =======================
   GET VENDOR PROFILE
======================= */
router.get(
  "/profile",
  verifyToken,
  async (req, res) => {
    try {
      const [rows] = await db.query(
        `SELECT * FROM vendor_profiles WHERE vendor_id=? LIMIT 1`,
        [req.auth.id]
      );

      if (!rows.length) {
        return res.json(null);
      }

      res.json(rows[0]);
    } catch (err) {
      console.error("PROFILE FETCH ERROR:", err);
      res.status(500).json({ message: "Failed to fetch profile" });
    }
  }
);


const axios = require("axios");

router.get("/reverse-geocode", async (req, res) => {
  try {
    const { lat, lng } = req.query;

    const response = await axios.get(
      `https://nominatim.openstreetmap.org/reverse`,
      {
        params: {
          format: "json",
          lat,
          lon: lng,
          "accept-language": "en",
        },
        headers: {
          "User-Agent": "mess-app"
        }
      }
    );

    res.json(response.data);

  } catch (error) {
    console.error("Reverse geocode error:", error.message);
    res.status(500).json({ message: "Failed to fetch location" });
  }
});


router.get("/notifications", verifyToken, async (req, res) => {
  res.json([]); // temporary empty notifications
});

// router.get("/orders", verifyToken, async (req, res) => {
//   try {
//     const vendorId = req.auth.id;

//     const [orders] = await db.query(
//       `
//       SELECT 
//         o.id,
//         o.user_id,
//         u.name AS customer_name,
//         o.total_amount,
//         o.status,
//         o.payment_status,
//         o.created_at
//       FROM orders o
//       JOIN users u ON o.user_id = u.id
//       WHERE o.vendor_id = ?
//       ORDER BY o.id DESC
//       `,
//       [vendorId]
//     );

//     res.json(orders);
//   } catch (err) {
//     console.error("Vendor orders fetch error:", err);
//     res.status(500).json({ message: "Failed to fetch vendor orders" });
//   }
// });





// router.get("/wallet", verifyToken, vendorController.getVendorWallet);
router.get("/earnings-dashboard", verifyToken, vendorController.getVendorEarningsDashboard);





module.exports = router;
