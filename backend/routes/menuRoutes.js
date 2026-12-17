const express = require("express");
const router = express.Router();

const mongoose = require("mongoose");
const { URL } = require("url");

const { verifyUser } = require("../middleware/authMiddleware");

const Menu = require("../models/menuMongoModel");
const Vendor = require("../models/vendorMongoModel");
const Review = require("../models/reviewMongoModel");

const formatMenuImages = (rawImage, req) => {
  const backendUrl = process.env.VITE_API_BASE_URL || (req ? `${req.protocol}://${req.get("host")}` : "http://localhost:5000");
  let images = [];
  if (rawImage) {
    try {
      const parsed = JSON.parse(rawImage);
      images = Array.isArray(parsed) ? parsed : [rawImage];
    } catch {
      images = String(rawImage).includes(",") ? String(rawImage).split(",").map((s) => s.trim()) : [rawImage];
    }
  }
  return images.filter(Boolean).map((img) => {
    if (img.startsWith("http")) return img;
    const cleanPath = img.replace(/^.*(uploads|bills)/, "$1").replace(/\\/g, "/");
    return `${backendUrl}/${cleanPath.replace(/^\/+/, "")}`;
  });
};

/* =========================
   GET SINGLE MENU ITEM BY ID
========================= */
router.get("/item/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid item ID" });
    }

    const item = await Menu.findById(id).lean();

    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }

    const [vendor, reviews] = await Promise.all([
      (mongoose.Types.ObjectId.isValid(item.vendor_id)
        ? Vendor.findById(item.vendor_id)
        : Vendor.findOne({ vendor_id: Number(item.vendor_id) })
      ).select("shop_name location latitude longitude").lean(),
      Review.find({ menu_id: id }).select("rating").lean().catch(() => []),
    ]);

    const total_reviews = reviews.length;
    const rating = total_reviews
      ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / total_reviews).toFixed(1))
      : 0;

    const prefixedImages = formatMenuImages(item.image, req);

    res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
    res.json({
      ...item,
      id: item._id,
      image: prefixedImages[0] || null,
      images: prefixedImages,
      shop_name: vendor?.shop_name || "Unknown Shop",
      location: vendor?.location || null,
      latitude: vendor?.latitude,
      longitude: vendor?.longitude,
      rating,
      total_reviews
    });

  } catch (err) {
    console.error("Menu item fetch error:", err);
    res.status(500).json({ message: "Server error" });
  }
});


/* =========================
   ADMIN → UPDATE FULL MENU
========================= */
router.put(
  "/menus/:menuId",
  verifyUser("admin"),
  async (req, res) => {
    try {
      let {
        name,
        description,
        price,
        cuisine,
        meal_type,
        food_type,
        category,
        is_available
      } = req.body;

      // 🔒 ENUM SAFETY
      if (!["Indian","South Indian","Punjabi","Maharashtrian","Other"].includes(cuisine)) {
        cuisine = "Indian";
      }

      if (!["Breakfast","Lunch","Dinner"].includes(meal_type)) {
        meal_type = "Lunch";
      }

      if (!["Veg","Non-Veg"].includes(food_type)) {
        food_type = "Veg";
      }

      // 🔒 NULL SAFETY
      description = description || null;
      category = category || null;
      is_available = is_available ? 1 : 0;

      await Menu.findByIdAndUpdate(req.params.menuId, {
        name,
        description,
        price,
        cuisine,
        meal_type,
        food_type,
        category,
        is_available
      });

      res.json({ success: true });
    } catch (err) {
      console.error("❌ MENU UPDATE ERROR:", err);
      res.status(500).json({
        message: "Menu update failed",
        error: err.message
      });
    }
  }
);



/* =========================
   ADMIN → DELETE MENU
========================= */
router.delete(
  "/menus/:menuId",
  verifyUser("admin"),
  async (req, res) => {
    try {
      const { menuId } = req.params;

      const result = await Menu.findByIdAndDelete(menuId);

      if (!result) {
        return res.status(404).json({ message: "Menu not found" });
      }

      res.json({ success: true, message: "Menu deleted successfully" });
    } catch (err) {
      console.error("❌ DELETE ERROR:", err);
      res.status(500).json({ message: "Delete failed" });
    }
  }
);

