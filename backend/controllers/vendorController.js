/* ══════════════════════════════════════════════════════════════
   vendorController.js  —  FIXED VERSION
   
   FIXES APPLIED:
   1. DATE BUG: deriveDateFields() used new Date("YYYY-MM-DD") which
      parses as UTC midnight → shows previous day in IST.
      FIX: append "T00:00:00" (local) before parsing.

   2. DATE COMPARISON BUG: addMenu/updateMenu/rescheduleMenu compared
      dates using new Date(menu_date) which again shifts to UTC.
      FIX: compare plain YYYY-MM-DD strings directly.

   3. MISSING ROUTE: POST /vendor/menu was not exported/used properly.
      addMenu is the correct function — exported and routed.

   4. tiffin_items: added to INSERT and UPDATE in addMenu/updateMenu.

   5. rescheduleMenu: date comparison fixed.

   6. getVendorOrderDetails: had a reference to undefined variable `row`
      inside the items.map — fixed.
══════════════════════════════════════════════════════════════ */

const Vendor = require("../models/vendorModel");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const cloudinary = require("../config/cloudinary");

/* ──────────────────────────────────────────────────────────────
   SAFE LOCAL DATE HELPER
   new Date("2026-03-21")        → UTC midnight → IST = Mar 20 ❌
   new Date("2026-03-21T00:00:00") → local midnight → IST = Mar 21 ✅
────────────────────────────────────────────────────────────── */
const localDate = (dateStr) => new Date(dateStr + "T00:00:00");

/* ──────────────────────────────────────────────────────────────
   GET TODAY AS YYYY-MM-DD (local, not UTC)
────────────────────────────────────────────────────────────── */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* ──────────────────────────────────────────────────────────────
   deriveDateFields — FIXED
   Was: new Date(dateStr)         → UTC parse → wrong day in IST
   Now: new Date(dateStr + "T00:00:00") → local parse → correct ✅
────────────────────────────────────────────────────────────── */
const deriveDateFields = (dateStr) => {
  const d = localDate(dateStr); // ✅ local, not UTC
  return {
    dayOfWeek: d.toLocaleString("en-US", { weekday: "long" }), // "Monday"
    monthName: d.toLocaleString("en-US", { month: "long" }),   // "March"
  };
};

/* ──────────────────────────────────────────────────────────────
   VALIDATE menu_date:
   - Must be YYYY-MM-DD string
   - Must be tomorrow or later (plain string comparison, no UTC shift)
────────────────────────────────────────────────────────────── */
const validateMenuDate = (menu_date) => {
  if (!menu_date) return { valid: false, message: "Menu date is required" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(menu_date)) {
    return { valid: false, message: "Date must be in YYYY-MM-DD format" };
  }
  // ✅ Plain string comparison — no Date objects, no UTC shift
  if (menu_date <= todayStr()) {
    return {
      valid: false,
      message: "Menu date must be at least tomorrow. You cannot add menu for today or past dates.",
    };
  }
  return { valid: true };
};

// ================= IST TIME FUNCTION =================
const getISTHour = () => {
  const now = new Date();
  const istTime = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  return istTime.getHours();
};

// ================= MENU TIME VALIDATION =================
const isMenuEditAllowed = (mealType) => {
  // Currently all times allowed — uncomment rules as needed
  return { allowed: true };
};

/* ══════════════════════════════════════════════════════════════
   AUTH
══════════════════════════════════════════════════════════════ */

const vendorSignup = async (req, res) => {
  try {
    const { shopName, ownerName, email, phone, location, password } = req.body;
    if (!shopName || !ownerName || !email || !phone || !location || !password) {
      return res.status(400).json({ message: "All fields required" });
    }
    await Vendor.createVendor({
      shopName, ownerName,
      email: email.trim().toLowerCase(),
      phone, location, password,
    });
    return res.status(201).json({ success: true, message: "Vendor registered successfully" });
  } catch (err) {
    if (err.code === "VENDOR_EXISTS") {
      return res.status(400).json({ success: false, message: "Vendor already exists with this email" });
    }
    console.error("❌ VENDOR SIGNUP ERROR:", err);
    return res.status(500).json({ message: "Signup failed" });
  }
};

