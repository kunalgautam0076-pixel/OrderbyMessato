const Vendor = require("../models/vendorModel");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const cloudinary = require("../config/cloudinary");

const vendorSignup = async (req, res) => {
  try {
    const { shopName, ownerName, email, phone, location, password } = req.body;

    if (!shopName || !ownerName || !email || !phone || !location || !password) {
      return res.status(400).json({ message: "All fields required" });
    }

    await Vendor.createVendor({
      shopName,
      ownerName,
      email: email.trim().toLowerCase(),
      phone,
      location,
      password,
    });

    return res.status(201).json({
      success: true,
      message: "Vendor registered successfully",
    });

  } catch (err) {

    // ✅ HANDLE CUSTOM ERROR
    if (err.code === "VENDOR_EXISTS") {
      return res.status(400).json({
        success: false,
        message: "Vendor already exists with this email",
      });
    }

    console.error("❌ VENDOR SIGNUP ERROR:", err);
    return res.status(500).json({ message: "Signup failed" });
  }
};

const vendorLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password required" });
    }

    const vendor = await Vendor.findVendorByEmail(email);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const isMatch = await bcrypt.compare(password, vendor.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password" });
    }

    const token = jwt.sign(
      { id: vendor.vendor_id, role: "vendor" },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES }
    );

    res.json({
      success: true,
      token,
      vendor: {
        id: vendor.vendor_id,
        shopName: vendor.shop_name,
        status: vendor.status,                // ✅ IMPORTANT
        reject_reason: vendor.reject_reason,  // ✅ IMPORTANT
      },
    });

  } catch (err) {
    console.error("❌ VENDOR LOGIN ERROR:", err);
    res.status(500).json({ message: "Login failed" });
  }
};


const vendorDashboard = async (req, res) => {
  try {
    const vendorId = req.auth.id;

    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    /* TOTAL ORDERS */
    const [totalRows] = await db.query(
      `SELECT COUNT(*) as totalOrders
       FROM orders
       WHERE vendor_id = ?`,
      [vendorId]
    );

    const totalOrders = totalRows[0]?.totalOrders || 0;

    /* STATUS COUNTS */
    const [statusRows] = await db.query(
      `SELECT status, COUNT(*) as count
       FROM orders
       WHERE vendor_id = ?
       GROUP BY status`,
      [vendorId]
    );

    const orderStatus = {};
    let delivered = 0;
    let pending = 0;

    statusRows.forEach((row) => {
      orderStatus[row.status] = row.count;

      if (row.status.toLowerCase() === "delivered")
        delivered = row.count;

      if (row.status.toLowerCase() === "pending")
        pending = row.count;
    });

    /* TOTAL REVENUE */
    const [revenueRows] = await db.query(
      `SELECT COALESCE(SUM(total_amount),0) as revenue
       FROM orders
       WHERE vendor_id = ?
       AND status = 'Delivered'`,
      [vendorId]
    );

    const revenue = revenueRows[0]?.revenue || 0;

    /* ORDERS BY DATE */
    const [dateRows] = await db.query(
      `SELECT DATE(created_at) as day,
              COUNT(*) as orders
       FROM orders
       WHERE vendor_id = ?
       GROUP BY DATE(created_at)
       ORDER BY day ASC`,
      [vendorId]
    );

    const ordersByTime = {};
    dateRows.forEach((row) => {
      const label = new Date(row.day).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
      });
      ordersByTime[label] = row.orders;
    });

    /* MONTHLY REVENUE (FIXED) */
    const [monthlyRows] = await db.query(
      `
      SELECT 
        DATE_FORMAT(created_at, '%Y-%m') as month_key,
        DATE_FORMAT(created_at, '%b %Y') as month,
        SUM(total_amount) as revenue
      FROM orders
      WHERE vendor_id = ?
      AND status = 'Delivered'
      GROUP BY month_key, month
      ORDER BY month_key ASC
      `,
      [vendorId]
    );

    const monthlyRevenue = monthlyRows.map((row) => ({
      month: row.month,
      revenue: Number(row.revenue),
    }));

    /* LATEST REVIEWS */
    const [reviews] = await db.query(
      `
      SELECT r.rating, r.comment, u.name AS user_name
      FROM reviews r
      JOIN users u ON u.id = r.user_id
      WHERE r.vendor_id = ?
      ORDER BY r.created_at DESC
      LIMIT 5
      `,
      [vendorId]
    );

    res.json({
      totalOrders,
      delivered,
      pending,
      revenue,
      orderStatus,
      ordersByTime,
      monthlyRevenue,
      reviews,
    });

  } catch (err) {
    console.error("❌ DASHBOARD ERROR:", err);
    res.status(500).json({ message: "Dashboard fetch failed" });
  }
};
  //  212121212121212121212121

// ================= IST TIME FUNCTION =================
const getISTHour = () => {
  const now = new Date();
  const istTime = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );

  return istTime.getHours();
};

// ================= MENU TIME VALIDATION =================
const isMenuEditAllowed = (mealType) => {
  const hour = getISTHour();

  // DINNER RULE
  // if (mealType === "Dinner") {
  //   if (hour >= 48) {
  //     return {
  //       allowed: false,
  //       message:
  //         "Dinner menu can only be edited before 24 PM IST."
  //     };
  //   }
  // }

  // BREAKFAST & LUNCH RULE
  // if (mealType === "Breakfast" || mealType === "Lunch") {
  //   if (hour < 48) {
  //     return {
  //       allowed: false,
  //       message:
  //         "Breakfast & Lunch menu can only be edited between 3 PM - 12 AM IST."
  //     };
  //   }
  // }

  return { allowed: true };
};
/* =================================================
   🔹 ADD MENU (FIXED: CLOUDINARY + DB)
================================================= */

const deriveDateFields = (dateStr) => {
  const d = new Date(dateStr);
  return {
    dayOfWeek : d.toLocaleString("en-US", { weekday: "long" }), // "Monday"
    monthName : d.toLocaleString("en-US", { month:   "long" }), // "March"
  };
};