router.get("/nearby", async (req, res) => {
  try {
    let {
      mealType,
      lat,
      lng,
      radius = 1,
      menuScope,
      date,
      monthName,
    } = req.query;

    /* ─── VALIDATION ─── */
    if (!mealType || !lat || !lng) {
      return res.status(400).json({
        message: "Missing required parameters: mealType, lat, lng",
      });
    }

    lat = Number(lat);
    lng = Number(lng);
    const radiusKm = Number(radius) || 1;

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ message: "lat and lng must be valid numbers" });
    }

    // 1. Fetch nearby approved vendors (lean + projection)
    const allVendors = await Vendor.find({
      status: "approved",
      is_active: true,
      latitude: { $ne: null },
      longitude: { $ne: null },
    })
      .select("_id vendor_id shop_name location area latitude longitude")
      .lean();

    const getDistance = (lat1, lon1, lat2, lon2) => {
      const R = 6371;
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon/2) * Math.sin(dLon/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      return R * c;
    };

    const nearbyVendors = [];
    const vendorLookup = new Map();
    const vendorIds = [];
    for (const v of allVendors) {
      const distance = getDistance(lat, lng, v.latitude, v.longitude);
      if (distance <= radiusKm) {
        const entry = { ...v, distance };
        nearbyVendors.push(entry);
        const idStr = v._id.toString();
        vendorIds.push(idStr);
        vendorLookup.set(idStr, entry);
        if (v.vendor_id != null) vendorLookup.set(String(v.vendor_id), entry);
      }
    }

    if (!nearbyVendors.length) {
      res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
      return res.json([]);
    }

    // 2. Build menu query
    let query = {
      vendor_id: { $in: vendorIds },
      meal_type: { $regex: new RegExp(`^${mealType}$`, "i") },
      is_available: true
    };

    if (menuScope === "daily") {
      if (!date) return res.status(400).json({ message: "date required for daily scope" });
      query.menu_scope = "Daily";
      query.menu_date = { $gte: date };
    } else if (menuScope === "weekly") {
      query.menu_scope = "Weekly";
    } else if (menuScope === "monthly") {
      if (!monthName) return res.status(400).json({ message: "monthName required for monthly scope" });
      query.menu_scope = "Monthly";
      query.month_name = { $regex: new RegExp(`^${monthName}$`, "i") };
    }

    const menuItems = await Menu.find(query).lean();

    // 3. Format and join with vendor info in O(1) per item
    const formatted = menuItems.map(m => {
      const v = vendorLookup.get(String(m.vendor_id));
      const prefixedImages = formatMenuImages(m.image, req);

      return {
        ...m,
        id: m._id,
        image: prefixedImages[0] || null,
        images: prefixedImages,
        shop_name: v?.shop_name,
        location: v?.location,
        town: v?.area,
        vid: v?._id,
        distance: v?.distance,
        rating: 0,
        total_reviews: 0
      };
    });

    res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
    res.json(formatted.sort((a, b) => a.distance - b.distance));

  } catch (err) {
    console.error("❌ /nearby error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});





/* =========================
   GET SUGGESTED ITEMS
========================= */
router.get("/suggestions/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const currentItem = await Menu.findById(id).select("cuisine").lean();
    if (!currentItem) return res.status(404).json({ message: "Item not found" });

    const vendors = await Vendor.find({ status: 'approved', is_active: true })
      .select("_id shop_name")
      .lean();
    const vendorMap = new Map();
    const vendorIds = vendors.map(v => {
      const key = v._id.toString();
      vendorMap.set(key, v);
      return key;
    });

    const suggestions = await Menu.find({
      cuisine: currentItem.cuisine,
      _id: { $ne: id },
      is_available: true,
      vendor_id: { $in: vendorIds }
    }).limit(6).lean();

    const formattedRows = suggestions.map(item => {
      const v = vendorMap.get(String(item.vendor_id));
      const images = formatMenuImages(item.image, req);
      return {
        ...item,
        id: item._id,
        shop_name: v?.shop_name,
        image: images[0] || null,
        images
      };
    });

    res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
    res.json(formattedRows);

  } catch (err) {
    console.error("Suggestion fetch error:", err);
    res.status(500).json({ message: "Server error" });
  }
});
/* =========================
   GET MENU BY MEAL TYPE
   breakfast | lunch | dinner
   ⚠️ MUST BE LAST ROUTE
========================= */
router.get("/:mealType", async (req, res) => {
  try {
    const mealType = req.params.mealType.toLowerCase();

    const mealMap = {
      breakfast: "Breakfast",
      lunch: "Lunch",
      dinner: "Dinner",
    };

    if (!mealMap[mealType]) {
      return res.status(400).json({
        message: "Invalid meal type. Use breakfast, lunch, or dinner.",
      });
    }

    const formattedMeal = mealMap[mealType];

    // Find all approved vendors first
    const approvedVendors = await Vendor.find({ status: "approved", is_active: true })
      .select("_id")
      .lean();
    const vendorIds = approvedVendors.map(v => v._id.toString());

    const menuItems = await Menu.find({
      is_available: true,
      meal_type: formattedMeal,
      vendor_id: { $in: vendorIds }
    }).sort({ _id: -1 }).lean();

    res.set("Cache-Control", "public, max-age=20, stale-while-revalidate=60");
    res.json(menuItems);
  } catch (err) {
    console.error("Meal type fetch error:", err);
    res.status(500).json({ message: "Server error" });
  }
});