const vendorLogin = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password required" });

    const vendor = await Vendor.findVendorByEmail(email);
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const isMatch = await bcrypt.compare(password, vendor.password);
    if (!isMatch) return res.status(401).json({ message: "Invalid password" });

    const token = jwt.sign(
      { id: vendor.vendor_id, role: "vendor" },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES }
    );

    res.json({
      success: true,
      token,
      vendor: {
        id:            vendor.vendor_id,
        shopName:      vendor.shop_name,
        status:        vendor.status,
        reject_reason: vendor.reject_reason,
      },
    });
  } catch (err) {
    console.error("❌ VENDOR LOGIN ERROR:", err);
    res.status(500).json({ message: "Login failed" });
  }
};

/* ══════════════════════════════════════════════════════════════
   DASHBOARD
══════════════════════════════════════════════════════════════ */
const vendorDashboard = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const [totalRows] = await db.query(
      `SELECT COUNT(*) as totalOrders FROM orders WHERE vendor_id = ?`, [vendorId]
    );
    const [statusRows] = await db.query(
      `SELECT status, COUNT(*) as count FROM orders WHERE vendor_id = ? GROUP BY status`, [vendorId]
    );
    const orderStatus = {};
    let delivered = 0, pending = 0;
    statusRows.forEach((row) => {
      orderStatus[row.status] = row.count;
      if (row.status.toLowerCase() === "delivered") delivered = row.count;
      if (row.status.toLowerCase() === "pending")   pending   = row.count;
    });

    const [revenueRows] = await db.query(
      `SELECT COALESCE(SUM(total_amount),0) as revenue FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );
    const [dateRows] = await db.query(
      `SELECT DATE(created_at) as day, COUNT(*) as orders FROM orders WHERE vendor_id = ? GROUP BY DATE(created_at) ORDER BY day ASC`,
      [vendorId]
    );
    const ordersByTime = {};
    dateRows.forEach((row) => {
      const label = new Date(row.day).toLocaleDateString("en-IN", { day:"2-digit", month:"short" });
      ordersByTime[label] = row.orders;
    });

    const [monthlyRows] = await db.query(
      `SELECT DATE_FORMAT(created_at,'%Y-%m') as month_key, DATE_FORMAT(created_at,'%b %Y') as month, SUM(total_amount) as revenue
       FROM orders WHERE vendor_id = ? AND status = 'Delivered'
       GROUP BY month_key, month ORDER BY month_key ASC`,
      [vendorId]
    );
    const [reviews] = await db.query(
      `SELECT r.rating, r.comment, u.name AS user_name FROM reviews r
       JOIN users u ON u.id = r.user_id WHERE r.vendor_id = ? ORDER BY r.created_at DESC LIMIT 5`,
      [vendorId]
    );

    res.json({
      totalOrders: totalRows[0]?.totalOrders || 0,
      delivered, pending,
      revenue: revenueRows[0]?.revenue || 0,
      orderStatus, ordersByTime,
      monthlyRevenue: monthlyRows.map(r => ({ month: r.month, revenue: Number(r.revenue) })),
      reviews,
    });
  } catch (err) {
    console.error("❌ DASHBOARD ERROR:", err);
    res.status(500).json({ message: "Dashboard fetch failed" });
  }
};

/* ══════════════════════════════════════════════════════════════
   ADD MENU  —  POST /vendor/menu
   
   FIXES:
   1. deriveDateFields now uses localDate() — no UTC shift
   2. validateMenuDate uses plain string comparison — no UTC shift
   3. tiffin_items added to INSERT
   4. CloudinaryStorage already uploads — file.path IS the URL,
      do NOT call cloudinary.uploader.upload() again
══════════════════════════════════════════════════════════════ */
const addMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope,
      menu_date,       // ✅ plain YYYY-MM-DD string from frontend
      tiffin_items,    // ✅ NEW — JSON string
      latitude, longitude,
    } = req.body;

    /* ── Validation ── */
    if (!name?.trim()) return res.status(400).json({ message: "Food name is required" });
    if (!mealType)     return res.status(400).json({ message: "Meal type is required" });
    if (!menuScope || !["Daily","Weekly","Monthly"].includes(menuScope))
      return res.status(400).json({ message: "Scope must be Daily, Weekly, or Monthly" });

    // ✅ DATE FIX: plain string comparison, not Date object
    const dateCheck = validateMenuDate(menu_date);
    if (!dateCheck.valid) return res.status(403).json({ message: dateCheck.message });

    const check = isMenuEditAllowed(mealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    /* ── Image URLs ──────────────────────────────────────────────
       CloudinaryStorage (multer-storage-cloudinary) uploads files
       BEFORE this handler runs. file.path = Cloudinary HTTPS URL.
       DO NOT call cloudinary.uploader.upload() again — that would
       re-upload the same image or fail on an https:// path.
    ────────────────────────────────────────────────────────────── */
    const files = req.files || [];
    if (files.length === 0) return res.status(400).json({ message: "At least one image is required" });
    const imageUrls = files.map(file => file.path); // ✅ already Cloudinary URL

    /* ── Derive day/month from date — FIXED ── */
    const { dayOfWeek, monthName } = deriveDateFields(menu_date); // ✅ local parse
    const parsedMonthName = menuScope === "Monthly" ? monthName : null;

    /* ── Validate tiffin_items ── */
    let parsedTiffinItems = "[]";
    if (tiffin_items) {
      try { JSON.parse(tiffin_items); parsedTiffinItems = tiffin_items; }
      catch { parsedTiffinItems = "[]"; }
    }

    await db.query(
      `INSERT INTO menu
        (vendor_id, name, description, price, cuisine,
         meal_type, food_type, menu_scope,
         day_of_week, month_name, menu_date,
         latitude, longitude, image, tiffin_items)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vendorId,
        name.trim(),
        description   || null,
        price         ? Number(price) : null,
        cuisine       || null,
        mealType,
        foodType      || "Veg",
        menuScope,
        dayOfWeek,         // ✅ correct local weekday
        parsedMonthName,   // only for Monthly
        menu_date,         // ✅ stored as plain YYYY-MM-DD string
        latitude    ? Number(latitude)  : null,
        longitude   ? Number(longitude) : null,
        JSON.stringify(imageUrls),
        parsedTiffinItems,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Menu added successfully",
      saved: { menuScope, menu_date, day_of_week: dayOfWeek, month_name: parsedMonthName },
    });

  } catch (err) {
    console.error("ADD MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to add menu. Please try again." });
  }
};