/* ────────────────────────────────────────────────────────────
   ADD MENU
   POST /vendor/menu
   Body  : name, description, price, cuisine, foodType,
           mealType, menuScope, menu_date, latitude, longitude
   Files : images (2–4 required)
──────────────────────────────────────────────────────────── */
// const addMenu = async (req, res) => {
//   try {
//     const vendorId = req.auth?.id;
//     if (!vendorId) {
//       return res.status(401).json({ message: "Vendor not logged in" });
//     }

//     const {
//       name,
//       description,
//       price,
//       cuisine,
//       foodType,
//       mealType,
//       menuScope,
//       menu_date,
//       latitude,
//       longitude,
//     } = req.body;

//     /* ── 1. Required field validation ── */
//     if (!name || !name.trim()) {
//       return res.status(400).json({ message: "Food name is required" });
//     }
//     if (!mealType) {
//       return res.status(400).json({ message: "Meal type is required" });
//     }
//     if (!menuScope || !["Daily", "Weekly", "Monthly"].includes(menuScope)) {
//       return res.status(400).json({ message: "Scope must be Daily, Weekly, or Monthly" });
//     }
//     if (!menu_date) {
//       return res.status(400).json({ message: "Menu date is required" });
//     }

//     /* ── 2. Date must be tomorrow or later ── */
//     const today     = new Date(); today.setHours(0, 0, 0, 0);
//     const submitted = new Date(menu_date); submitted.setHours(0, 0, 0, 0);

//     if (submitted <= today) {
//       return res.status(403).json({
//         message: "Menu date must be at least tomorrow. You cannot add menu for today or past dates.",
//       });
//     }

//     /* ── 3. Meal time window check ── */
//     const check = isMenuEditAllowed(mealType);
//     if (!check.allowed) {
//       return res.status(403).json({ message: check.message });
//     }

//     /* ── 4. Image upload ── */
//     let imageUrls = [];
//     if (req.files && req.files.length > 0) {
//       for (const file of req.files) {
//         const result = await cloudinary.uploader.upload(file.path);
//         imageUrls.push(result.secure_url);
//       }
//     }
//     if (imageUrls.length === 0) {
//       return res.status(400).json({ message: "At least one image is required" });
//     }

//     /* ── 5. Auto-derive day_of_week and month_name from menu_date ── */
//     const { dayOfWeek, monthName } = deriveDateFields(menu_date);

//     //  Daily  → save dayOfWeek, no monthName
//     //  Weekly → save dayOfWeek, no monthName  (week is already identified by menu_date)
//     //  Monthly→ save dayOfWeek + monthName
//     const parsedDayOfWeek = dayOfWeek;
//     const parsedMonthName = menuScope === "Monthly" ? monthName : null;

//     /* ── 6. Insert into DB ── */
//     const sql = `
//       INSERT INTO menu
//         (vendor_id,
//          name, description, price, cuisine,
//          meal_type, food_type, menu_scope,
//          day_of_week, month_name, menu_date,
//          latitude, longitude, image)
//       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
//     `;

//     const values = [
//       vendorId,
//       name.trim(),
//       description   || null,
//       price         ? Number(price) : null,
//       cuisine       || null,
//       mealType,
//       foodType      || "Veg",
//       menuScope,
//       parsedDayOfWeek,          // always saved — "Monday", "Tuesday" etc
//       parsedMonthName,          // only for Monthly scope — "March" etc
//       menu_date,                // always saved — "2025-03-10"
//       latitude      ? Number(latitude)  : null,
//       longitude     ? Number(longitude) : null,
//       JSON.stringify(imageUrls),
//     ];

//     // Safety check — must be 14 values for 14 columns
//     console.log("INSERT VALUES COUNT:", values.length); // must be 14

//     await db.query(sql, values);

//     return res.status(201).json({
//       success : true,
//       message : "Menu added successfully",
//       saved   : {
//         menuScope,
//         menu_date,
//         day_of_week : parsedDayOfWeek,
//         month_name  : parsedMonthName,
//       },
//     });

//   } catch (err) {
//     console.error("ADD MENU ERROR:", err);
//     return res.status(500).json({ message: "Failed to add menu. Please try again." });
//   }
// };
/* ═══════════════════════════════════════════════════════════════
   THE ACTUAL BUG
   ═══════════════════════════════════════════════════════════════

   You use:  multer-storage-cloudinary  (CloudinaryStorage)

   This means multer uploads files to Cloudinary AUTOMATICALLY
   before your route handler even runs.

   By the time addMenu() executes:
     file.path     = "https://res.cloudinary.com/..."  ← already the URL ✅
     file.filename = "messato_offers/abc123"
     file.buffer   = undefined  (no buffer — already on Cloudinary)

   Your old addMenu then did:
     cloudinary.uploader.upload(file.path)
     ← tries to upload a Cloudinary HTTPS URL as if it's a local file
     ← Cloudinary either re-uploads it OR throws → imageUrls = [] → error

   THE FIX: Don't call cloudinary.uploader.upload() at all.
   Just read file.path (or file.secure_url) — it's already the final URL.
═══════════════════════════════════════════════════════════════ */

const addMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope, menu_date,
      latitude, longitude,
    } = req.body;

    /* ── 1. Required field validation ── */
    if (!name?.trim())
      return res.status(400).json({ message: "Food name is required" });
    if (!mealType)
      return res.status(400).json({ message: "Meal type is required" });
    if (!menuScope || !["Daily", "Weekly", "Monthly"].includes(menuScope))
      return res.status(400).json({ message: "Scope must be Daily, Weekly, or Monthly" });
    if (!menu_date)
      return res.status(400).json({ message: "Menu date is required" });

    /* ── 2. Date must be tomorrow or later ── */
    const today     = new Date(); today.setHours(0, 0, 0, 0);
    const submitted = new Date(menu_date); submitted.setHours(0, 0, 0, 0);
    if (submitted <= today) {
      return res.status(403).json({
        message: "Menu date must be at least tomorrow. You cannot add menu for today or past dates.",
      });
    }

    /* ── 3. Meal time window check ── */
    const check = isMenuEditAllowed(mealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    /* ── 4. Read image URLs ─────────────────────────────────────────
       CloudinaryStorage already uploaded the files.
       file.path  = the Cloudinary HTTPS URL  ← just use this directly
       DO NOT call cloudinary.uploader.upload() again.
    ─────────────────────────────────────────────────────────────── */
    const files = req.files || [];

    if (files.length === 0) {
      return res.status(400).json({ message: "At least one image is required" });
    }

    // file.path is the Cloudinary URL when using multer-storage-cloudinary
    const imageUrls = files.map(file => file.path);

    /* ── 5. Derive day/month from date ── */
    const { dayOfWeek, monthName } = deriveDateFields(menu_date);
    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = menuScope === "Monthly" ? monthName : null;

    /* ── 6. Insert into DB ── */
    const sql = `
      INSERT INTO menu
        (vendor_id, name, description, price, cuisine,
         meal_type, food_type, menu_scope,
         day_of_week, month_name, menu_date,
         latitude, longitude, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      vendorId,
      name.trim(),
      description || null,
      price       ? Number(price) : null,
      cuisine     || null,
      mealType,
      foodType    || "Veg",
      menuScope,
      parsedDayOfWeek,
      parsedMonthName,
      menu_date,
      latitude    ? Number(latitude)  : null,
      longitude   ? Number(longitude) : null,
      JSON.stringify(imageUrls),
    ];

    await db.query(sql, values);

    return res.status(201).json({
      success: true,
      message: "Menu added successfully",
      saved: {
        menuScope,
        menu_date,
        day_of_week: parsedDayOfWeek,
        month_name:  parsedMonthName,
        images:      imageUrls,
      },
    });

  } catch (err) {
    console.error("ADD MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to add menu. Please try again." });
  }
};


/* ═══════════════════════════════════════════════════════════════
   SAME FIX for updateMenu
   Replace its Cloudinary upload block with this:
═══════════════════════════════════════════════════════════════ */

const updateMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;

    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const [rows] = await db.query(
      "SELECT * FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );

    if (!rows?.length) return res.status(404).json({ message: "Menu item not found" });

    const existing = rows[0];

    /* Block edits on today or past dates */
    const today        = new Date(); today.setHours(0, 0, 0, 0);
    const existingDate = new Date(existing.menu_date); existingDate.setHours(0, 0, 0, 0);
    if (existingDate <= today) {
      return res.status(403).json({ message: "Cannot edit today's or past menu items" });
    }

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope, menu_date,
      latitude, longitude,
    } = req.body;

    const targetDate = menu_date || existing.menu_date;
    const submitted  = new Date(targetDate); submitted.setHours(0, 0, 0, 0);
    if (submitted <= today) {
      return res.status(403).json({ message: "Updated date must also be tomorrow or later" });
    }

    const targetMealType = mealType || existing.meal_type;
    const check = isMenuEditAllowed(targetMealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    const targetScope = menuScope || existing.menu_scope;
    const { dayOfWeek, monthName } = deriveDateFields(targetDate);
    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = targetScope === "Monthly" ? monthName : null;

    /* ── Image URLs: CloudinaryStorage already uploaded them ── */
    let imageUrls = null;
    if (req.files && req.files.length > 0) {
      // file.path is already the Cloudinary URL — no re-upload needed
      imageUrls = req.files.map(file => file.path);
    }

    const sql = `
      UPDATE menu SET
        name        = COALESCE(?, name),
        description = COALESCE(?, description),
        price       = COALESCE(?, price),
        cuisine     = COALESCE(?, cuisine),
        meal_type   = COALESCE(?, meal_type),
        food_type   = COALESCE(?, food_type),
        menu_scope  = ?,
        day_of_week = ?,
        month_name  = ?,
        menu_date   = ?,
        latitude    = COALESCE(?, latitude),
        longitude   = COALESCE(?, longitude),
        image       = COALESCE(?, image)
      WHERE id = ? AND vendor_id = ?
    `;

    const values = [
      name        || null,
      description || null,
      price       ? Number(price) : null,
      cuisine     || null,
      mealType    || null,
      foodType    || null,
      targetScope,
      parsedDayOfWeek,
      parsedMonthName,
      targetDate,
      latitude    ? Number(latitude)  : null,
      longitude   ? Number(longitude) : null,
      imageUrls   ? JSON.stringify(imageUrls) : null,
      menuId,
      vendorId,
    ];

    await db.query(sql, values);

    return res.status(200).json({
      success: true,
      message: "Menu updated successfully",
      saved: {
        menuScope:   targetScope,
        menu_date:   targetDate,
        day_of_week: parsedDayOfWeek,
        month_name:  parsedMonthName,
      },
    });

  } catch (err) {
    console.error("UPDATE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to update menu. Please try again." });
  }
};




/* ────────────────────────────────────────────────────────────
   GET MENU
   GET /vendor/menu
   Returns all menu items for the logged-in vendor
──────────────────────────────────────────────────────────── */
const getMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [rows] = await db.query(
      `SELECT * FROM menu WHERE vendor_id = ? ORDER BY menu_date ASC`,
      [vendorId]
    );

    return res.status(200).json(rows);

  } catch (err) {
    console.error("GET MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch menu" });
  }
};


/* ────────────────────────────────────────────────────────────
   UPDATE MENU
   PUT /vendor/menu/:id
   Re-derives day_of_week and month_name if menu_date changes
──────────────────────────────────────────────────────────── */
// const updateMenu = async (req, res) => {
//   try {
//     const vendorId = req.auth?.id;
//     const menuId   = req.params.id;

//     if (!vendorId) {
//       return res.status(401).json({ message: "Vendor not logged in" });
//     }

//     /* ── Fetch existing record ── */
//     const [rows] = await db.query(
//       "SELECT * FROM menu WHERE id = ? AND vendor_id = ?",
//       [menuId, vendorId]
//     );

//     if (!rows || rows.length === 0) {
//       return res.status(404).json({ message: "Menu item not found" });
//     }

//     const existing = rows[0];

//     /* ── Block edits on today or past dates ── */
//     const today        = new Date(); today.setHours(0, 0, 0, 0);
//     const existingDate = new Date(existing.menu_date); existingDate.setHours(0, 0, 0, 0);

//     if (existingDate <= today) {
//       return res.status(403).json({
//         message: "Cannot edit today's or past menu items",
//       });
//     }

//     const {
//       name,
//       description,
//       price,
//       cuisine,
//       foodType,
//       mealType,
//       menuScope,
//       menu_date,
//       latitude,
//       longitude,
//     } = req.body;

//     /* ── If new date provided, validate it ── */
//     const targetDate = menu_date || existing.menu_date;
//     const submitted  = new Date(targetDate); submitted.setHours(0, 0, 0, 0);

//     if (submitted <= today) {
//       return res.status(403).json({
//         message: "Updated date must also be tomorrow or later",
//       });
//     }

//     /* ── Meal time window check ── */
//     const targetMealType = mealType || existing.meal_type;
//     const check = isMenuEditAllowed(targetMealType);
//     if (!check.allowed) {
//       return res.status(403).json({ message: check.message });
//     }

//     /* ── Re-derive from (possibly new) date ── */
//     const targetScope             = menuScope || existing.menu_scope;
//     const { dayOfWeek, monthName } = deriveDateFields(targetDate);

//     const parsedDayOfWeek = dayOfWeek;
//     const parsedMonthName = targetScope === "Monthly" ? monthName : null;

//     /* ── Optional new images ── */
//     let imageUrls = null;
//     if (req.files && req.files.length > 0) {
//       imageUrls = [];
//       for (const file of req.files) {
//         const result = await cloudinary.uploader.upload(file.path);
//         imageUrls.push(result.secure_url);
//       }
//     }

//     /* ── Update ── */
//     const sql = `
//       UPDATE menu SET
//         name        = COALESCE(?, name),
//         description = COALESCE(?, description),
//         price       = COALESCE(?, price),
//         cuisine     = COALESCE(?, cuisine),
//         meal_type   = COALESCE(?, meal_type),
//         food_type   = COALESCE(?, food_type),
//         menu_scope  = ?,
//         day_of_week = ?,
//         month_name  = ?,
//         menu_date   = ?,
//         latitude    = COALESCE(?, latitude),
//         longitude   = COALESCE(?, longitude),
//         image       = COALESCE(?, image)
//       WHERE id = ? AND vendor_id = ?
//     `;

//     const values = [
//       name        || null,
//       description || null,
//       price       ? Number(price) : null,
//       cuisine     || null,
//       mealType    || null,
//       foodType    || null,
//       targetScope,
//       parsedDayOfWeek,
//       parsedMonthName,
//       targetDate,
//       latitude    ? Number(latitude)  : null,
//       longitude   ? Number(longitude) : null,
//       imageUrls   ? JSON.stringify(imageUrls) : null,
//       menuId,
//       vendorId,
//     ];

//     await db.query(sql, values);

//     return res.status(200).json({
//       success : true,
//       message : "Menu updated successfully",
//       saved   : {
//         menuScope   : targetScope,
//         menu_date   : targetDate,
//         day_of_week : parsedDayOfWeek,
//         month_name  : parsedMonthName,
//       },
//     });

//   } catch (err) {
//     console.error("UPDATE MENU ERROR:", err);
//     return res.status(500).json({ message: "Failed to update menu. Please try again." });
//   }
// };


/* ────────────────────────────────────────────────────────────
   DELETE MENU
   DELETE /vendor/menu/:id
   Blocks deletion of today's or past items
──────────────────────────────────────────────────────────── */
const deleteMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;

    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [rows] = await db.query(
      "SELECT * FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({ message: "Menu item not found" });
    }

    const item  = rows[0];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const itemDate = new Date(item.menu_date); itemDate.setHours(0, 0, 0, 0);

    if (itemDate <= today) {
      return res.status(403).json({
        message: "Cannot delete today's or past menu items",
      });
    }

    await db.query(
      "DELETE FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );

    return res.status(200).json({
      success : true,
      message : "Menu item deleted successfully",
    });

  } catch (err) {
    console.error("DELETE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to delete menu item" });
  }
};