router.post("/cart-details", async (req, res) => {
  try {
    let { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.json([]);
    }

    const validIds = ids.filter(id => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length === 0) return res.json([]);

    const items = await Menu.find({ _id: { $in: validIds } }).lean();
    const objectIds = [];
    const numericIds = [];
    for (const it of items) {
      if (mongoose.Types.ObjectId.isValid(it.vendor_id)) objectIds.push(it.vendor_id);
      else if (!isNaN(Number(it.vendor_id))) numericIds.push(Number(it.vendor_id));
    }

    const vendorQueries = [];
    if (objectIds.length) vendorQueries.push({ _id: { $in: objectIds } });
    if (numericIds.length) vendorQueries.push({ vendor_id: { $in: numericIds } });

    const vendors = vendorQueries.length
      ? await Vendor.find(vendorQueries.length > 1 ? { $or: vendorQueries } : vendorQueries[0])
          .select("_id vendor_id shop_name location")
          .lean()
      : [];

    const vendorMap = new Map();
    for (const v of vendors) {
      vendorMap.set(v._id.toString(), v);
      if (v.vendor_id != null) vendorMap.set(String(v.vendor_id), v);
    }

    const formattedMap = new Map();
    for (const item of items) {
      const v = vendorMap.get(String(item.vendor_id));
      const prefixedImages = formatMenuImages(item.image, req);
      formattedMap.set(item._id.toString(), {
        ...item,
        id: item._id,
        vendor_name: v?.shop_name,
        area: v?.location,
        image: prefixedImages[0] || null,
        images: prefixedImages,
        rating: 0,
        total_reviews: 0
      });
    }

    const orderedItems = ids
      .map(id => formattedMap.get(String(id)))
      .filter(Boolean);

    res.json(orderedItems);

  } catch (err) {
    console.error("Cart details error:", err);
    res.status(500).json({ message: "Server error" });
  }
});


router.get("/menus/by-scope", async (req, res) => {
  try {
    let {
      menuScope,
      date,
      weekNumber,
      dayOfWeek,
      monthName,
      mealType
    } = req.query;

    if (!menuScope) {
      return res.status(400).json({ message: "menuScope required" });
    }

    let query = {
      is_available: true
    };

    /* 🟢 DAILY */
    if (menuScope === "daily") {
      query.menu_scope = 'Daily';
      query.menu_date = date;
    }

    /* 🟡 WEEKLY */
    if (menuScope === "weekly") {
      query.menu_scope = 'Weekly';
      query.week_number = weekNumber;
      if (dayOfWeek) {
        query.day_of_week = dayOfWeek;
      }
    }

    /* 🔵 MONTHLY */
    if (menuScope === "monthly") {
      query.menu_scope = 'Monthly';
      query.month_name = monthName;
    }

    /* 🍽 Meal filter */
    if (mealType) {
      query.meal_type = { $regex: new RegExp(`^${mealType}$`, 'i') };
    }

    const vendors = await Vendor.find({ status: 'approved', is_active: true });
    const vendorIds = vendors.map(v => v._id.toString());
    query.vendor_id = { $in: vendorIds };

    const menuItems = await Menu.find(query).sort({ menu_date: 1 });

    const rows = menuItems.map(m => {
      const v = vendors.find(vend => vend._id.toString() === m.vendor_id);
      return {
        ...m.toObject(),
        id: m._id,
        shop_name: v?.shop_name
      };
    });

    res.json(rows);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