/* ══════════════════════════════════════════════════════════════
   GET MENU  —  GET /vendor/menu
   Returns all menu items for logged-in vendor
   Includes tiffin_items column
══════════════════════════════════════════════════════════════ */
const getMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const [rows] = await db.query(
      `SELECT id, vendor_id, name, description, price, cuisine,
              food_type, meal_type, menu_scope,
              day_of_week, month_name,
              menu_date,        -- MySQL DATE column returns "YYYY-MM-DD" string ✅
              image,
              tiffin_items,     -- ✅ NEW column
              created_at, updated_at
       FROM menu
       WHERE vendor_id = ?
       ORDER BY menu_date ASC, meal_type ASC`,
      [vendorId]
    );

    return res.status(200).json(rows);
  } catch (err) {
    console.error("GET MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch menu" });
  }
};

// Keep getVendorMenu as alias (used in some routes)
const getVendorMenu = getMenu;

/* ══════════════════════════════════════════════════════════════
   UPDATE MENU  —  PUT /vendor/menu/:id
   
   FIXES:
   1. Date comparison uses plain string, not Date object
   2. deriveDateFields uses localDate()
   3. tiffin_items added to UPDATE
   4. CloudinaryStorage: file.path is already the URL
══════════════════════════════════════════════════════════════ */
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

    // ✅ FIX: plain string comparison — no Date object, no UTC shift
    const existingDate = typeof existing.menu_date === "string"
      ? existing.menu_date.split("T")[0]   // strip time if present
      : existing.menu_date;

    if (existingDate <= todayStr()) {
      return res.status(403).json({ message: "Cannot edit today's or past menu items" });
    }

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope,
      menu_date, tiffin_items,
      latitude, longitude,
    } = req.body;

    const targetDate  = menu_date || existingDate;

    // ✅ FIX: validate new date as plain string
    if (menu_date) {
      const dateCheck = validateMenuDate(menu_date);
      if (!dateCheck.valid) return res.status(403).json({ message: dateCheck.message });
    }

    const targetMealType = mealType || existing.meal_type;
    const check = isMenuEditAllowed(targetMealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    const targetScope = menuScope || existing.menu_scope;
    const { dayOfWeek, monthName } = deriveDateFields(targetDate); // ✅ local parse
    const parsedMonthName = targetScope === "Monthly" ? monthName : null;

    /* ── Image URLs — CloudinaryStorage already uploaded ── */
    let imageUrls = null;
    if (req.files && req.files.length > 0) {
      imageUrls = req.files.map(file => file.path); // ✅ already Cloudinary URL
    }

    /* ── tiffin_items ── */
    let parsedTiffinItems = undefined;
    if (tiffin_items !== undefined) {
      try { JSON.parse(tiffin_items); parsedTiffinItems = tiffin_items; }
      catch { parsedTiffinItems = "[]"; }
    }

    await db.query(
      `UPDATE menu SET
        name          = COALESCE(?, name),
        description   = COALESCE(?, description),
        price         = COALESCE(?, price),
        cuisine       = COALESCE(?, cuisine),
        meal_type     = COALESCE(?, meal_type),
        food_type     = COALESCE(?, food_type),
        menu_scope    = ?,
        day_of_week   = ?,
        month_name    = ?,
        menu_date     = ?,
        latitude      = COALESCE(?, latitude),
        longitude     = COALESCE(?, longitude),
        image         = COALESCE(?, image),
        tiffin_items  = COALESCE(?, tiffin_items),
        updated_at    = NOW()
       WHERE id = ? AND vendor_id = ?`,
      [
        name        || null,
        description || null,
        price       ? Number(price) : null,
        cuisine     || null,
        mealType    || null,
        foodType    || null,
        targetScope,
        dayOfWeek,        // ✅ correct local weekday
        parsedMonthName,
        targetDate,       // ✅ plain YYYY-MM-DD
        latitude    ? Number(latitude)  : null,
        longitude   ? Number(longitude) : null,
        imageUrls   ? JSON.stringify(imageUrls) : null,
        parsedTiffinItems !== undefined ? parsedTiffinItems : null,
        menuId,
        vendorId,
      ]
    );

    return res.status(200).json({
      success: true,
      message: "Menu updated successfully",
      saved: { menuScope: targetScope, menu_date: targetDate, day_of_week: dayOfWeek, month_name: parsedMonthName },
    });

  } catch (err) {
    console.error("UPDATE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to update menu. Please try again." });
  }
};