/* ──────────────────────────────────────────────────────────────
   addWeeklyMenu  (bulk — moved out of addMenu, was dead code)
────────────────────────────────────────────────────────────── */
const addWeeklyMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const { weeklyItems } = req.body;

    if (!weeklyItems || weeklyItems.length !== 7) {
      return res.status(400).json({
        message: "Full week menu (all 7 days) required",
      });
    }

    // Derive weekNumber from the first item's date
    const firstDate = weeklyItems[0]?.menu_date;
    if (!firstDate) {
      return res.status(400).json({ message: "menu_date is required for each item" });
    }

    const { weekNumber } = deriveDateFields(firstDate);

    // Delete existing items for this vendor + week (for re-editing)
    await db.query(
      "DELETE FROM menu WHERE vendor_id = ? AND menu_scope = 'Weekly' AND week_number = ?",
      [vendorId, weekNumber]
    );

    const sql = `
      INSERT INTO menu
        (vendor_id, name, description, price, cuisine,
         meal_type, food_type, menu_scope,
         day_of_week, week_number, month_name, menu_date, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Weekly', ?, ?, ?, ?, ?)
    `;

    for (const item of weeklyItems) {
      const { dayOfWeek, weekNumber: wn, monthName } = deriveDateFields(item.menu_date);

      await db.query(sql, [
        vendorId,
        item.name,
        item.description || null,
        item.price,
        item.cuisine     || null,
        item.mealType,
        item.foodType    || "Veg",
        dayOfWeek,   // auto-derived
        wn,          // auto-derived
        monthName,   // auto-derived
        item.menu_date,
        JSON.stringify(item.images || []),
      ]);
    }

    return res.status(201).json({
      success: true,
      message: `Weekly menu for week ${weekNumber} saved successfully`,
      weekNumber,
    });

  } catch (err) {
    console.error("WEEKLY MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to save weekly menu" });
  }
};



/* =================================================
   🔹 GET VENDOR MENU
================================================= */
const getVendorMenu = async (req, res) => {
  try {
    console.log("AUTH 👉", req.auth);

    const vendorId = req.auth?.id;

    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [menu] = await db.query(
      `SELECT * FROM menu WHERE vendor_id = ? ORDER BY id DESC`,
      [vendorId]
    );

    console.log("MENU RESULT 👉", menu);

    return res.json(menu);

  } catch (err) {
    console.error("❌ FETCH MENU ERROR FULL:", err);
    return res.status(500).json({ message: err.message });
  }
};

// [[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]
  
// ]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]


// 987868756656545434

