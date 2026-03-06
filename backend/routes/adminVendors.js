


const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { verifyUser } = require("../middleware/authMiddleware");
const auditLog = require("../middleware/auditLogger");


router.get("/:vendorId/menus", verifyUser("admin"), async (req, res) => {
  try {
    const { vendorId } = req.params;

    const [rows] = await db.query(
      `
      SELECT
        id,
        vendor_id,
        name,
        description,
        price,
        image,
        cuisine,
        meal_type,
        food_type,
        category,
        is_available
      FROM menu
      WHERE vendor_id = ?
      ORDER BY id DESC
      `,
      [vendorId]
    );

    res.json(rows);

  } catch (err) {
    console.error("❌ ADMIN FETCH MENUS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch vendor menus" });
  }
});



/* =========================
   GET ALL VENDORS (SEARCH)
   ✅ UPDATED: JOIN vendor_profiles
========================= */
router.get("/", verifyUser("admin"), async (req, res) => {
  try {
    const q = req.query.q || "";
    const like = `%${q}%`;

    const sql = `
SELECT 
  v.vendor_id AS id,
  vp.shop_name,
  vp.owner_name,
  vp.mobile AS phone,
  vp.location,
  v.status,
  v.reject_reason,
  COUNT(DISTINCT m.id) AS menu_count,
  COUNT(DISTINCT o.id) AS paid_orders
FROM vendors v
LEFT JOIN vendor_profiles vp 
  ON vp.vendor_id = v.vendor_id
LEFT JOIN menu m
  ON m.vendor_id = v.vendor_id
LEFT JOIN orders o
  ON o.vendor_id = v.vendor_id 
     AND o.payment_status = 'paid'
WHERE 
  vp.shop_name LIKE ?
  OR vp.owner_name LIKE ?
  OR vp.location LIKE ?
GROUP BY v.vendor_id
ORDER BY v.vendor_id DESC
`;



    const [rows] = await db.query(sql, [like, like, like]);
    res.json(rows);
  } catch (err) {
    console.error("❌ Vendor fetch error:", err);
    res.status(500).json({ message: "Vendor fetch failed" });
  }
});

/* =========================
   VENDOR DROPDOWN
========================= */
router.get("/list/simple", verifyUser("admin"), async (req, res) => {
  try {
    const [rows] = await db.query(
      `
      SELECT vendor_id AS id, shop_name
      FROM vendor_profiles
      ORDER BY shop_name
      `
    );
    res.json(rows);
  } catch (err) {
    console.error("❌ Vendor dropdown error:", err);
    res.status(500).json([]);
  }
});

/* =========================
   ❌ OLD BASIC VENDOR ROUTE
   (PATH RENAMED – NOT REMOVED)
========================= */
router.get("/basic/:id", verifyUser("admin"), async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM vendors WHERE vendor_id=?",
      [req.params.id]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json(rows[0]);
  } catch (err) {
    console.error("❌ Vendor detail error:", err);
    res.status(500).json({ message: "DB error" });
  }
});

/* =====================================================
   ❌ OLD STATUS ROUTE
   (PATH RENAMED – NOT REMOVED)
===================================================== */
router.put(
  "/:id/status_old",
  verifyUser("admin"),
  auditLog({
    entity: "vendor",
    action: "update",
    description: "Vendor status updated (OLD)",
    getEntityId: (req) => req.params.id
  }),
  async (req, res) => {
    return res.status(400).json({
      message: "Old status route disabled. Use updated logic below."
    });
  }
);

/* =========================
   APPROVE VENDOR
========================= */
router.post(
  "/:id/approve",
  verifyUser("admin"),
  async (req, res) => {
    const vendorId = req.params.id;

    try {
      await db.query(
        `
        UPDATE vendors 
        SET status='approved', reject_reason=NULL, resubmitted=0 
        WHERE vendor_id=?
        `,
        [vendorId]
      );

      await db.query(
        `
        INSERT INTO vendor_notifications (vendor_id, title, message)
        VALUES (?, ?, ?)
        `,
        [
          vendorId,
          "Profile Approved ✅",
          "Congratulations! Your shop profile has been approved."
        ]
      );

      res.json({ message: "Vendor approved & notified" });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Approve failed" });
    }
  }
);



router.put("/:vendorId/documents/:docId/status", verifyUser("admin"), async (req, res) => {
  const { status, reason } = req.body;

  try {
    await db.query(
      `UPDATE vendor_documents 
       SET status=?, reject_reason=?, verified_by=?, verified_at=NOW()
       WHERE id=?`,
      [status, status === "rejected" ? reason : null, req.user.id, req.params.docId]
    );

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Update failed" });
  }
});



