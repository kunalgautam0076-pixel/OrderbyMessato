const Vendor = require("../models/vendorModel");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const cloudinary = require("../config/cloudinary");
const { getIO } = require("../socket"); // adjust path if needed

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
const addMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const {
      name,
      description,
      price,
      cuisine,
      foodType,
      mealType,
      menuScope,
      menu_date,
      latitude,
      longitude,
    } = req.body;

    /* ── 1. Required field validation ── */
    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Food name is required" });
    }
    if (!mealType) {
      return res.status(400).json({ message: "Meal type is required" });
    }
    if (!menuScope || !["Daily", "Weekly", "Monthly"].includes(menuScope)) {
      return res.status(400).json({ message: "Scope must be Daily, Weekly, or Monthly" });
    }
    if (!menu_date) {
      return res.status(400).json({ message: "Menu date is required" });
    }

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
    if (!check.allowed) {
      return res.status(403).json({ message: check.message });
    }

    /* ── 4. Image upload ── */
    let imageUrls = [];
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const result = await cloudinary.uploader.upload(file.path);
        imageUrls.push(result.secure_url);
      }
    }
    if (imageUrls.length === 0) {
      return res.status(400).json({ message: "At least one image is required" });
    }

    /* ── 5. Auto-derive day_of_week and month_name from menu_date ── */
    const { dayOfWeek, monthName } = deriveDateFields(menu_date);

    //  Daily  → save dayOfWeek, no monthName
    //  Weekly → save dayOfWeek, no monthName  (week is already identified by menu_date)
    //  Monthly→ save dayOfWeek + monthName
    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = menuScope === "Monthly" ? monthName : null;

    /* ── 6. Insert into DB ── */
    const sql = `
      INSERT INTO menu
        (vendor_id,
         name, description, price, cuisine,
         meal_type, food_type, menu_scope,
         day_of_week, month_name, menu_date,
         latitude, longitude, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      vendorId,
      name.trim(),
      description   || null,
      price         ? Number(price) : null,
      cuisine       || null,
      mealType,
      foodType      || "Veg",
      menuScope,
      parsedDayOfWeek,          // always saved — "Monday", "Tuesday" etc
      parsedMonthName,          // only for Monthly scope — "March" etc
      menu_date,                // always saved — "2025-03-10"
      latitude      ? Number(latitude)  : null,
      longitude     ? Number(longitude) : null,
      JSON.stringify(imageUrls),
    ];

    // Safety check — must be 14 values for 14 columns
    console.log("INSERT VALUES COUNT:", values.length); // must be 14

    await db.query(sql, values);

    return res.status(201).json({
      success : true,
      message : "Menu added successfully",
      saved   : {
        menuScope,
        menu_date,
        day_of_week : parsedDayOfWeek,
        month_name  : parsedMonthName,
      },
    });

  } catch (err) {
    console.error("ADD MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to add menu. Please try again." });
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
const updateMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;

    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    /* ── Fetch existing record ── */
    const [rows] = await db.query(
      "SELECT * FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({ message: "Menu item not found" });
    }

    const existing = rows[0];

    /* ── Block edits on today or past dates ── */
    const today        = new Date(); today.setHours(0, 0, 0, 0);
    const existingDate = new Date(existing.menu_date); existingDate.setHours(0, 0, 0, 0);

    if (existingDate <= today) {
      return res.status(403).json({
        message: "Cannot edit today's or past menu items",
      });
    }

    const {
      name,
      description,
      price,
      cuisine,
      foodType,
      mealType,
      menuScope,
      menu_date,
      latitude,
      longitude,
    } = req.body;

    /* ── If new date provided, validate it ── */
    const targetDate = menu_date || existing.menu_date;
    const submitted  = new Date(targetDate); submitted.setHours(0, 0, 0, 0);

    if (submitted <= today) {
      return res.status(403).json({
        message: "Updated date must also be tomorrow or later",
      });
    }

    /* ── Meal time window check ── */
    const targetMealType = mealType || existing.meal_type;
    const check = isMenuEditAllowed(targetMealType);
    if (!check.allowed) {
      return res.status(403).json({ message: check.message });
    }

    /* ── Re-derive from (possibly new) date ── */
    const targetScope             = menuScope || existing.menu_scope;
    const { dayOfWeek, monthName } = deriveDateFields(targetDate);

    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = targetScope === "Monthly" ? monthName : null;

    /* ── Optional new images ── */
    let imageUrls = null;
    if (req.files && req.files.length > 0) {
      imageUrls = [];
      for (const file of req.files) {
        const result = await cloudinary.uploader.upload(file.path);
        imageUrls.push(result.secure_url);
      }
    }

    /* ── Update ── */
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
      success : true,
      message : "Menu updated successfully",
      saved   : {
        menuScope   : targetScope,
        menu_date   : targetDate,
        day_of_week : parsedDayOfWeek,
        month_name  : parsedMonthName,
      },
    });

  } catch (err) {
    console.error("UPDATE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to update menu. Please try again." });
  }
};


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

/* ================================================================
   getVendorOrders — COMPLETE REWRITE
   
   Strategy: When card is clicked, fetch full order details 
   from getVendorOrderDetails endpoint which WORKS perfectly.
   This avoids all JOIN/aggregation issues entirely.
================================================================ */

const getVendorOrders = async (req, res) => {
  try {
    if (!req.auth || !req.auth.id) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const vendorId = req.auth.id;

    /* ── STEP 1: Fetch all orders (no JOIN, no aggregation) ── */
    const [orders] = await db.query(
      `
      SELECT
        o.id,
        o.user_id,
        o.status              AS order_status,
        o.payment_status,
        o.payment_method,
        o.total_amount        AS amount,
        o.item_total,
        o.delivery_charge,
        o.handling_charge,
        o.gst_amount,
        o.address,
        o.created_at,
        o.delivery_otp,
        o.meal_time           AS meal_type,
        u.name                AS user_name,
        u.user_number         AS phone
      FROM orders o
      LEFT JOIN users u ON u.id = o.user_id
      WHERE o.vendor_id = ?
      ORDER BY o.created_at DESC
      `,
      [vendorId]
    );

    /* ── STEP 2: Fetch items for each order separately ── */
    const formatted = await Promise.all(
      orders.map(async (order) => {

        const [itemRows] = await db.query(
          `
          SELECT
            oi.id        AS order_item_id,
            oi.quantity,
            oi.price,
            m.id         AS menu_id,
            m.name,
            m.image
          FROM order_items oi
          LEFT JOIN menu m ON m.id = oi.menu_id
          WHERE oi.order_id = ?
          `,
          [order.id]
        );

        const items = itemRows.map(item => {
          let imageUrl = null;

          if (item.image) {
            try {
              const parsed = JSON.parse(item.image);
              const first  = Array.isArray(parsed) ? parsed[0] : item.image;
              imageUrl = first.startsWith("http")
                ? first
                : `https://messatoweb-beryl.vercel.app/${first.replace(/^\/+/, "")}`;
            } catch {
              imageUrl = item.image.startsWith("http")
                ? item.image
                : `https://messatoweb-beryl.vercel.app/${item.image.replace(/^\/+/, "")}`;
            }
          }

          return {
            name:          item.name,
            price:         Number(item.price)    || 0,
            quantity:      Number(item.quantity) || 0,
            image:         imageUrl,
          };
        });

        return {
          id:              order.id,
          user_id:         order.user_id,
          order_status:    order.order_status,
          payment_status:  order.payment_status,
          payment_method:  order.payment_method,
          amount:          Number(order.amount)          || 0,
          item_total:      Number(order.item_total)      || 0,
          delivery_charge: Number(order.delivery_charge) || 0,
          handling_charge: Number(order.handling_charge) || 0,
          gst_amount:      Number(order.gst_amount)      || 0,
          address:         order.address,
          created_at:      order.created_at,
          delivery_otp:    order.delivery_otp,
          meal_type:       order.meal_type,
          user_name:       order.user_name,
          phone:           order.phone,
          items,
        };
      })
    );

    return res.json(formatted);

  } catch (err) {
    console.error("❌ GET VENDOR ORDERS ERROR:", err);
    return res.status(500).json({
      message: "Failed to fetch orders",
      error: err.message,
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

    // ✅ FIX: Removed the broken first normalization block that was here.
    // It was doing .replace(/\b\w/g, ...) which treated underscore as word boundary,
    // turning "out_for_delivery" → "Out_For_Delivery" (not a valid STATUS_MAP key).

    let { order_status, reason, otp, payment_type } = req.body;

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
      `SELECT status, payment_method, total_amount, delivery_otp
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

    /* ── GENERATE OTP ── */
    if (nextStatus === "Out for Delivery") {
      const otpCode = Math.floor(1000 + Math.random() * 9000);
      await db.query(`UPDATE orders SET delivery_otp = ? WHERE id = ?`, [otpCode, orderId]);
      console.log("📲 Delivery OTP:", otpCode);
    }

    /* ── VERIFY OTP ── */
    if (nextStatus === "Delivered") {
      if (!otp) {
        return res.status(400).json({ message: "Delivery OTP required" });
      }
      if (String(order.delivery_otp) !== String(otp)) {
        return res.status(400).json({ message: "Invalid OTP" });
      }

      await db.query(`UPDATE orders SET otp_verified = 1 WHERE id = ?`, [orderId]);

      /* COD payment handling */
      if (order.payment_method === "COD") {
        if (!payment_type) {
          return res.status(400).json({ message: "Select payment method (cash / qr)" });
        }
        if (payment_type === "cash") {
          await db.query(`UPDATE orders SET payment_status = 'Paid' WHERE id = ?`, [orderId]);
        }
        if (payment_type === "qr") {
          await db.query(`UPDATE orders SET payment_method = 'UPI', payment_status = 'Paid' WHERE id = ?`, [orderId]);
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
        `INSERT INTO vendor_wallet_transactions (vendor_id, type, amount, status, reference_id) VALUES (?, ?, ?, ?, ?)`,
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
const io = getIO();
if (io) {
  io.to(`order_${orderId}`).emit("orderStatusUpdated", { orderId, status: nextStatus });
  io.emit("orderStatusUpdated", { orderId, status: nextStatus }); // also broadcast to vendor dashboard
}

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

    if (!vendorId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    console.log("BODY 👉", req.body);
    console.log("LAT LNG 👉", req.body.latitude, req.body.longitude);

    const {
      shopName,
      ownerName,
      email,
      mobile,
      experience,
      description,
      fullAddress,
      location: detectedLocation,
      town,
      radius,
      pureVeg,
      jainFood,
      satvik,
      specialDiet,
      cuisine,
      onionGarlic,
      operatingDays,
      fssaiNumber,
      accountHolder,
      bankName,
      accountNumber,
      ifsc,
      branch,
      latitude,
      longitude,
      city,
      area,
      mealType
    } = req.body;

    /* ✅ PARSE MEAL TYPE */
    let parsedMealType = null;
    try {
      parsedMealType = mealType ? JSON.parse(mealType) : null;
    } catch {
      parsedMealType = null;
    }

    const location = detectedLocation || fullAddress || null;

    /* ================= FILES ================= */
    const files = req.files || {};

    const profileImage = files?.profileImage?.[0]?.path || null;
    const fssaiCert   = files?.fssaiCert?.[0]?.path || null;
    const gstCert     = files?.gstCert?.[0]?.path || null;
    const shopAct     = files?.shopAct?.[0]?.path || null;
    const aadhaarDoc  = files?.aadhaarDoc?.[0]?.path || null;
    const panDoc      = files?.panDoc?.[0]?.path || null;

    /* ================= PROFILE DATA ================= */
    let profileData = {
      vendor_id: vendorId,

      shop_name: shopName || null,
      owner_name: ownerName || null,
      email: email || null,
      mobile: mobile || null,
      experience: experience || null,
      description: description || null,

      profile_image: profileImage,

      location,
      town: town || null,
      service_radius: radius || null,

      /* ✅ SAVE LAT LNG IN PROFILE TABLE */
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,

      pure_veg: pureVeg === "true" || pureVeg === true,
      jain_food: jainFood === "true" || jainFood === true,
      satvik: satvik === "true" || satvik === true,
      special_diet: specialDiet === "true" || specialDiet === true,

      meal_type: parsedMealType
        ? JSON.stringify(parsedMealType)
        : null,

      cuisine: cuisine || null,
      onion_garlic: onionGarlic || null,
      operating_days: operatingDays || null,

      fssai_number: fssaiNumber || null,
      fssai_certificate: fssaiCert,
      gst_certificate: gstCert,
      shop_act_license: shopAct,

      aadhaar_doc: aadhaarDoc,
      pan_doc: panDoc,

      account_holder: accountHolder || null,
      bank_name: bankName || null,
      account_number: accountNumber || null,
      ifsc_code: ifsc || null,
      branch_name: branch || null,
    };

    /* ✅ REMOVE ONLY UNDEFINED (NOT NULL) */
    profileData = Object.fromEntries(
      Object.entries(profileData).filter(([_, v]) => v !== undefined)
    );

    /* ================= INSERT / UPDATE PROFILE ================= */
    await db.query(
      `INSERT INTO vendor_profiles SET ?
       ON DUPLICATE KEY UPDATE ?`,
      [profileData, profileData]
    );

    /* ================= UPDATE MAIN VENDOR TABLE ================= */
    await db.query(
      `UPDATE vendors SET
        latitude = ?,
        longitude = ?,
        location = ?,
        city = ?,
        area = ?
       WHERE vendor_id = ?`,
      [
        latitude ? Number(latitude) : null,
        longitude ? Number(longitude) : null,
        location,
        city || null,
        area || null,
        vendorId
      ]
    );

    /* ================= RESET STATUS ================= */
    await db.query(
      `UPDATE vendors
       SET status = 'pending',
           reject_reason = NULL
       WHERE vendor_id = ?`,
      [vendorId]
    );

    res.json({
      success: true,
      message:
        "Profile submitted successfully. Waiting for admin approval.",
    });

  } catch (err) {
    console.error("❌ SAVE VENDOR PROFILE ERROR:", err);
    res.status(500).json({ message: err.message });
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
          const parsed = JSON.parse(item.image);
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



module.exports = {
  vendorSignup,
  vendorLogin,
  vendorDashboard,
  addMenu,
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

};