// ================================================================
// PATCH for vendorController.js  →  getVendorOrders function
//
// PROBLEM: MySQL JSON_ARRAYAGG with LEFT JOIN produces [{name:null,...}]
//          when an order has no matching order_items rows.
//          Also: the image column in menu is stored as a JSON array
//          string like '["https://..."]' — the frontend must parse it.
//
// FIX: Wrap JSON_ARRAYAGG with a CASE to return NULL (→ []) when
//      there are no items, and use JSON_ARRAYAGG only on non-null rows.
// ================================================================
const getVendorOrders = async (req, res) => {
  try {
    if (!req.auth || !req.auth.id) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const vendorId = req.auth.id;

    const [rows] = await db.query(
      `
      SELECT
        o.id AS order_id,
        o.user_id,
        o.status AS order_status,
        o.payment_status,
        o.payment_method,
        o.total_amount AS amount,
        COALESCE(o.item_total,0) AS item_total,
        COALESCE(o.delivery_charge,0) AS delivery_charge,
        COALESCE(o.handling_charge,0) AS handling_charge,
        COALESCE(o.gst_amount,0) AS gst_amount,
        o.address,
        o.created_at,
        o.delivery_otp,
        LOWER(o.meal_time) AS meal_type,

        u.name AS user_name,
        u.user_number AS phone,

        oi.quantity AS item_quantity,
        oi.price AS item_price,

        m.name AS item_name,
        m.image AS item_image

      FROM orders o
      LEFT JOIN users u ON u.id = o.user_id
      LEFT JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN menu m ON m.id = oi.menu_id

      WHERE o.vendor_id = ?
      ORDER BY o.created_at DESC
      `,
      [vendorId]
    );

    const orderMap = new Map();

    for (const row of rows) {

      if (!orderMap.has(row.order_id)) {
        orderMap.set(row.order_id, {
          id: row.order_id,
          user_id: row.user_id,
          order_status: row.order_status,
          payment_status: row.payment_status,
          payment_method: row.payment_method,
          amount: Number(row.amount) || 0,
          item_total: Number(row.item_total) || 0,
          delivery_charge: Number(row.delivery_charge) || 0,
          handling_charge: Number(row.handling_charge) || 0,
          gst_amount: Number(row.gst_amount) || 0,
          address: row.address,
          created_at: row.created_at,
          delivery_otp: row.delivery_otp,
          meal_type: row.meal_type,
          user_name: row.user_name,
          phone: row.phone,
          items: []
        });
      }

      /* Add item if exists */
      if (row.item_name) {

        let imageUrl = null;

        if (row.item_image) {
          try {
            const parsed = JSON.parse(row.item_image);
            const first = Array.isArray(parsed) ? parsed[0] : parsed;

            imageUrl = String(first).startsWith("http")
              ? first
              : `https://messatoweb-beryl.vercel.app/${String(first).replace(/^\/+/, "")}`;

          } catch {
            imageUrl = row.item_image;
          }
        }

        orderMap.get(row.order_id).items.push({
          name: row.item_name,
          price: Number(row.item_price) || 0,
          quantity: Number(row.item_quantity) || 0,
          image: imageUrl
        });
      }
    }

    const orders = Array.from(orderMap.values());

    return res.json(orders);

  } catch (err) {
    console.error("❌ GET VENDOR ORDERS ERROR:", err);
    return res.status(500).json({
      message: "Failed to fetch orders",
      error: err.message
    });
  }
};


