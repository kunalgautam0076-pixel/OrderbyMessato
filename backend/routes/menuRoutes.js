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

    const item = await Menu.findById(id);

    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }

    const vendor = mongoose.Types.ObjectId.isValid(item.vendor_id)
      ? await Vendor.findById(item.vendor_id)
      : await Vendor.findOne({ vendor_id: Number(item.vendor_id) });

    const reviews = await Review.find({ menu_id: id }).select("rating").lean().catch(() => []);
    const total_reviews = reviews.length;
    const rating = total_reviews
      ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / total_reviews).toFixed(1))
      : 0;

    const prefixedImages = formatMenuImages(item.image, req);

    res.json({
      ...item.toObject(),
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

    // 1. Fetch nearby approved vendors
    const allVendors = await Vendor.find({
      status: "approved",
      is_active: true,
      latitude: { $ne: null },
      longitude: { $ne: null },
    });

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

    const nearbyVendors = allVendors
      .map(v => ({
        ...v.toObject(),
        distance: getDistance(lat, lng, v.latitude, v.longitude)
      }))
      .filter(v => v.distance <= radiusKm);

    if (!nearbyVendors.length) {
      return res.json([]);
    }

    const vendorIds = nearbyVendors.map(v => v._id.toString());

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

    const menuItems = await Menu.find(query);

    // 3. Format and join with vendor info
    const formatted = menuItems.map(m => {
      const v = nearbyVendors.find(vend => vend._id.toString() === m.vendor_id || String(vend.vendor_id) === m.vendor_id);
      const prefixedImages = formatMenuImages(m.image, req);

      return {
        ...m.toObject(),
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

    const currentItem = await Menu.findById(id);
    if (!currentItem) return res.status(404).json({ message: "Item not found" });

    const vendors = await Vendor.find({ status: 'approved', is_active: true });
    const vendorIds = vendors.map(v => v._id.toString());

    const suggestions = await Menu.find({
      cuisine: currentItem.cuisine,
      _id: { $ne: id },
      is_available: true,
      vendor_id: { $in: vendorIds }
    }).limit(6);

    const rows = suggestions.map(m => {
      const v = vendors.find(vend => vend._id.toString() === m.vendor_id);
      return {
        ...m.toObject(),
        id: m._id,
        shop_name: v?.shop_name
      };
    });

    /* SAME IMAGE LOGIC USED IN OTHER ROUTES */
    const formattedRows = rows.map(item => {
      const images = formatMenuImages(item.image, req);
      return {
        ...item,
        image: images[0] || null, // first image for cards
        images                     // full gallery if needed
      };
    });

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
    const approvedVendors = await Vendor.find({ status: "approved", is_active: true });
    const vendorIds = approvedVendors.map(v => v._id.toString());

    const menuItems = await Menu.find({
      is_available: true,
      meal_type: formattedMeal,
      vendor_id: { $in: vendorIds }
    }).sort({ _id: -1 });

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

    const items = await Menu.find({ _id: { $in: validIds } });

    // Join with vendor info
    const formattedItems = await Promise.all(items.map(async (item) => {
      const v = mongoose.Types.ObjectId.isValid(item.vendor_id)
        ? await Vendor.findById(item.vendor_id)
        : await Vendor.findOne({ vendor_id: Number(item.vendor_id) });
      const prefixedImages = formatMenuImages(item.image, req);

      return {
        ...item.toObject(),
        id: item._id,
        vendor_name: v?.shop_name,
        area: v?.location,
        image: prefixedImages[0] || null,
        images: prefixedImages,
        rating: 0,
        total_reviews: 0
      };
    }));

    // Maintain order
    const orderedItems = ids
      .map(id => formattedItems.find(item => item._id.toString() === id))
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