/* ══════════════════════════════════════════════════════════════
   DELETE MENU  —  DELETE /vendor/menu/:id
   
   FIX: date comparison uses plain string, not Date object
══════════════════════════════════════════════════════════════ */
const deleteMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const [rows] = await db.query(
      "SELECT * FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );
    if (!rows?.length) return res.status(404).json({ message: "Menu item not found" });

    const item       = rows[0];
    const itemDate   = typeof item.menu_date === "string"
      ? item.menu_date.split("T")[0]
      : item.menu_date;

    // ✅ FIX: plain string comparison
    if (itemDate <= todayStr()) {
      return res.status(403).json({ message: "Cannot delete today's or past menu items" });
    }

    await db.query("DELETE FROM menu WHERE id = ? AND vendor_id = ?", [menuId, vendorId]);
    return res.status(200).json({ success: true, message: "Menu item deleted successfully" });

  } catch (err) {
    console.error("DELETE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to delete menu item" });
  }
};

/* ══════════════════════════════════════════════════════════════
   RESCHEDULE MENU  —  PATCH /vendor/menu/:id/reschedule
   
   FIXES:
   1. Date comparison: was using new Date(menu_date) → UTC shift
      Now uses plain string comparison ✅
   2. deriveDateFields uses localDate() ✅
══════════════════════════════════════════════════════════════ */
const rescheduleMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId   = req.params.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const { menu_date, day_of_week, month_name } = req.body;

    /* ── Validate ── */
    if (!menu_date) return res.status(400).json({ message: "New menu_date is required" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(menu_date)) {
      return res.status(400).json({ message: "Date must be YYYY-MM-DD" });
    }

    // ✅ FIX: plain string comparison — no new Date(), no UTC shift
    if (menu_date <= todayStr()) {
      return res.status(400).json({ message: "New date must be tomorrow or later" });
    }

    const [rows] = await db.query(
      "SELECT id, menu_scope FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );
    if (!rows?.length) return res.status(404).json({ message: "Menu item not found" });

    // ✅ FIX: derive from local date
    const { dayOfWeek, monthName } = deriveDateFields(menu_date);
    const parsedDayOfWeek = day_of_week || dayOfWeek;
    const scope           = rows[0].menu_scope;
    const parsedMonthName = scope === "Monthly"
      ? (month_name || monthName)
      : null;

    await db.query(
      `UPDATE menu
       SET menu_date   = ?,
           day_of_week = ?,
           month_name  = ?,
           updated_at  = NOW()
       WHERE id = ? AND vendor_id = ?`,
      [menu_date, parsedDayOfWeek, parsedMonthName, menuId, vendorId]
    );

    return res.status(200).json({
      success:     true,
      message:     `Menu rescheduled to ${menu_date}`,
      menu_date,
      day_of_week: parsedDayOfWeek,
      month_name:  parsedMonthName,
    });

  } catch (err) {
    console.error("RESCHEDULE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to reschedule menu item" });
  }
};