const generateOtp = () => {
  return Math.floor(1000 + Math.random() * 9000).toString();
};


   /* ===============================
   UPDATE ORDER STATUS (FIXED)
================================ */
/* ===============================
   UPDATE ORDER STATUS (FIXED + ARRIVING ADDED + OTP DISABLED)
================================ */
/* ===============================
   UPDATE ORDER STATUS — FIXED
   
   WHAT WAS WRONG:
   The first normalization block was corrupting the status:
     "Out for Delivery".toLowerCase().replace(/\b\w/g, ...) 
     → "Out_For_Delivery" (wrong, _ treated as word boundary)
   
   FIX: Delete the first normalization block entirely.
   STATUS_MAP lookup via formattedStatus handles everything correctly.
================================ */
const updateOrderStatus = async (req, res) => {
  try {
    console.log("📦 updateOrderStatus called with:", req.body);

    const vendorId = req.auth.id;
    const orderId  = req.params.id;

    let { order_status, reason, payment_type } = req.body; // ✅ removed otp

    const STATUS_MAP = {
      pending:          "Pending",
      accepted:         "Accepted",
      preparing:        "Preparing",
      out_for_delivery: "Out for Delivery",
      arriving:         "Arriving",
      delivered:        "Delivered",
      cancelled:        "Cancelled",
    };

    const STATUS_FLOW = {
      pending:          ["accepted", "cancelled"],
      accepted:         ["preparing", "cancelled"],
      preparing:        ["out_for_delivery"],
      out_for_delivery: ["arriving", "delivered"],
      arriving:         ["delivered"],
    };

    // Convert incoming status to snake_case key (handles spaces + underscores)
    const formattedStatus = order_status
      ?.toLowerCase()
      .trim()
      .replaceAll(" ", "_");

    const nextStatus = STATUS_MAP[formattedStatus];

    if (!nextStatus) {
      console.log("❌ Invalid status received:", order_status, "→", formattedStatus);
      return res.status(400).json({ message: `Invalid status: ${order_status}` });
    }

    /* ── FETCH ORDER ── */
    const [[order]] = await db.query(
      `SELECT status, payment_method, total_amount
       FROM orders 
       WHERE id = ? AND vendor_id = ?`,
      [orderId, vendorId]
    );

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const currentStatus = (order.status || "")
      .toLowerCase()
      .trim()
      .replaceAll(" ", "_");

    console.log("Status flow:", currentStatus, "→", formattedStatus);

    if (
      STATUS_FLOW[currentStatus] &&
      !STATUS_FLOW[currentStatus].includes(formattedStatus)
    ) {
      return res.status(400).json({
        message: `Cannot move from "${order.status}" to "${nextStatus}". Allowed next: ${STATUS_FLOW[currentStatus]?.join(", ")}`,
      });
    }

    /* ── CANCEL VALIDATION ── */
    if (nextStatus === "Cancelled" && !reason) {
      return res.status(400).json({ message: "Cancellation reason required" });
    }

    /* ── DELIVERED: handle COD payment (no OTP check) ── */
    if (nextStatus === "Delivered") {
      if (order.payment_method === "COD") {
        if (!payment_type) {
          return res.status(400).json({ message: "Select payment method (cash / qr)" });
        }
        if (payment_type === "cash") {
          await db.query(`UPDATE orders SET payment_status = 'Paid' WHERE id = ?`, [orderId]);
        }
        if (payment_type === "qr") {
          await db.query(
            `UPDATE orders SET payment_method = 'UPI', payment_status = 'Paid' WHERE id = ?`,
            [orderId]
          );
        }
      }
    }

    /* ── UPDATE ORDER ── */
    await db.query(
      `UPDATE orders SET status = ?, reject_reason = ?, updated_at = NOW() WHERE id = ? AND vendor_id = ?`,
      [nextStatus, reason || null, orderId, vendorId]
    );

    /* ── HANDLE EARNING ── */
    if (nextStatus === "Delivered") {
      const vendorEarning = Number(order.total_amount) * 0.85;
      await db.query(
        `INSERT INTO vendor_wallet_transactions (vendor_id, type, amount, status, reference_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          vendorId,
          order.payment_method === "COD" ? "COD_COMMISSION" : "ONLINE_EARNING",
          vendorEarning,
          "Completed",
          orderId,
        ]
      );
    }

    /* ── SOCKET EMIT ── */
    req.io.to(`order_${orderId}`).emit("orderStatusUpdated", { orderId, status: nextStatus });

    return res.json({ success: true, message: "Order status updated", newStatus: nextStatus });

  } catch (err) {
    console.error("❌ UPDATE ORDER STATUS ERROR:", err);
    return res.status(500).json({ message: "Failed to update order status", error: err.message });
  }
};



//     res.json({ message: "Order status updated successfully" });
//   } catch (err) {
//     console.error("❌ UPDATE ORDER STATUS ERROR:", err);
//     res.status(500).json({ message: "Failed to update order status" });

//   }

//      const generateOtp = () =>
//   Math.floor(1000 + Math.random() * 9000).toString();


// };




/* ===============================
   DELETE ORDER
================================ */
const deleteOrder = async (req, res) => {
  const { id } = req.params;

  await db.query("DELETE FROM orders WHERE id = ?", [id]);

  res.json({ message: "Order deleted" });
};

const cleanObject = (obj) => {
  return Object.fromEntries(
    Object.entries(obj).filter(([_, v]) => v !== undefined)
  );
};

const saveVendorProfile = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Unauthorized" });
 
    /* ── 1. Get current vendor status ── */
    const [[vendor]] = await db.query(
      "SELECT status FROM vendors WHERE vendor_id = ?",
      [vendorId]
    );
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });
 
    const isAlreadyApproved = vendor.status === "approved";
 
    /* ── 2. Parse body ── */
    const {
      shopName, ownerName, email, mobile,
      experience, description, fullAddress,
      location: detectedLocation,
      town, radius,
      pureVeg, jainFood, satvik, specialDiet,
      cuisine, onionGarlic, operatingDays,
      fssaiNumber,
      accountHolder, bankName, accountNumber, ifsc, branch,
      latitude, longitude, city, area, mealType,
    } = req.body;
 
    let parsedMealType = null;
    try { parsedMealType = mealType ? JSON.parse(mealType) : null; }
    catch { parsedMealType = null; }
 
    const location = detectedLocation || fullAddress || null;
 
    /* ── 3. Files ── */
    const files       = req.files || {};
    const profileImage = files?.profileImage?.[0]?.path || null;
    const fssaiCert   = files?.fssaiCert?.[0]?.path    || null;
    const gstCert     = files?.gstCert?.[0]?.path      || null;
    const shopAct     = files?.shopAct?.[0]?.path      || null;
    const aadhaarDoc  = files?.aadhaarDoc?.[0]?.path   || null;
    const panDoc      = files?.panDoc?.[0]?.path       || null;
 
    /* ── 4. Build profile data — remove undefined keys ── */
    let profileData = {
      vendor_id:    vendorId,
      shop_name:    shopName    || null,
      owner_name:   ownerName   || null,
      email:        email       || null,
      mobile:       mobile      || null,
      experience:   experience  || null,
      description:  description || null,
      profile_image: profileImage,
      location,
      town:          town   || null,
      service_radius: radius || null,
      latitude:      latitude  ? Number(latitude)  : null,
      longitude:     longitude ? Number(longitude) : null,
      pure_veg:      pureVeg    === "true" || pureVeg    === true,
      jain_food:     jainFood   === "true" || jainFood   === true,
      satvik:        satvik     === "true" || satvik     === true,
      special_diet:  specialDiet=== "true" || specialDiet=== true,
      meal_type:     parsedMealType ? JSON.stringify(parsedMealType) : null,
      cuisine:       cuisine      || null,
      onion_garlic:  onionGarlic  || null,
      operating_days: operatingDays || null,
      fssai_number:  fssaiNumber  || null,
      fssai_certificate: fssaiCert,
      gst_certificate:   gstCert,
      shop_act_license:  shopAct,
      aadhaar_doc:   aadhaarDoc,
      pan_doc:       panDoc,
      account_holder:  accountHolder || null,
      bank_name:       bankName      || null,
      account_number:  accountNumber || null,
      ifsc_code:       ifsc          || null,
      branch_name:     branch        || null,
    };
 
    // Remove undefined values (keep nulls — they're intentional)
    profileData = Object.fromEntries(
      Object.entries(profileData).filter(([, v]) => v !== undefined)
    );
 
    /* ── 5. Upsert vendor_profiles ── */
    await db.query(
      `INSERT INTO vendor_profiles SET ?
       ON DUPLICATE KEY UPDATE ?`,
      [profileData, profileData]
    );
 
    /* ── 6. Update main vendors table ── */
    await db.query(
      `UPDATE vendors SET
        latitude  = ?,
        longitude = ?,
        location  = ?,
        city      = ?,
        area      = ?
       WHERE vendor_id = ?`,
      [
        latitude  ? Number(latitude)  : null,
        longitude ? Number(longitude) : null,
        location,
        city || null,
        area || null,
        vendorId,
      ]
    );
 
    /* ── 7. Status logic ────────────────────────────────
    
       APPROVED vendor  → keep status = 'approved'
                          changes visible immediately
                          admin can see the update in their panel
                          but NO re-approval needed
    
       NEW / REJECTED vendor → set status = 'pending'
                               triggers admin approval flow
    ──────────────────────────────────────────────────── */
    if (!isAlreadyApproved) {
      await db.query(
        `UPDATE vendors
         SET status = 'pending', reject_reason = NULL
         WHERE vendor_id = ?`,
        [vendorId]
      );
    }
    // If already approved — do nothing to status, vendor stays live
 
    return res.json({
      success: true,
      requiresApproval: !isAlreadyApproved,
      message: isAlreadyApproved
        ? "Profile updated successfully."
        : "Profile submitted. Waiting for admin approval.",
    });
 
  } catch (err) {
    console.error("❌ SAVE VENDOR PROFILE ERROR:", err);
    return res.status(500).json({ message: err.message });
  }
};
 






/* =================================================
   📊 GET VENDOR REPORTS
================================================= */
const getVendorReports = async (req, res) => {
  try {
    const vendorId = req.auth.id;

    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    /* ======================
       TOTAL REVENUE
    ====================== */
    const [[revenueRow]] = await db.query(
      `
      SELECT COALESCE(SUM(total_amount),0) as revenue
      FROM orders
      WHERE vendor_id = ?
      AND status = 'Delivered'
      `,
      [vendorId]
    );

    /* ======================
       TOTAL ORDERS
    ====================== */
    const [[totalRow]] = await db.query(
      `SELECT COUNT(*) as totalOrders
       FROM orders
       WHERE vendor_id = ?`,
      [vendorId]
    );

    /* ======================
       PENDING ORDERS
    ====================== */
    const [[pendingRow]] = await db.query(
      `SELECT COUNT(*) as pendingOrders
       FROM orders
       WHERE vendor_id = ?
       AND status = 'Pending'`,
      [vendorId]
    );

    /* ======================
       COMPLETED ORDERS
    ====================== */
    const [[completedRow]] = await db.query(
      `SELECT COUNT(*) as completedOrders
       FROM orders
       WHERE vendor_id = ?
       AND status = 'Delivered'`,
      [vendorId]
    );

    /* ======================
       RECENT ORDERS
    ====================== */
    const [recentOrders] = await db.query(
      `
      SELECT
        o.id,
        u.name AS customer,
        o.status,
        o.total_amount AS amount
      FROM orders o
      LEFT JOIN users u ON u.id = o.user_id
      WHERE o.vendor_id = ?
      ORDER BY o.created_at DESC
      LIMIT 5
      `,
      [vendorId]
    );

    res.json({
      revenue: revenueRow.revenue || 0,
      totalOrders: totalRow.totalOrders || 0,
      pendingOrders: pendingRow.pendingOrders || 0,
      completedOrders: completedRow.completedOrders || 0,
      recentOrders: recentOrders || [],
    });

  } catch (err) {
    console.error("❌ GET VENDOR REPORTS ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor reports" });
  }
};



//  jhjhrjhghehehjheh

/* =================================================
   💰 GET VENDOR PAYMENTS (ACCORDING TO YOUR TABLE)
================================================= */
const getVendorPayments = async (req, res) => {
  try {
    const vendorId = req.auth.id;


    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [payments] = await db.query(
      `
      SELECT
        payment_id,
        order_id,
       customer_name,
        amount,
        vendor_earning,
        payment_method,
        payment_mode,
        payment_status,
        delivery_status,
        txn_id,
        address,
        DATE_FORMAT(paid_at, '%d %b %Y, %h:%i %p') AS paidAt,
        DATE_FORMAT(order_time, '%d %b %Y, %h:%i %p') AS orderTime
      FROM payments
      WHERE vendor_id = ?
      ORDER BY created_at DESC
      `,
      [vendorId]
    );

    res.json(payments);
  } catch (err) {
    console.error("❌ GET PAYMENTS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch payments" });
  }
};
const getVendorEarningsDashboard = async (req, res) => {
  const vendorId = req.auth.id;

  const [[total]] = await db.query(`
    SELECT SUM(vendor_earning) totalEarned
    FROM orders
    WHERE vendor_id=? AND status='Delivered'
  `,[vendorId]);

  const [recentOrders] = await db.query(`
    SELECT id, total_amount, status, created_at
    FROM orders
    WHERE vendor_id=?
    ORDER BY created_at DESC
    LIMIT 5
  `,[vendorId]);

  const [weekly] = await db.query(`
    SELECT WEEK(created_at) week,
    SUM(vendor_earning) amount
    FROM orders
    WHERE vendor_id=? AND status='Delivered'
    GROUP BY week
  `,[vendorId]);

  res.json({
    totalEarned: total.totalEarned || 0,
    recentOrders,
    weekly
  });
};
const getVendorOrderDetails = async (req, res) => {
  try {

    const vendorId = req.auth.id;
    const orderId = req.params.id;

    const [orders] = await db.query(
      `
      SELECT
        o.id,
        o.status,
        o.payment_status,
        o.payment_method,
        o.total_amount,
        o.item_total,
        o.delivery_charge,
        o.handling_charge,
        o.gst_amount,
        o.address,
        o.created_at,
        u.name AS user_name,
        u.user_number AS phone
      FROM orders o
      LEFT JOIN users u ON u.id = o.user_id
      WHERE o.id = ? AND o.vendor_id = ?
      `,
      [orderId, vendorId]
    );

    if (!orders.length) {
      return res.status(404).json({ message: "Order not found" });
    }

    const [items] = await db.query(
      `
      SELECT
        oi.quantity,
        oi.price,
        m.name,
        m.image
      FROM order_items oi
      LEFT JOIN menu m ON m.id = oi.menu_id
      WHERE oi.order_id = ?
      `,
      [orderId]
    );

    const order = orders[0];

    /* format items like user API */
    order.items = items.map(item => {

      let images = [];

      if (item.image) {
        try {
          let imageUrl = null;

if (row.item_image) {
  try {
    const parsed = JSON.parse(row.item_image);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    imageUrl = String(first);
  } catch {
    imageUrl = String(row.item_image);
  }

  if (!imageUrl.startsWith("http")) {
    imageUrl =
      `https://messatoweb-beryl.vercel.app/${imageUrl.replace(/^\/+/, "")}`;
  }
}
          images = Array.isArray(parsed) ? parsed : [item.image];
        } catch {
          images = item.image.includes(",")
            ? item.image.split(",")
            : [item.image];
        }
      }

      images = images.map(img =>
        img.startsWith("http")
          ? img
          : `https://messatoweb-beryl.vercel.app/${img.replace(/^\/+/, "")}`
      );

      return {
        ...item,
        image: images[0] || null,
        images
      };
    });

    res.json(order);

  } catch (err) {

    console.error("Vendor order details error:", err);

    res.status(500).json({
      message: "Failed to fetch order details"
    });

  }
};
// ── To be called inside your "mark as delivered" handler ──

