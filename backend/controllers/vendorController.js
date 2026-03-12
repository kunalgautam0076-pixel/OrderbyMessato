const Vendor = require("../models/vendorModel");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const cloudinary = require("../config/cloudinary");

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────

const getISTHour = () => {
  const now = new Date();
  const istTime = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  return istTime.getHours();
};

const isMenuEditAllowed = (mealType) => {
  // Time-window rules are currently disabled — always allowed
  return { allowed: true };
};

const deriveDateFields = (dateStr) => {
  const d = new Date(dateStr);
  return {
    dayOfWeek: d.toLocaleString("en-US", { weekday: "long" }),
    monthName: d.toLocaleString("en-US", { month: "long" }),
  };
};

// ─────────────────────────────────────────────
//  AUTH
// ─────────────────────────────────────────────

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

    return res.json({
      success: true,
      token,
      vendor: {
        id: vendor.vendor_id,
        shopName: vendor.shop_name,
        status: vendor.status,
        reject_reason: vendor.reject_reason,
      },
    });
  } catch (err) {
    console.error("❌ VENDOR LOGIN ERROR:", err);
    return res.status(500).json({ message: "Login failed" });
  }
};

// ─────────────────────────────────────────────
//  DASHBOARD
// ─────────────────────────────────────────────

const vendorDashboard = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [totalRows] = await db.query(
      `SELECT COUNT(*) as totalOrders FROM orders WHERE vendor_id = ?`,
      [vendorId]
    );
    const totalOrders = totalRows[0]?.totalOrders || 0;

    const [statusRows] = await db.query(
      `SELECT status, COUNT(*) as count FROM orders WHERE vendor_id = ? GROUP BY status`,
      [vendorId]
    );

    const orderStatus = {};
    let delivered = 0;
    let pending = 0;

    statusRows.forEach((row) => {
      orderStatus[row.status] = row.count;
      if (row.status.toLowerCase() === "delivered") delivered = row.count;
      if (row.status.toLowerCase() === "pending") pending = row.count;
    });

    const [revenueRows] = await db.query(
      `SELECT COALESCE(SUM(total_amount), 0) as revenue FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );
    const revenue = revenueRows[0]?.revenue || 0;

    const [dateRows] = await db.query(
      `SELECT DATE(created_at) as day, COUNT(*) as orders
       FROM orders WHERE vendor_id = ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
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

    const [monthlyRows] = await db.query(
      `SELECT
         DATE_FORMAT(created_at, '%Y-%m') as month_key,
         DATE_FORMAT(created_at, '%b %Y') as month,
         SUM(total_amount) as revenue
       FROM orders
       WHERE vendor_id = ? AND status = 'Delivered'
       GROUP BY month_key, month
       ORDER BY month_key ASC`,
      [vendorId]
    );

    const monthlyRevenue = monthlyRows.map((row) => ({
      month: row.month,
      revenue: Number(row.revenue),
    }));

    const [reviews] = await db.query(
      `SELECT r.rating, r.comment, u.name AS user_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.vendor_id = ?
       ORDER BY r.created_at DESC
       LIMIT 5`,
      [vendorId]
    );

    return res.json({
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
    return res.status(500).json({ message: "Dashboard fetch failed" });
  }
};

// ─────────────────────────────────────────────
//  MENU — ADD
// ─────────────────────────────────────────────

const addMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const {
      name, description, price, cuisine, foodType,
      mealType, menuScope, menu_date, latitude, longitude,
    } = req.body;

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

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const submitted = new Date(menu_date); submitted.setHours(0, 0, 0, 0);

    if (submitted <= today) {
      return res.status(403).json({
        message: "Menu date must be at least tomorrow. You cannot add menu for today or past dates.",
      });
    }

    const check = isMenuEditAllowed(mealType);
    if (!check.allowed) {
      return res.status(403).json({ message: check.message });
    }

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

    const { dayOfWeek, monthName } = deriveDateFields(menu_date);
    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = menuScope === "Monthly" ? monthName : null;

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
      description   || null,
      price         ? Number(price) : null,
      cuisine       || null,
      mealType,
      foodType      || "Veg",
      menuScope,
      parsedDayOfWeek,
      parsedMonthName,
      menu_date,
      latitude      ? Number(latitude)  : null,
      longitude     ? Number(longitude) : null,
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
        month_name: parsedMonthName,
      },
    });
  } catch (err) {
    console.error("ADD MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to add menu. Please try again." });
  }
};

// ─────────────────────────────────────────────
//  MENU — GET
// ─────────────────────────────────────────────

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

const getVendorMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [menu] = await db.query(
      `SELECT * FROM menu WHERE vendor_id = ? ORDER BY id DESC`,
      [vendorId]
    );

    return res.json(menu);
  } catch (err) {
    console.error("❌ FETCH MENU ERROR FULL:", err);
    return res.status(500).json({ message: err.message });
  }
};