/* ══════════════════════════════════════════════════════════════
   ORDERS
══════════════════════════════════════════════════════════════ */
const getVendorOrders = async (req, res) => {
  try {
    if (!req.auth?.id) return res.status(401).json({ message: "Vendor not logged in" });
    const vendorId = req.auth.id;

    const [rows] = await db.query(
      `SELECT
        o.id AS order_id, o.user_id,
        o.status AS order_status, o.payment_status, o.payment_method,
        o.total_amount AS amount,
        COALESCE(o.item_total,0) AS item_total,
        COALESCE(o.delivery_charge,0) AS delivery_charge,
        COALESCE(o.handling_charge,0) AS handling_charge,
        COALESCE(o.gst_amount,0) AS gst_amount,
        o.address, o.created_at, o.delivery_otp,
        LOWER(o.meal_time) AS meal_type,
        u.name AS user_name, u.user_number AS phone,
        oi.quantity AS item_quantity, oi.price AS item_price,
        m.name AS item_name, m.image AS item_image
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN menu m ON m.id = oi.menu_id
       WHERE o.vendor_id = ?
       ORDER BY o.created_at DESC`,
      [vendorId]
    );

    const orderMap = new Map();
    for (const row of rows) {
      if (!orderMap.has(row.order_id)) {
        orderMap.set(row.order_id, {
          id: row.order_id, user_id: row.user_id,
          order_status: row.order_status,
          payment_status: row.payment_status, payment_method: row.payment_method,
          amount: Number(row.amount) || 0,
          item_total: Number(row.item_total) || 0,
          delivery_charge: Number(row.delivery_charge) || 0,
          handling_charge: Number(row.handling_charge) || 0,
          gst_amount: Number(row.gst_amount) || 0,
          address: row.address, created_at: row.created_at,
          delivery_otp: row.delivery_otp, meal_type: row.meal_type,
          user_name: row.user_name, phone: row.phone, items: [],
        });
      }

      if (row.item_name) {
        let imageUrl = null;
        if (row.item_image) {
          try {
            const parsed = JSON.parse(row.item_image);
            const first  = Array.isArray(parsed) ? parsed[0] : parsed;
            imageUrl = String(first).startsWith("http")
              ? first
              : `https://messatoweb-beryl.vercel.app/${String(first).replace(/^\/+/, "")}`;
          } catch {
            imageUrl = row.item_image;
          }
        }
        orderMap.get(row.order_id).items.push({
          name:     row.item_name,
          price:    Number(row.item_price) || 0,
          quantity: Number(row.item_quantity) || 0,
          image:    imageUrl,
        });
      }
    }

    return res.json(Array.from(orderMap.values()));
  } catch (err) {
    console.error("❌ GET VENDOR ORDERS ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch orders", error: err.message });
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId  = req.params.id;
    let { order_status, reason, payment_type } = req.body;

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
      pending:          ["accepted","cancelled"],
      accepted:         ["preparing","cancelled"],
      preparing:        ["out_for_delivery"],
      out_for_delivery: ["arriving","delivered"],
      arriving:         ["delivered"],
    };

    const formattedStatus = order_status?.toLowerCase().trim().replaceAll(" ", "_");
    const nextStatus      = STATUS_MAP[formattedStatus];
    if (!nextStatus) return res.status(400).json({ message: `Invalid status: ${order_status}` });

    const [[order]] = await db.query(
      `SELECT status, payment_method, total_amount FROM orders WHERE id = ? AND vendor_id = ?`,
      [orderId, vendorId]
    );
    if (!order) return res.status(404).json({ message: "Order not found" });

    const currentStatus = (order.status || "").toLowerCase().trim().replaceAll(" ", "_");

    if (STATUS_FLOW[currentStatus] && !STATUS_FLOW[currentStatus].includes(formattedStatus)) {
      return res.status(400).json({
        message: `Cannot move from "${order.status}" to "${nextStatus}". Allowed: ${STATUS_FLOW[currentStatus]?.join(", ")}`,
      });
    }

    if (nextStatus === "Cancelled" && !reason) {
      return res.status(400).json({ message: "Cancellation reason required" });
    }

    if (nextStatus === "Delivered" && order.payment_method === "COD") {
      if (!payment_type) return res.status(400).json({ message: "Select payment method (cash / qr)" });
      if (payment_type === "cash") {
        await db.query(`UPDATE orders SET payment_status = 'Paid' WHERE id = ?`, [orderId]);
      }
      if (payment_type === "qr") {
        await db.query(
          `UPDATE orders SET payment_method = 'UPI', payment_status = 'Paid' WHERE id = ?`, [orderId]
        );
      }
    }

    await db.query(
      `UPDATE orders SET status = ?, reject_reason = ?, updated_at = NOW() WHERE id = ? AND vendor_id = ?`,
      [nextStatus, reason || null, orderId, vendorId]
    );

    if (nextStatus === "Delivered") {
      const vendorEarning = Number(order.total_amount) * 0.85;
      await db.query(
        `INSERT INTO vendor_wallet_transactions (vendor_id, type, amount, status, reference_id)
         VALUES (?, ?, ?, ?, ?)`,
        [vendorId, order.payment_method === "COD" ? "COD_COMMISSION" : "ONLINE_EARNING", vendorEarning, "Completed", orderId]
      );
    }

    req.io.to(`order_${orderId}`).emit("orderStatusUpdated", { orderId, status: nextStatus });
    return res.json({ success: true, message: "Order status updated", newStatus: nextStatus });

  } catch (err) {
    console.error("❌ UPDATE ORDER STATUS ERROR:", err);
    return res.status(500).json({ message: "Failed to update order status", error: err.message });
  }
};