const markOrderDelivered = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId  = req.params.id || req.body.orderId;

    // 1. Fetch the order
    const order = await orderModel.getOrderById(orderId);

    if (!order)
      return res.status(404).json({ message: "Order not found" });
    if (order.vendor_id !== vendorId)
      return res.status(403).json({ message: "Not your order" });
    if (order.status === "Delivered")
      return res.status(400).json({ message: "Already delivered" });

    // 2. Calculate the split
    const COMMISSION_PCT  = 10;
    const totalAmount     = Number(order.total_amount);
    const adminCommission = parseFloat((totalAmount * COMMISSION_PCT / 100).toFixed(2));
    const vendorEarning   = parseFloat((totalAmount - adminCommission).toFixed(2));

    // 3. Update the order row
    await db.query(
      `UPDATE orders
       SET status               = 'Delivered',
           vendor_earning       = ?,
           admin_commission     = ?,
           commission_percentage = ?,
           delivered_at         = NOW(),
           cod_commission_status = ?
       WHERE id = ? AND vendor_id = ?`,
      [
        vendorEarning,
        adminCommission,
        COMMISSION_PCT,
        order.payment_method === "COD" ? "Pending" : "NA",
        orderId,
        vendorId,
      ]
    );

    // 4. Insert the wallet transaction — THIS IS WHAT WAS MISSING
    const isCOD = order.payment_method === "COD";

    if (isCOD) {
      // Vendor collected full cash physically.
      // Log 90% as their earning, but flag 10% as commission due to admin.
      await walletModel.insertTransaction({
        vendor_id: vendorId,
        order_id:  orderId,
        type:      "COD_COMMISSION",
        amount:    adminCommission,
        credit:    vendorEarning,        // vendor's 90% (held in cash)
        debit:     0,                    // nothing debited yet — pending deposit
        status:    "Completed",
        settlement_status: "Pending",   // shows up in COD tab until deposited
        notes:     `COD order #${orderId} — ₹${adminCommission} commission due`,
        source:    "SYSTEM",
      });
    } else {
      // Online payment — vendor earning goes straight to available balance
      await walletModel.insertTransaction({
        vendor_id: vendorId,
        order_id:  orderId,
        type:      "ONLINE_EARNING",
        amount:    vendorEarning,
        credit:    vendorEarning,
        debit:     0,
        status:    "Completed",
        notes:     `Online order #${orderId} — ₹${vendorEarning} earned`,
        source:    "SYSTEM",
      });
    }

    res.json({ success: true, message: "Order marked as delivered", vendorEarning, adminCommission });

  } catch (err) {
    console.error("MARK DELIVERED ERROR:", err);
    res.status(500).json({ message: "Failed to update order status" });
  }
};

const rescheduleMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;
 
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }
 
    const { menu_date, day_of_week, month_name } = req.body;
 
    /* ── 1. New date must be provided ── */
    if (!menu_date) {
      return res.status(400).json({ message: "New menu_date is required" });
    }
 
    /* ── 2. New date must be tomorrow or later (IST) ── */
    // Use IST-aware comparison to avoid UTC offset bugs
    const nowIST = new Date(
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
    );
    nowIST.setHours(0, 0, 0, 0);
 
    const newDate = new Date(menu_date);
    newDate.setHours(0, 0, 0, 0);
 
    if (newDate <= nowIST) {
      return res.status(400).json({
        message: "New date must be tomorrow or later",
      });
    }
 
    /* ── 3. Verify item belongs to this vendor ── */
    const [rows] = await db.query(
      "SELECT id, menu_scope FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );
 
    if (!rows?.length) {
      return res.status(404).json({ message: "Menu item not found" });
    }
 
    /* ── 4. Auto-derive fields if not provided ── */
    const targetDate = menu_date;
    const d = new Date(targetDate);
 
    const parsedDayOfWeek = day_of_week ||
      d.toLocaleString("en-US", { weekday: "long" });
 
    const scope = rows[0].menu_scope;
    const parsedMonthName = scope === "Monthly"
      ? (month_name || d.toLocaleString("en-US", { month: "long" }))
      : null;
 
    /* ── 5. Update ONLY the date fields ── */
    await db.query(
      `UPDATE menu
       SET menu_date   = ?,
           day_of_week = ?,
           month_name  = ?,
           updated_at  = NOW()
       WHERE id = ? AND vendor_id = ?`,
      [targetDate, parsedDayOfWeek, parsedMonthName, menuId, vendorId]
    );
 
    return res.status(200).json({
      success:     true,
      message:     `Menu rescheduled to ${targetDate}`,
      menu_date:   targetDate,
      day_of_week: parsedDayOfWeek,
      month_name:  parsedMonthName,
    });
 
  } catch (err) {
    console.error("RESCHEDULE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to reschedule menu item" });
  }
};
module.exports = {
  vendorSignup,
  vendorLogin,
  vendorDashboard,
  addMenu,
  getMenu,
  getVendorMenu,
  deleteMenu,
  getVendorOrders,
  updateOrderStatus,
  deleteOrder,
  updateMenu,
  saveVendorProfile,
  getVendorReports,
  getVendorPayments,
  getVendorEarningsDashboard,
  getVendorOrderDetails,
  markOrderDelivered,
  rescheduleMenu 
};