/* =========================
   ✅ REAL STATUS UPDATE
========================= */
router.put(
  "/:id/status",
  verifyUser("admin"),
  auditLog({
    entity: "vendor",
    action: "update",
    description: "Vendor status updated",
    getEntityId: (req) => req.params.id
  }),
  async (req, res) => {
    const { status, reason } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    try {
      await db.query(
        `
        UPDATE vendors
        SET status=?, reject_reason=?
        WHERE vendor_id=?
        `,
        [
          status,
          status === "rejected" ? reason || "Not specified" : null,
          req.params.id
        ]
      );

      await db.query(
        `
        INSERT INTO vendor_notifications (vendor_id, title, message)
        VALUES (?, ?, ?)
        `,
        [
          req.params.id,
          status === "approved"
            ? "Vendor Approved 🎉"
            : "Vendor Rejected ❌",
          status === "approved"
            ? "Your vendor account has been approved."
            : `Rejected. Reason: ${reason}`
        ]
      );

      res.json({ success: true, status });
    } catch (err) {
      console.error("❌ Vendor status update error:", err);
      res.status(500).json({ message: "Vendor update failed" });
    }
  }
);

/* =========================
   REJECT VENDOR
========================= */
router.post(
  "/:id/reject",
  verifyUser("admin"),
  async (req, res) => {
    const { reason } = req.body;

    if (!reason) {
      return res.status(400).json({ message: "Reject reason required" });
    }

    try {
      await db.query(
        `
        UPDATE vendors 
        SET status='rejected', reject_reason=?, resubmitted=0 
        WHERE vendor_id=?
        `,
        [reason, req.params.id]
      );

      await db.query(
        `
        INSERT INTO vendor_notifications (vendor_id, title, message)
        VALUES (?, ?, ?)
        `,
        [
          req.params.id,
          "Profile Rejected ❌",
          `Your profile was rejected. Reason: ${reason}`
        ]
      );

      res.json({ message: "Vendor rejected & notified" });
    } catch (err) {
      console.error("Reject vendor error:", err);
      res.status(500).json({ message: "Reject failed" });
    }
  }
);

/* =========================
   ✅ FINAL FULL VENDOR PROFILE
   (USED BY FRONTEND VIEW DETAILS)
========================= */
router.get("/:id", verifyUser("admin"), async (req, res) => {
  try {
    const sql = `
      SELECT 
        v.vendor_id,
        v.status,
        v.reject_reason,
        v.breakfast,
        v.lunch,
        v.dinner,

        vp.shop_name,
        vp.owner_name,
        vp.email,
        vp.mobile,
        vp.experience,
        vp.description,
        vp.profile_image,

        vp.location,
        vp.town,
        vp.service_radius,

        vp.pure_veg,
        vp.jain_food,
        vp.satvik,
        vp.special_diet,
        vp.cuisine,
        vp.onion_garlic,
        vp.operating_days,

        vp.fssai_number,
        vp.fssai_certificate,
        vp.gst_certificate,
        vp.shop_act_license,

        vp.account_holder,
        vp.bank_name,
        vp.account_number,
        vp.ifsc_code,
        vp.branch_name
      FROM vendors v
      LEFT JOIN vendor_profiles vp 
        ON vp.vendor_id = v.vendor_id
      WHERE v.vendor_id = ?
      LIMIT 1
    `;

    const [rows] = await db.query(sql, [req.params.id]);

    if (!rows.length) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json(rows[0]);
  } catch (err) {
    console.error("❌ Vendor detail error:", err);
    res.status(500).json({ message: "DB error" });
  }
});




/* =========================
   VENDOR REVENUE STATS
========================= */
router.get("/:id/stats", verifyUser("admin"), async (req, res) => {
  try {
    const vendorId = req.params.id;

    const [rows] = await db.query(
      `
      SELECT 
        COUNT(*) AS total_orders,
        COALESCE(SUM(total_amount), 0) AS total_revenue
      FROM orders
      WHERE vendor_id = ?
        AND payment_status = 'paid'
      `,
      [vendorId]
    );

    res.json(rows[0]);
  } catch (err) {
    console.error("❌ Vendor stats error:", err);
    res.status(500).json({ message: "Failed to fetch vendor stats" });
  }
});

router.get("/:id/documents", verifyUser("admin"), async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM vendor_documents WHERE vendor_id=?",
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

module.exports = router;