const deleteOrder = async (req, res) => {
  const { id } = req.params;
  await db.query("DELETE FROM orders WHERE id = ?", [id]);
  res.json({ message: "Order deleted" });
};

/* ══════════════════════════════════════════════════════════════
   VENDOR ORDER DETAILS  —  FIXED
   Was referencing `row` variable inside items.map (undefined)
   Fixed to use `item` (the map callback param)
══════════════════════════════════════════════════════════════ */
const getVendorOrderDetails = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId  = req.params.id;

    const [orders] = await db.query(
      `SELECT o.id, o.status, o.payment_status, o.payment_method,
              o.total_amount, o.item_total, o.delivery_charge,
              o.handling_charge, o.gst_amount, o.address, o.created_at,
              u.name AS user_name, u.user_number AS phone
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.id = ? AND o.vendor_id = ?`,
      [orderId, vendorId]
    );
    if (!orders.length) return res.status(404).json({ message: "Order not found" });

    const [items] = await db.query(
      `SELECT oi.quantity, oi.price, m.name, m.image
       FROM order_items oi
       LEFT JOIN menu m ON m.id = oi.menu_id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    const order = orders[0];
    order.items = items.map(item => {
      let images = [];
      if (item.image) {
        try {
          const parsed = JSON.parse(item.image);  // ✅ use `item`, not undefined `row`
          images = Array.isArray(parsed) ? parsed : [item.image];
        } catch {
          images = item.image.includes(",") ? item.image.split(",") : [item.image];
        }
      }
      images = images.map(img =>
        img.startsWith("http")
          ? img
          : `https://messatoweb-beryl.vercel.app/${img.replace(/^\/+/, "")}`
      );
      return { ...item, image: images[0] || null, images };
    });

    res.json(order);
  } catch (err) {
    console.error("Vendor order details error:", err);
    res.status(500).json({ message: "Failed to fetch order details" });
  }
};

