const express = require("express");
const router = express.Router();
const Vendor = require("../models/vendorMongoModel");


/* =========================
   GET NEARBY TIFFIN VENDORS
========================= */
router.get("/nearby", async (req, res) => {
  try {
    let { lat, lng, radius = 5 } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ message: "Lat & Lng required" });
    }

    lat = Number(lat);
    lng = Number(lng);
    const r = Number(radius);

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ message: "Invalid coordinates" });
    }

    // 1. Fetch all approved and active vendors with lat/lng (lean + tight projection)
    const vendors = await Vendor.find({
      status: "approved",
      is_active: true,
      latitude: { $ne: null },
      longitude: { $ne: null },
    })
      .select("_id shop_name latitude longitude")
      .lean();

    // 2. Haversine function
    const getDistance = (lat1, lon1, lat2, lon2) => {
      const R = 6371; // km
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon/2) * Math.sin(dLon/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      return R * c;
    };

    // 3. Filter and sort
    const nearby = vendors
      .map(v => {
        const distance = getDistance(lat, lng, v.latitude, v.longitude);
        return {
          vendor_id: v._id, // Use Mongo _id
          shop_name: v.shop_name,
          latitude: v.latitude,
          longitude: v.longitude,
          distance: Number(distance.toFixed(2))
        };
      })
      .filter(v => v.distance <= r)
      .sort((a, b) => a.distance - b.distance);

    res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
    res.json(nearby);
  } catch (err) {
    console.error("Nearby vendors error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;