// ─────────────────────────────────────────────
//  MENU — UPDATE
// ─────────────────────────────────────────────

const updateMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId = req.params.id;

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

    const existing = rows[0];

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const existingDate = new Date(existing.menu_date); existingDate.setHours(0, 0, 0, 0);

    if (existingDate <= today) {
      return res.status(403).json({ message: "Cannot edit today's or past menu items" });
    }

    const {
      name, description, price, cuisine, foodType,
      mealType, menuScope, menu_date, latitude, longitude,
    } = req.body;

    const targetDate = menu_date || existing.menu_date;
    const submitted = new Date(targetDate); submitted.setHours(0, 0, 0, 0);

    if (submitted <= today) {
      return res.status(403).json({ message: "Updated date must also be tomorrow or later" });
    }

    const targetMealType = mealType || existing.meal_type;
    const check = isMenuEditAllowed(targetMealType);
    if (!check.allowed) {
      return res.status(403).json({ message: check.message });
    }

    const targetScope = menuScope || existing.menu_scope;
    const { dayOfWeek, monthName } = deriveDateFields(targetDate);
    const parsedDayOfWeek = dayOfWeek;
    const parsedMonthName = targetScope === "Monthly" ? monthName : null;

    let imageUrls = null;
    if (req.files && req.files.length > 0) {
      imageUrls = [];
      for (const file of req.files) {
        const result = await cloudinary.uploader.upload(file.path);
        imageUrls.push(result.secure_url);
      }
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
        menuScope: targetScope,
        menu_date: targetDate,
        day_of_week: parsedDayOfWeek,
        month_name: parsedMonthName,
      },
    });
  } catch (err) {
    console.error("UPDATE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to update menu. Please try again." });
  }
};

// ─────────────────────────────────────────────
//  MENU — DELETE
// ─────────────────────────────────────────────

const deleteMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId = req.params.id;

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

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const itemDate = new Date(rows[0].menu_date); itemDate.setHours(0, 0, 0, 0);

    if (itemDate <= today) {
      return res.status(403).json({ message: "Cannot delete today's or past menu items" });
    }

    await db.query(
      "DELETE FROM menu WHERE id = ? AND vendor_id = ?",
      [menuId, vendorId]
    );

    return res.status(200).json({
      success: true,
      message: "Menu item deleted successfully",
    });
  } catch (err) {
    console.error("DELETE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to delete menu item" });
  }
};

// ─────────────────────────────────────────────
//  MENU — WEEKLY BULK ADD
// ─────────────────────────────────────────────

const addWeeklyMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const { weeklyItems } = req.body;

    if (!weeklyItems || weeklyItems.length !== 7) {
      return res.status(400).json({ message: "Full week menu (all 7 days) required" });
    }

    const firstDate = weeklyItems[0]?.menu_date;
    if (!firstDate) {
      return res.status(400).json({ message: "menu_date is required for each item" });
    }

    const { weekNumber } = deriveDateFields(firstDate);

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
        dayOfWeek,
        wn,
        monthName,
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

// ─────────────────────────────────────────────
//  ORDERS
// ─────────────────────────────────────────────

const getVendorOrders = async (req, res) => {
  try {
    if (!req.auth || !req.auth.id) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const vendorId = req.auth.id;

    const [orders] = await db.query(
      `SELECT
         o.id,
         o.user_id,
         o.vendor_id,
         LOWER(o.meal_time) AS meal_type,
         o.status AS order_status,
         o.payment_status,
         o.payment_method,
         o.total_amount AS amount,
         o.address,
         o.latitude,
         o.longitude,
         o.reject_reason,
         o.created_at,
         u.name AS user_name
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.vendor_id = ?
       ORDER BY o.created_at DESC`,
      [vendorId]
    );

    return res.json(orders);
  } catch (err) {
    console.error("❌ GET VENDOR ORDERS ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch orders", error: err.message });
  }
};