/* ══════════════════════════════════════════════════════════════
   VENDOR PROFILE
══════════════════════════════════════════════════════════════ */
const saveVendorProfile = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Unauthorized" });

    const [[vendor]] = await db.query(
      "SELECT status FROM vendors WHERE vendor_id = ?", [vendorId]
    );
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const isAlreadyApproved = vendor.status === "approved";

    const {
      shopName, ownerName, email, mobile,
      experience, description, fullAddress,
      location: detectedLocation, town, radius,
      pureVeg, jainFood, satvik, specialDiet,
      cuisine, onionGarlic, operatingDays, fssaiNumber,
      accountHolder, bankName, accountNumber, ifsc, branch,
      latitude, longitude, city, area, mealType,
    } = req.body;

    let parsedMealType = null;
    try { parsedMealType = mealType ? JSON.parse(mealType) : null; }
    catch { parsedMealType = null; }

    const location = detectedLocation || fullAddress || null;

    const files        = req.files || {};
    const profileImage = files?.profileImage?.[0]?.path || null;
    const fssaiCert    = files?.fssaiCert?.[0]?.path    || null;
    const gstCert      = files?.gstCert?.[0]?.path      || null;
    const shopAct      = files?.shopAct?.[0]?.path      || null;
    const aadhaarDoc   = files?.aadhaarDoc?.[0]?.path   || null;
    const panDoc       = files?.panDoc?.[0]?.path       || null;

    let profileData = {
      vendor_id: vendorId,
      shop_name: shopName || null, owner_name: ownerName || null,
      email: email || null, mobile: mobile || null,
      experience: experience || null, description: description || null,
      profile_image: profileImage, location, town: town || null,
      service_radius: radius || null,
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      pure_veg:     pureVeg     === "true" || pureVeg     === true,
      jain_food:    jainFood    === "true" || jainFood    === true,
      satvik:       satvik      === "true" || satvik      === true,
      special_diet: specialDiet === "true" || specialDiet === true,
      meal_type: parsedMealType ? JSON.stringify(parsedMealType) : null,
      cuisine: cuisine || null, onion_garlic: onionGarlic || null,
      operating_days: operatingDays || null, fssai_number: fssaiNumber || null,
      fssai_certificate: fssaiCert, gst_certificate: gstCert,
      shop_act_license: shopAct, aadhaar_doc: aadhaarDoc, pan_doc: panDoc,
      account_holder: accountHolder || null, bank_name: bankName || null,
      account_number: accountNumber || null, ifsc_code: ifsc || null,
      branch_name: branch || null,
    };

    profileData = Object.fromEntries(
      Object.entries(profileData).filter(([, v]) => v !== undefined)
    );

    await db.query(
      `INSERT INTO vendor_profiles SET ? ON DUPLICATE KEY UPDATE ?`,
      [profileData, profileData]
    );
    await db.query(
      `UPDATE vendors SET latitude=?, longitude=?, location=?, city=?, area=? WHERE vendor_id=?`,
      [
        latitude ? Number(latitude) : null,
        longitude ? Number(longitude) : null,
        location, city || null, area || null, vendorId,
      ]
    );

    if (!isAlreadyApproved) {
      await db.query(
        `UPDATE vendors SET status='pending', reject_reason=NULL WHERE vendor_id=?`, [vendorId]
      );
    }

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

