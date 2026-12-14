const express = require("express");
const router = express.Router();
const Vendor = require("../models/vendorMongoModel");
const Menu = require("../models/menuMongoModel");
const Order = require("../models/orderMongoModel");
const VendorNotification = require("../models/vendorNotificationMongoModel");
const VendorDocument = require("../models/vendorDocumentMongoModel");
const { verifyUser } = require("../middleware/authMiddleware");
const auditLog = require("../middleware/auditLogger");

router.get("/:vendorId/menus", verifyUser("admin"), async (req, res) => {
  try {
    const { vendorId } = req.params;
    const menus = await Menu.find({ vendor_id: vendorId }).sort({ _id: -1 }).lean();
    const mapped = menus.map(m => ({ ...m, id: m._id }));
    res.json(mapped);
  } catch (err) {
    console.error("❌ ADMIN FETCH MENUS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch vendor menus" });
  }
});

router.get("/", verifyUser("admin"), async (req, res) => {
  try {
    const q = req.query.q || "";
    const regex = new RegExp(q, "i");

    const query = {
      $or: [
        { "profile.shop_name": regex },
        { "profile.owner_name": regex },
        { "profile.location": regex },
        { "shop_name": regex },
        { "owner_name": regex },
        { "location": regex }
      ]
    };
    
    const vendors = await Vendor.find(query).sort({ _id: -1 }).lean();

    const data = await Promise.all(vendors.map(async (v) => {
      const menu_count = await Menu.distinct('_id', { vendor_id: v._id }).then(r => r.length).catch(()=>0);
      const paid_orders = await Order.distinct('_id', { vendor_id: v._id, payment_status: 'paid' }).then(r=>r.length).catch(()=>0);
      return {
        id: v._id,
        shop_name: v.profile?.shop_name || v.shop_name,
        owner_name: v.profile?.owner_name || v.owner_name,
        phone: v.profile?.mobile || v.mobile,
        location: v.profile?.location || v.location,
        status: v.status,
        reject_reason: v.reject_reason,
        menu_count,
        paid_orders
      };
    }));

    res.json(data);
  } catch (err) {
    console.error("❌ Vendor fetch error:", err);
    res.status(500).json({ message: "Vendor fetch failed" });
  }
});

router.get("/list/simple", verifyUser("admin"), async (req, res) => {
  try {
    const vendors = await Vendor.find().select("_id profile.shop_name shop_name").sort("profile.shop_name shop_name").lean();
    res.json(vendors.map(v => ({ id: v._id, shop_name: v.profile?.shop_name || v.shop_name })));
  } catch (err) {
    console.error("❌ Vendor dropdown error:", err);
    res.status(500).json([]);
  }
});

router.get("/basic/:id", verifyUser("admin"), async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id).lean();
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });
    res.json(vendor);
  } catch (err) {
    console.error("❌ Vendor detail error:", err);
    res.status(500).json({ message: "DB error" });
  }
});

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
    return res.status(400).json({ message: "Old status route disabled. Use updated logic below." });
  }
);

router.post(
  "/:id/approve",
  verifyUser("admin"),
  async (req, res) => {
    try {
      await Vendor.findByIdAndUpdate(req.params.id, { status: 'approved', reject_reason: null, resubmitted: 0 });
      await VendorNotification.create({
        vendor_id: req.params.id,
        title: "Profile Approved ✅",
        message: "Congratulations! Your shop profile has been approved."
      });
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
    await VendorDocument.findByIdAndUpdate(req.params.docId, {
      status,
      reject_reason: status === "rejected" ? reason : null,
      verified_by: req.user.id,
      verified_at: new Date()
    });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Update failed" });
  }
});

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
      await Vendor.findByIdAndUpdate(req.params.id, {
        status,
        reject_reason: status === "rejected" ? reason || "Not specified" : null
      });

      await VendorNotification.create({
        vendor_id: req.params.id,
        title: status === "approved" ? "Vendor Approved 🎉" : "Vendor Rejected ❌",
        message: status === "approved" ? "Your vendor account has been approved." : `Rejected. Reason: ${reason}`
      });
      res.json({ success: true, status });
    } catch (err) {
      console.error("❌ Vendor status update error:", err);
      res.status(500).json({ message: "Vendor update failed" });
    }
  }
);

router.post(
  "/:id/reject",
  verifyUser("admin"),
  async (req, res) => {
    const { reason } = req.body;
    if (!reason) return res.status(400).json({ message: "Reject reason required" });
    try {
      await Vendor.findByIdAndUpdate(req.params.id, { status: 'rejected', reject_reason: reason, resubmitted: 0 });
      await VendorNotification.create({
        vendor_id: req.params.id,
        title: "Profile Rejected ❌",
        message: `Your profile was rejected. Reason: ${reason}`
      });
      res.json({ message: "Vendor rejected & notified" });
    } catch (err) {
      console.error("Reject vendor error:", err);
      res.status(500).json({ message: "Reject failed" });
    }
  }
);

router.get("/:id", verifyUser("admin"), async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id).lean();
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });
    const merged = { ...vendor, ...vendor.profile, vendor_id: vendor._id };
    res.json(merged);
  } catch (err) {
    console.error("❌ Vendor detail error:", err);
    res.status(500).json({ message: "DB error" });
  }
});

router.get("/:id/stats", verifyUser("admin"), async (req, res) => {
  try {
    const orders = await Order.find({ vendor_id: req.params.id, payment_status: 'paid' }).lean();
    const total_orders = orders.length;
    const total_revenue = orders.reduce((sum, o) => sum + (o.total_amount || 0), 0);
    res.json({ total_orders, total_revenue });
  } catch (err) {
    console.error("❌ Vendor stats error:", err);
    res.status(500).json({ message: "Failed to fetch vendor stats" });
  }
});

router.get("/:id/documents", verifyUser("admin"), async (req, res) => {
  try {
    const docs = await VendorDocument.find({ vendor_id: req.params.id }).lean();
    res.json(docs);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

module.exports = router;