const getVendorOrderDetails = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId = req.params.id;

    const [[order]] = await db.query(
      `SELECT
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
         u.phone
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ? AND o.vendor_id = ?`,
      [orderId, vendorId]
    );

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const [items] = await db.query(
      `SELECT
         oi.quantity,
         oi.price,
         COALESCE(m.name, 'Deleted item') AS name,
         m.image
       FROM order_items oi
       LEFT JOIN menu m ON m.id = oi.menu_id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    const formattedItems = items.map((item) => {
      let images = [];
      if (item.image) {
        try {
          const parsed = JSON.parse(item.image);
          images = Array.isArray(parsed) ? parsed : [item.image];
        } catch {
          images = [item.image];
        }
      }
      return { ...item, image: images[0] || null };
    });

    order.items = formattedItems;
    order.order_status = order.status;

    return res.json(order);
  } catch (err) {
    console.error("ORDER DETAILS ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch order details" });
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId = req.params.id;
    let { order_status, reason } = req.body;

    if (order_status) {
      order_status = order_status.toLowerCase().replace(/\b\w/g, (l) => l.toUpperCase());
    }

    const STATUS_MAP = {
      pending: "Pending",
      accepted: "Accepted",
      preparing: "Preparing",
      out_for_delivery: "Out for Delivery",
      arriving: "Arriving",
      delivered: "Delivered",
      cancelled: "Cancelled",
    };

    const STATUS_FLOW = {
      pending: ["accepted", "cancelled"],
      accepted: ["preparing", "cancelled"],
      preparing: ["out_for_delivery"],
      out_for_delivery: ["arriving", "delivered"],
      arriving: ["delivered"],
    };

    const formattedStatus = order_status?.toLowerCase().replaceAll(" ", "_");
    const nextStatus = STATUS_MAP[formattedStatus];

    if (!nextStatus) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const [[order]] = await db.query(
      `SELECT status, payment_method, total_amount FROM orders WHERE id = ? AND vendor_id = ?`,
      [orderId, vendorId]
    );

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const currentStatus = (order.status || "").toLowerCase().replaceAll(" ", "_");

    if (STATUS_FLOW[currentStatus] && !STATUS_FLOW[currentStatus].includes(formattedStatus)) {
      return res.status(400).json({ message: "Invalid status flow" });
    }

    if (order_status === "cancelled" && !reason) {
      return res.status(400).json({ message: "Cancellation reason required" });
    }

    await db.query(
      `UPDATE orders SET status = ?, reject_reason = ?, updated_at = NOW() WHERE id = ? AND vendor_id = ?`,
      [nextStatus, reason || null, orderId, vendorId]
    );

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

      if (order.payment_method === "COD") {
        await db.query(
          `UPDATE orders SET payment_status = 'Paid' WHERE id = ?`,
          [orderId]
        );
      }
    }

    req.io.to(`order_${orderId}`).emit("orderStatusUpdated", { orderId, status: nextStatus });

    return res.json({
      success: true,
      message: "Order status updated",
      newStatus: nextStatus,
    });
  } catch (err) {
    console.error("❌ UPDATE ORDER STATUS ERROR:", err);
    return res.status(500).json({ message: "Failed to update order status", error: err.message });
  }
};

const deleteOrder = async (req, res) => {
  const { id } = req.params;
  await db.query("DELETE FROM orders WHERE id = ?", [id]);
  return res.json({ message: "Order deleted" });
};

// ─────────────────────────────────────────────
//  PROFILE
// ─────────────────────────────────────────────

const saveVendorProfile = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const {
      shopName, ownerName, email, mobile, experience, description,
      fullAddress, location: detectedLocation, town, radius,
      pureVeg, jainFood, satvik, specialDiet, cuisine, onionGarlic,
      operatingDays, fssaiNumber, accountHolder, bankName,
      accountNumber, ifsc, branch, latitude, longitude,
      city, area, mealType,
    } = req.body;

    let parsedMealType = null;
    try {
      parsedMealType = mealType ? JSON.parse(mealType) : null;
    } catch {
      parsedMealType = null;
    }

    const location = detectedLocation || fullAddress || null;

    const files = req.files || {};
    const profileImage = files?.profileImage?.[0]?.path || null;
    const fssaiCert   = files?.fssaiCert?.[0]?.path   || null;
    const gstCert     = files?.gstCert?.[0]?.path     || null;
    const shopAct     = files?.shopAct?.[0]?.path     || null;
    const aadhaarDoc  = files?.aadhaarDoc?.[0]?.path  || null;
    const panDoc      = files?.panDoc?.[0]?.path      || null;

    let profileData = {
      vendor_id: vendorId,
      shop_name: shopName       || null,
      owner_name: ownerName     || null,
      email: email              || null,
      mobile: mobile            || null,
      experience: experience    || null,
      description: description  || null,
      profile_image: profileImage,
      location,
      town: town                || null,
      service_radius: radius    || null,
      latitude:  latitude  ? Number(latitude)  : null,
      longitude: longitude ? Number(longitude) : null,
      pure_veg:     pureVeg    === "true" || pureVeg    === true,
      jain_food:    jainFood   === "true" || jainFood   === true,
      satvik:       satvik     === "true" || satvik     === true,
      special_diet: specialDiet=== "true" || specialDiet=== true,
      meal_type: parsedMealType ? JSON.stringify(parsedMealType) : null,
      cuisine: cuisine          || null,
      onion_garlic: onionGarlic || null,
      operating_days: operatingDays || null,
      fssai_number: fssaiNumber || null,
      fssai_certificate: fssaiCert,
      gst_certificate: gstCert,
      shop_act_license: shopAct,
      aadhaar_doc: aadhaarDoc,
      pan_doc: panDoc,
      account_holder: accountHolder  || null,
      bank_name: bankName            || null,
      account_number: accountNumber  || null,
      ifsc_code: ifsc                || null,
      branch_name: branch            || null,
    };

    profileData = Object.fromEntries(
      Object.entries(profileData).filter(([_, v]) => v !== undefined)
    );

    await db.query(
      `INSERT INTO vendor_profiles SET ? ON DUPLICATE KEY UPDATE ?`,
      [profileData, profileData]
    );

    await db.query(
      `UPDATE vendors SET latitude = ?, longitude = ?, location = ?, city = ?, area = ? WHERE vendor_id = ?`,
      [
        latitude  ? Number(latitude)  : null,
        longitude ? Number(longitude) : null,
        location,
        city || null,
        area || null,
        vendorId,
      ]
    );

    await db.query(
      `UPDATE vendors SET status = 'pending', reject_reason = NULL WHERE vendor_id = ?`,
      [vendorId]
    );

    return res.json({
      success: true,
      message: "Profile submitted successfully. Waiting for admin approval.",
    });
  } catch (err) {
    console.error("❌ SAVE VENDOR PROFILE ERROR:", err);
    return res.status(500).json({ message: err.message });
  }
};

// ─────────────────────────────────────────────
//  REPORTS & PAYMENTS
// ─────────────────────────────────────────────

const getVendorReports = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [[revenueRow]] = await db.query(
      `SELECT COALESCE(SUM(total_amount), 0) as revenue FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );

    const [[totalRow]] = await db.query(
      `SELECT COUNT(*) as totalOrders FROM orders WHERE vendor_id = ?`,
      [vendorId]
    );

    const [[pendingRow]] = await db.query(
      `SELECT COUNT(*) as pendingOrders FROM orders WHERE vendor_id = ? AND status = 'Pending'`,
      [vendorId]
    );

    const [[completedRow]] = await db.query(
      `SELECT COUNT(*) as completedOrders FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
      [vendorId]
    );

    const [recentOrders] = await db.query(
      `SELECT o.id, u.name AS customer, o.status, o.total_amount AS amount
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.vendor_id = ?
       ORDER BY o.created_at DESC
       LIMIT 5`,
      [vendorId]
    );

    return res.json({
      revenue: revenueRow.revenue || 0,
      totalOrders: totalRow.totalOrders || 0,
      pendingOrders: pendingRow.pendingOrders || 0,
      completedOrders: completedRow.completedOrders || 0,
      recentOrders: recentOrders || [],
    });
  } catch (err) {
    console.error("❌ GET VENDOR REPORTS ERROR:", err);
    return res.status(500).json({ message: "Failed to load vendor reports" });
  }
};

const getVendorPayments = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    if (!vendorId) {
      return res.status(401).json({ message: "Vendor not logged in" });
    }

    const [payments] = await db.query(
      `SELECT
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
         DATE_FORMAT(paid_at,    '%d %b %Y, %h:%i %p') AS paidAt,
         DATE_FORMAT(order_time, '%d %b %Y, %h:%i %p') AS orderTime
       FROM payments
       WHERE vendor_id = ?
       ORDER BY created_at DESC`,
      [vendorId]
    );

    return res.json(payments);
  } catch (err) {
    console.error("❌ GET PAYMENTS ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch payments" });
  }
};

const getVendorEarningsDashboard = async (req, res) => {
  const vendorId = req.auth.id;

  const [[total]] = await db.query(
    `SELECT SUM(vendor_earning) totalEarned FROM orders WHERE vendor_id = ? AND status = 'Delivered'`,
    [vendorId]
  );

  const [recentOrders] = await db.query(
    `SELECT id, total_amount, status, created_at FROM orders WHERE vendor_id = ? ORDER BY created_at DESC LIMIT 5`,
    [vendorId]
  );

  const [weekly] = await db.query(
    `SELECT WEEK(created_at) week, SUM(vendor_earning) amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'
     GROUP BY week`,
    [vendorId]
  );

  return res.json({
    totalEarned: total.totalEarned || 0,
    recentOrders,
    weekly,
  });
};

// ─────────────────────────────────────────────
//  EXPORTS
// ─────────────────────────────────────────────

module.exports = {
  vendorSignup,
  vendorLogin,
  vendorDashboard,

  addMenu,
  getMenu,
  getVendorMenu,
  updateMenu,
  deleteMenu,
  addWeeklyMenu,

  getVendorOrders,
  getVendorOrderDetails,
  updateOrderStatus,
  deleteOrder,

  saveVendorProfile,

  getVendorReports,
  getVendorPayments,
  getVendorEarningsDashboard,
};