const getVendorReports = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const [[revenueRow]] = await db.query(`SELECT COALESCE(SUM(total_amount),0) as revenue FROM orders WHERE vendor_id=? AND status='Delivered'`, [vendorId]);
    const [[totalRow]]   = await db.query(`SELECT COUNT(*) as totalOrders FROM orders WHERE vendor_id=?`, [vendorId]);
    const [[pendingRow]] = await db.query(`SELECT COUNT(*) as pendingOrders FROM orders WHERE vendor_id=? AND status='Pending'`, [vendorId]);
    const [[completedRow]] = await db.query(`SELECT COUNT(*) as completedOrders FROM orders WHERE vendor_id=? AND status='Delivered'`, [vendorId]);
    const [recentOrders] = await db.query(
      `SELECT o.id, u.name AS customer, o.status, o.total_amount AS amount
       FROM orders o LEFT JOIN users u ON u.id=o.user_id
       WHERE o.vendor_id=? ORDER BY o.created_at DESC LIMIT 5`, [vendorId]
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

const getVendorPayments = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const [payments] = await db.query(
      `SELECT payment_id, order_id, customer_name, amount, vendor_earning,
              payment_method, payment_mode, payment_status, delivery_status,
              txn_id, address,
              DATE_FORMAT(paid_at,'%d %b %Y, %h:%i %p') AS paidAt,
              DATE_FORMAT(order_time,'%d %b %Y, %h:%i %p') AS orderTime
       FROM payments WHERE vendor_id=? ORDER BY created_at DESC`,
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
  const [[total]]  = await db.query(`SELECT SUM(vendor_earning) totalEarned FROM orders WHERE vendor_id=? AND status='Delivered'`, [vendorId]);
  const [recentOrders] = await db.query(`SELECT id, total_amount, status, created_at FROM orders WHERE vendor_id=? ORDER BY created_at DESC LIMIT 5`, [vendorId]);
  const [weekly]   = await db.query(`SELECT WEEK(created_at) week, SUM(vendor_earning) amount FROM orders WHERE vendor_id=? AND status='Delivered' GROUP BY week`, [vendorId]);
  res.json({ totalEarned: total.totalEarned || 0, recentOrders, weekly });
};

const markOrderDelivered = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId  = req.params.id || req.body.orderId;
    const order    = await orderModel.getOrderById(orderId);

    if (!order)                   return res.status(404).json({ message: "Order not found" });
    if (order.vendor_id !== vendorId) return res.status(403).json({ message: "Not your order" });
    if (order.status === "Delivered") return res.status(400).json({ message: "Already delivered" });

    const totalAmount     = Number(order.total_amount);
    const adminCommission = parseFloat((totalAmount * 10 / 100).toFixed(2));
    const vendorEarning   = parseFloat((totalAmount - adminCommission).toFixed(2));

    await db.query(
      `UPDATE orders SET status='Delivered', vendor_earning=?, admin_commission=?,
       commission_percentage=10, delivered_at=NOW(), cod_commission_status=?
       WHERE id=? AND vendor_id=?`,
      [vendorEarning, adminCommission, order.payment_method==="COD"?"Pending":"NA", orderId, vendorId]
    );

    const isCOD = order.payment_method === "COD";
    await walletModel.insertTransaction({
      vendor_id: vendorId, order_id: orderId,
      type:   isCOD ? "COD_COMMISSION" : "ONLINE_EARNING",
      amount: isCOD ? adminCommission : vendorEarning,
      credit: isCOD ? vendorEarning : vendorEarning,
      debit:  0, status: "Completed",
      settlement_status: isCOD ? "Pending" : "Completed",
      notes:  `Order #${orderId}`,
      source: "SYSTEM",
    });

    res.json({ success: true, message: "Order marked as delivered", vendorEarning, adminCommission });
  } catch (err) {
    console.error("MARK DELIVERED ERROR:", err);
    res.status(500).json({ message: "Failed to update order status" });
  }
};

const addWeeklyMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const { weeklyItems } = req.body;
    if (!weeklyItems || weeklyItems.length !== 7) {
      return res.status(400).json({ message: "Full week menu (all 7 days) required" });
    }
    const firstDate = weeklyItems[0]?.menu_date;
    if (!firstDate) return res.status(400).json({ message: "menu_date is required for each item" });
    const { weekNumber } = deriveDateFields(firstDate);
    await db.query(
      "DELETE FROM menu WHERE vendor_id=? AND menu_scope='Weekly' AND week_number=?",
      [vendorId, weekNumber]
    );
    for (const item of weeklyItems) {
      const { dayOfWeek, monthName } = deriveDateFields(item.menu_date);
      await db.query(
        `INSERT INTO menu (vendor_id,name,description,price,cuisine,meal_type,food_type,menu_scope,day_of_week,week_number,month_name,menu_date,image)
         VALUES (?,?,?,?,?,?,?,'Weekly',?,?,?,?,?)`,
        [vendorId, item.name, item.description||null, item.price, item.cuisine||null,
         item.mealType, item.foodType||"Veg", dayOfWeek, weekNumber, monthName,
         item.menu_date, JSON.stringify(item.images||[])]
      );
    }
    return res.status(201).json({ success: true, message: "Weekly menu saved", weekNumber });
  } catch (err) {
    console.error("WEEKLY MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to save weekly menu" });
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
  rescheduleMenu,
  addWeeklyMenu,
};