const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/verifytoken");
const User = require("../models/userMongoModel");
const Address = require("../models/addressMongoModel");
const Review = require("../models/reviewMongoModel");

/* =========================
   GET & UPDATE USER PROFILE
========================= */
router.get("/profile", verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.auth.id).select("-password").lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      user_number: user.user_number,
      location: user.location,
      food_type: user.food_type || "Veg",
    });
  } catch (err) {
    console.error("Get user profile error:", err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
});

router.put("/profile", verifyToken, async (req, res) => {
  try {
    const { name, user_number, location, food_type } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (user_number !== undefined) updates.user_number = user_number;
    if (location !== undefined) updates.location = location;
    if (food_type !== undefined) updates.food_type = food_type;

    const updated = await User.findByIdAndUpdate(
      req.auth.id,
      { $set: updates },
      { new: true }
    ).select("-password").lean();

    res.json({ success: true, user: updated });
  } catch (err) {
    console.error("Update user profile error:", err);
    res.status(500).json({ message: "Failed to update profile" });
  }
});

/* =========================
   UPDATE USER LOCATION
========================= */
router.put("/update-location", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;   // ✅ IMPORTANT (not req.user.id)

    const { location } = req.body;

    if (!location) {
      return res.status(400).json({ message: "Location is required" });
    }

    await User.findByIdAndUpdate(userId, { location });

    res.json({ message: "Location updated successfully" });

  } catch (err) {
    console.error("Update location error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   ADD NEW ADDRESS
========================= */
router.post("/add-address", verifyToken, async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const userId = req.user.id;
    const { address, lat, lng, label } = req.body;

    if (!address || !lat || !lng) {
      return res.status(400).json({ message: "Address, lat & lng required" });
    }

    const newAddress = new Address({
      user_id: userId,
      address,
      lat: Number(lat),
      lng: Number(lng),
      label: label || null
    });
    
    await newAddress.save();

    res.json({ message: "Address saved" });

  } catch (err) {
    console.error("Add address error:", err);
    res.status(500).json({ message: "Server error" });
  }
});


/* =========================
   GET USER ADDRESSES
========================= */
router.get("/addresses", verifyToken, async (req, res) => {
  try {
    // ✅ SAFETY CHECK
    if (!req.user || !req.user.id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const userId = req.user.id;

    const addresses = await Address.find({ user_id: userId });

    res.json(addresses);

  } catch (err) {
    console.error("Fetch address error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/reviews", verifyToken, async (req, res) => {
  try {
    const { order_id, vendor_id, menu_id, rating, comment } = req.body;
    const user_id = req.user.id;

    if (!order_id || !rating) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const newReview = new Review({
      order_id,
      vendor_id: vendor_id || null,
      menu_id: menu_id || null,
      user_id,
      rating,
      comment: comment || null
    });

    await newReview.save();

    res.json({ message: "Review added successfully" });

  } catch (err) {
    console.error("❌ REVIEW INSERT ERROR:", err);
    res.status(500).json({ message: "Server error while adding review" });
  }
});

module.exports = router;
