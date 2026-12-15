const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const VendorCounter = require("../models/vendorCounterMongoModel");
const Vendor = require("../models/vendorMongoModel");
const Menu = require("../models/menuMongoModel");
const Order = require("../models/orderMongoModel");
const Review = require("../models/reviewMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");
const VendorProfile = require("../models/vendorProfileMongoModel");

const getBackendBaseUrl = (req) =>
  process.env.VITE_API_BASE_URL || (req ? `${req.protocol}://${req.get("host")}` : "http://localhost:5000");

const localDate = (dateStr) => new Date(dateStr + "T00:00:00");

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const deriveDateFields = (dateStr) => {
  const d = localDate(dateStr);
  return {
    dayOfWeek: d.toLocaleString("en-US", { weekday: "long" }),
    monthName: d.toLocaleString("en-US", { month: "long" }),
  };
};

const validateMenuDate = (menu_date) => {
  if (!menu_date) return { valid: false, message: "Menu date is required" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(menu_date)) {
    return { valid: false, message: "Date must be in YYYY-MM-DD format" };
  }
  if (menu_date <= todayStr()) {
    return {
      valid: false,
      message: "Menu date must be at least tomorrow. You cannot add menu for today or past dates.",
    };
  }
  return { valid: true };
};

const isMenuEditAllowed = (mealType) => {
  return { allowed: true };
};

const getNextVendorId = async () => {
  const highestVendor = await Vendor.findOne()
    .sort({ vendor_id: -1 })
    .select("vendor_id")
    .lean();
  const minimumId = highestVendor?.vendor_id || 0;
  const update = [
    {
      $set: {
        seq: {
          $add: [{ $max: [{ $ifNull: ["$seq", 0] }, minimumId] }, 1],
        },
      },
    },
  ];

  try {
    const counter = await VendorCounter.findOneAndUpdate(
      { _id: "vendor" },
      update,
      { upsert: true, new: true, updatePipeline: true }
    );
    return counter.seq;
  } catch (err) {
    if (err.code !== 11000) throw err;
    const counter = await VendorCounter.findOneAndUpdate(
      { _id: "vendor" },
      update,
      { new: true, updatePipeline: true }
    );
    return counter.seq;
  }
};

const vendorSignup = async (req, res) => {
  try {
    const { shopName, ownerName, email, phone, location, password } = req.body;
    if (!shopName || !ownerName || !email || !phone || !location || !password) {
      return res.status(400).json({ message: "All fields required" });
    }
    
    const existing = await Vendor.findOne({ email: email.trim().toLowerCase() });
    if (existing) {
        return res.status(400).json({ success: false, message: "Vendor already exists with this email" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const vendorId = await getNextVendorId();
    const newVendor = new Vendor({
      vendor_id: vendorId,
      shop_name: shopName,
      owner_name: ownerName,
      email: email.trim().toLowerCase(),
      phone,
      location,
      password: hashedPassword,
    });
    
    await newVendor.save();
    return res.status(201).json({ success: true, message: "Vendor registered successfully" });
  } catch (err) {
    console.error("❌ VENDOR SIGNUP ERROR:", err);
    return res.status(500).json({ message: "Signup failed" });
  }
};

const vendorLogin = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password required" });

    const vendor = await Vendor.findOne({ email: email.toLowerCase() });
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const isMatch = await bcrypt.compare(password, vendor.password);
    if (!isMatch) return res.status(401).json({ message: "Invalid password" });

    const token = jwt.sign(
      { id: vendor._id || vendor.vendor_id, role: "vendor" },
      process.env.JWT_SECRET || "messato_secret",
      { expiresIn: process.env.JWT_EXPIRES || "7d" }
    );

    res.json({
      success: true,
      token,
      vendor: {
        id: vendor._id || vendor.vendor_id,
        shopName: vendor.shop_name,
        shop_name: vendor.shop_name,
        owner_name: vendor.owner_name,
        email: vendor.email,
        phone: vendor.phone,
        location: vendor.location,
        is_active: vendor.is_active,
        breakfast: vendor.breakfast,
        lunch: vendor.lunch,
        dinner: vendor.dinner,
        status: vendor.status,
        reject_reason: vendor.reject_reason,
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
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });
    const vendorObjId = mongoose.Types.ObjectId.isValid(vendorId)
      ? new mongoose.Types.ObjectId(vendorId)
      : vendorId;

    const totalOrders = await Order.countDocuments({ vendor_id: vendorObjId });
    
    const statusRows = await Order.aggregate([
      { $match: { vendor_id: vendorObjId } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]);
    
    const orderStatus = {};
    let delivered = 0, pending = 0;
    statusRows.forEach((row) => {
      orderStatus[row._id] = row.count;
      if (row._id && row._id.toLowerCase() === "delivered") delivered = row.count;
      if (row._id && row._id.toLowerCase() === "pending") pending = row.count;
    });

    const revenueRows = await Order.aggregate([
      { $match: { vendor_id: vendorObjId, status: "Delivered" } },
      { $group: { _id: null, revenue: { $sum: "$total_amount" } } }
    ]);
    const revenue = revenueRows.length ? revenueRows[0].revenue : 0;

    const orders = await Order.find({ vendor_id: vendorObjId });
    const ordersByTime = {};
    orders.forEach(o => {
        const day = new Date(o.created_at).toLocaleDateString("en-IN", { day:"2-digit", month:"short" });
        ordersByTime[day] = (ordersByTime[day] || 0) + 1;
    });

    const monthlyRevenueMap = {};
    orders.forEach(o => {
        if(o.status === 'Delivered') {
            const m = new Date(o.created_at).toLocaleDateString("en-US", { month:"short", year:"numeric" });
            monthlyRevenueMap[m] = (monthlyRevenueMap[m] || 0) + (Number(o.total_amount) || 0);
        }
    });
    const monthlyRevenue = Object.keys(monthlyRevenueMap).map(k => ({ month: k, revenue: monthlyRevenueMap[k] }));

    const reviews = await Review.find({ vendor_id: vendorId }).populate('user_id', 'name').sort({ created_at: -1 }).limit(5);
    const formattedReviews = reviews.map(r => ({
        rating: r.rating,
        comment: r.comment,
        user_name: r.user_id ? r.user_id.name : null
    }));

    res.json({
      totalOrders,
      delivered, pending,
      revenue,
      orderStatus, ordersByTime,
      monthlyRevenue,
      reviews: formattedReviews,
    });
  } catch (err) {
    console.error("❌ DASHBOARD ERROR:", err);
    res.status(500).json({ message: "Dashboard fetch failed" });
  }
};

const addMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope, category,
      menu_date, tiffin_items, latitude, longitude,
    } = req.body;

    if (!name?.trim()) return res.status(400).json({ message: "Food name is required" });
    if (!mealType) return res.status(400).json({ message: "Meal type is required" });
    if (!menuScope || !["Daily","Weekly","Monthly"].includes(menuScope))
      return res.status(400).json({ message: "Scope must be Daily, Weekly, or Monthly" });

    const dateCheck = validateMenuDate(menu_date);
    if (!dateCheck.valid) return res.status(403).json({ message: dateCheck.message });

    const check = isMenuEditAllowed(mealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    const files = req.files || [];
    if (files.length === 0) return res.status(400).json({ message: "At least one image is required" });
    const imageUrls = files.map(file => `/uploads/${file.filename}`);

    const { dayOfWeek, monthName } = deriveDateFields(menu_date);
    const parsedMonthName = menuScope === "Monthly" ? monthName : null;

    let parsedTiffinItems = "[]";
    if (tiffin_items) {
      try { JSON.parse(tiffin_items); parsedTiffinItems = tiffin_items; }
      catch { parsedTiffinItems = "[]"; }
    }

    const newMenu = new Menu({
        vendor_id: vendorId,
        name: name.trim(),
        description: description || null,
        price: price ? Number(price) : null,
        cuisine: cuisine || null,
        category: category || null,
        meal_type: mealType,
        food_type: foodType || "Veg",
        is_available: true,
        menu_scope: menuScope,
        day_of_week: dayOfWeek,
        month_name: parsedMonthName,
        menu_date,
        latitude: latitude ? Number(latitude) : null,
        longitude: longitude ? Number(longitude) : null,
        image: JSON.stringify(imageUrls),
        tiffin_items: parsedTiffinItems
    });

    await newMenu.save();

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

const getMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const rows = await Menu.find({ vendor_id: vendorId }).sort({ menu_date: 1, meal_type: 1 });

    const formattedRows = rows.map(row => {
      let images = [];
      if (row.image) {
        try {
          const parsed = JSON.parse(row.image);
          images = Array.isArray(parsed) ? parsed : [row.image];
        } catch {
          images = [row.image];
        }
      }
      const backendUrl = getBackendBaseUrl(req);
      const prefixedImages = images.map(img => 
        img && !img.startsWith("http") ? `${backendUrl}${img.startsWith("/") ? "" : "/"}${img}` : img
      );
      
      const rowObj = row.toObject ? row.toObject() : row;
      return { ...rowObj, id: rowObj._id, image: prefixedImages[0] || null, images: prefixedImages };
    });

    return res.status(200).json(formattedRows);
  } catch (err) {
    console.error("GET MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to fetch menu" });
  }
};

const getVendorMenu = getMenu;

const updateMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId = req.params.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const existing = await Menu.findOne({ _id: menuId, vendor_id: vendorId });
    if (!existing) return res.status(404).json({ message: "Menu item not found" });

    let existingDate = existing.menu_date;
    if (existingDate && typeof existingDate === "object") {
        existingDate = existingDate.toISOString().split("T")[0];
    }

    if (existingDate <= todayStr()) {
      return res.status(403).json({ message: "Cannot edit today's or past menu items" });
    }

    const {
      name, description, price, cuisine,
      foodType, mealType, menuScope, category,
      menu_date, tiffin_items, latitude, longitude,
    } = req.body;

    const targetDate = menu_date || existingDate;

    if (menu_date) {
      const dateCheck = validateMenuDate(menu_date);
      if (!dateCheck.valid) return res.status(403).json({ message: dateCheck.message });
    }

    const targetMealType = mealType || existing.meal_type;
    const check = isMenuEditAllowed(targetMealType);
    if (!check.allowed) return res.status(403).json({ message: check.message });

    const targetScope = menuScope || existing.menu_scope;
    const { dayOfWeek, monthName } = deriveDateFields(targetDate);
    const parsedMonthName = targetScope === "Monthly" ? monthName : null;

    let imageUrls = null;
    if (req.files && req.files.length > 0) {
      imageUrls = req.files.map(file => `/uploads/${file.filename}`);
    }

    let parsedTiffinItems = undefined;
    if (tiffin_items !== undefined) {
      try { JSON.parse(tiffin_items); parsedTiffinItems = tiffin_items; }
      catch { parsedTiffinItems = "[]"; }
    }

    const updates = {
        name: name || existing.name,
        description: description || existing.description,
        price: price ? Number(price) : existing.price,
        cuisine: cuisine || existing.cuisine,
        category: category || existing.category,
        meal_type: mealType || existing.meal_type,
        food_type: foodType || existing.food_type,
        menu_scope: targetScope,
        day_of_week: dayOfWeek,
        month_name: parsedMonthName,
        menu_date: targetDate,
        latitude: latitude ? Number(latitude) : existing.latitude,
        longitude: longitude ? Number(longitude) : existing.longitude,
        updated_at: new Date()
    };

    if (imageUrls) updates.image = JSON.stringify(imageUrls);
    if (parsedTiffinItems !== undefined) updates.tiffin_items = parsedTiffinItems;

    await Menu.updateOne({ _id: menuId, vendor_id: vendorId }, { $set: updates });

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

const deleteMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId = req.params.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const item = await Menu.findOne({ _id: menuId, vendor_id: vendorId });
    if (!item) return res.status(404).json({ message: "Menu item not found" });

    let itemDate = item.menu_date;
    if (itemDate && typeof itemDate === "object") {
        itemDate = itemDate.toISOString().split("T")[0];
    }

    if (itemDate <= todayStr()) {
      return res.status(403).json({ message: "Cannot delete today's or past menu items" });
    }

    await Menu.deleteOne({ _id: menuId, vendor_id: vendorId });
    return res.status(200).json({ success: true, message: "Menu item deleted successfully" });

  } catch (err) {
    console.error("DELETE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to delete menu item" });
  }
};

const rescheduleMenu = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const menuId = req.params.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const { menu_date, day_of_week, month_name } = req.body;

    if (!menu_date) return res.status(400).json({ message: "New menu_date is required" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(menu_date)) {
      return res.status(400).json({ message: "Date must be YYYY-MM-DD" });
    }

    if (menu_date <= todayStr()) {
      return res.status(400).json({ message: "New date must be tomorrow or later" });
    }

    const item = await Menu.findOne({ _id: menuId, vendor_id: vendorId });
    if (!item) return res.status(404).json({ message: "Menu item not found" });

    const { dayOfWeek, monthName } = deriveDateFields(menu_date);
    const parsedDayOfWeek = day_of_week || dayOfWeek;
    const scope = item.menu_scope;
    const parsedMonthName = scope === "Monthly" ? (month_name || monthName) : null;

    await Menu.updateOne(
      { _id: menuId, vendor_id: vendorId },
      { $set: { menu_date, day_of_week: parsedDayOfWeek, month_name: parsedMonthName, updated_at: new Date() } }
    );

    return res.status(200).json({
      success: true,
      message: `Menu rescheduled to ${menu_date}`,
      menu_date,
      day_of_week: parsedDayOfWeek,
      month_name: parsedMonthName,
    });

  } catch (err) {
    console.error("RESCHEDULE MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to reschedule menu item" });
  }
};

const getVendorOrders = async (req, res) => {
  try {
    if (!req.auth?.id) return res.status(401).json({ message: "Vendor not logged in" });
    const vendorId = req.auth.id;

    const orders = await Order.find({ vendor_id: vendorId })
        .populate('user_id', 'name user_number')
        .sort({ created_at: -1 });

    const orderMap = new Map();
    for (const order of orders) {
      if (!orderMap.has(order._id.toString())) {
        orderMap.set(order._id.toString(), {
          id: order._id,
          user_id: order.user_id ? order.user_id._id : null,
          order_status: order.status,
          payment_status: order.payment_status,
          payment_method: order.payment_method,
          amount: Number(order.total_amount) || 0,
          item_total: Number(order.item_total) || 0,
          delivery_charge: Number(order.delivery_charge) || 0,
          handling_charge: Number(order.handling_charge) || 0,
          gst_amount: Number(order.gst_amount) || 0,
          address: order.address,
          latitude: order.latitude ?? null,
          longitude: order.longitude ?? null,
          created_at: order.created_at,
          delivery_otp: order.delivery_otp,
          meal_type: order.meal_time ? order.meal_time.toLowerCase() : null,
          user_name: order.user_id ? order.user_id.name : null,
          phone: order.user_id ? order.user_id.user_number : null,
          items: [],
        });
      }

      const backendUrl = getBackendBaseUrl(req);
      for (const item of order.items || []) {
        let imageUrl = item.image || null;
        if (imageUrl) {
          try {
            const parsed = JSON.parse(imageUrl);
            const first = Array.isArray(parsed) ? parsed[0] : parsed;
            imageUrl = String(first);
          } catch {
            // Keep the stored image URL when it is not JSON-encoded.
          }
          if (imageUrl && !imageUrl.startsWith("http")) {
            imageUrl = `${backendUrl}/${imageUrl.replace(/^\/+/, "")}`;
          }
        }
        orderMap.get(order._id.toString()).items.push({
          name: item.name,
          price: Number(item.price) || 0,
          quantity: Number(item.quantity) || 0,
          image: imageUrl,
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
    const orderId = req.params.id;
    let { order_status, reason, payment_type, cod_payment_type } = req.body;
    const codPayMode = payment_type || cod_payment_type;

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
      pending: ["accepted","cancelled"],
      accepted: ["preparing","cancelled"],
      preparing: ["out_for_delivery"],
      out_for_delivery: ["arriving","delivered"],
      arriving: ["delivered"],
    };

    const formattedStatus = order_status?.toLowerCase().trim().replaceAll(" ", "_");
    const nextStatus = STATUS_MAP[formattedStatus];
    if (!nextStatus) return res.status(400).json({ message: `Invalid status: ${order_status}` });

    const order = await Order.findOne({ _id: orderId, vendor_id: vendorId });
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

    const updates = { status: nextStatus, reject_reason: reason || null, updated_at: new Date() };
    if (nextStatus === "Cancelled" && reason) {
      updates.cancel_reason = reason;
    }

    const wasCOD = order.payment_method === "COD";
    let isCashCOD = false;

    if (nextStatus === "Delivered" && wasCOD) {
      if (!codPayMode) return res.status(400).json({ message: "Select payment method (cash / qr)" });
      if (codPayMode === "cash") {
        updates.payment_status = "Paid";
        isCashCOD = true;
      }
      if (codPayMode === "qr") {
        updates.payment_method = "UPI";
        updates.payment_status = "Paid";
      }
    }

    if (nextStatus === "Delivered") {
      const commissionPct = Number(order.commission_percentage || 10);
      const totalAmount = Number(order.total_amount) || 0;
      const adminCommission = parseFloat(((totalAmount * commissionPct) / 100).toFixed(2));
      const vendorEarning = parseFloat((totalAmount - adminCommission).toFixed(2));

      updates.vendor_earning = vendorEarning;
      updates.admin_commission = adminCommission;
      updates.commission_percentage = commissionPct;
      updates.delivered_at = new Date();
      updates.cod_commission_status = isCashCOD ? "Pending" : "NA";

      await Order.updateOne({ _id: orderId }, { $set: updates });

      if (isCashCOD) {
        await VendorWalletTransaction.create({
          vendor_id: vendorId,
          order_id: orderId,
          type: "COD_COMMISSION",
          amount: adminCommission,
          credit: 0,
          debit: 0,
          status: "Pending",
          settlement_status: "Pending",
          notes: `COD cash — ₹${adminCommission} commission due to admin (Order #${orderId})`,
          source: "SYSTEM",
        });
        await VendorWalletTransaction.create({
          vendor_id: vendorId,
          order_id: orderId,
          type: "ONLINE_EARNING",
          amount: vendorEarning,
          credit: vendorEarning,
          debit: 0,
          status: "Completed",
          notes: `COD cash earning 90% — Order #${orderId}`,
          source: "SYSTEM",
        });
      } else {
        await VendorWalletTransaction.create({
          vendor_id: vendorId,
          order_id: orderId,
          type: "ONLINE_EARNING",
          amount: vendorEarning,
          credit: vendorEarning,
          debit: 0,
          status: "Completed",
          notes: `Online earning 90% — Order #${orderId}`,
          source: "SYSTEM",
        });
      }
    } else {
      await Order.updateOne({ _id: orderId }, { $set: updates });
    }

    if (req.io) req.io.to(`order_${orderId}`).emit("orderStatusUpdated", { orderId, status: nextStatus });
    return res.json({ success: true, message: "Order status updated", newStatus: nextStatus });

  } catch (err) {
    console.error("❌ UPDATE ORDER STATUS ERROR:", err);
    return res.status(500).json({ message: "Failed to update order status", error: err.message });
  }
};

const deleteOrder = async (req, res) => {
  const { id } = req.params;
  await Order.findByIdAndDelete(id);
  res.json({ message: "Order deleted" });
};

const getVendorOrderDetails = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId = req.params.id;

    const order = await Order.findOne({ _id: orderId, vendor_id: vendorId }).populate('user_id', 'name user_number');
    if (!order) return res.status(404).json({ message: "Order not found" });

    const items = order.items || [];

    const formattedOrder = {
        id: order._id,
        status: order.status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        total_amount: order.total_amount,
        item_total: order.item_total,
        delivery_charge: order.delivery_charge,
        handling_charge: order.handling_charge,
        gst_amount: order.gst_amount,
        address: order.address,
        created_at: order.created_at,
        user_name: order.user_id ? order.user_id.name : null,
        phone: order.user_id ? order.user_id.user_number : null,
        items: items.map(item => {
            let images = [];
            if (item.image) {
                try {
                const parsed = JSON.parse(item.image);
                images = Array.isArray(parsed) ? parsed : [item.image];
                } catch {
                images = item.image.includes(",") ? item.image.split(",") : [item.image];
                }
            }
            const backendUrl = getBackendBaseUrl(req);
            images = images.map(img =>
                img.startsWith("http")
                ? img
                : `${backendUrl}/${img.replace(/^\/+/, "")}`
            );
            return {
                quantity: item.quantity,
                price: item.price,
                name: item.name,
                image: images[0] || null,
                images
            };
        })
    };

    res.json(formattedOrder);
  } catch (err) {
    console.error("Vendor order details error:", err);
    res.status(500).json({ message: "Failed to fetch order details" });
  }
};

const saveVendorProfile = async (req, res) => {
  try {
    const mongoVendorId = req.auth?.id;
    if (!mongoVendorId) return res.status(401).json({ message: "Unauthorized" });

    const vendor = await Vendor.findById(mongoVendorId);
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const vendorId = vendor.vendor_id;
    const isAlreadyApproved = vendor.status === "approved";

    const body = req.body || {};
    const {
      shopName, ownerName, email, mobile,
      alternateMobile, alt_mobile,
      experience, description, fullAddress,
      location: detectedLocation, town, pincode, zip, radius,
      pureVeg, nonVeg, jainFood, satvik, specialDiet,
      cuisine, onionGarlic, operatingDays, fssaiNumber,
      aadhaarNumber, panNumber,
      accountHolder, bankName, accountNumber, ifsc, branch,
      latitude, longitude, city, area, mealType, dailyCapacity,
    } = body;

    const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
    const toBool = (v) => v === "true" || v === true || v === "1" || v === 1;

    let parsedMealType = null;
    if (has("mealType")) {
      try {
        parsedMealType = typeof mealType === "string" ? JSON.parse(mealType) : mealType;
      } catch {
        parsedMealType = null;
      }
    }

    const files = req.files || {};
    const profileImage = files?.profileImage?.[0]?.filename ? `/uploads/${files.profileImage[0].filename}` : undefined;
    const fssaiCert = files?.fssaiCert?.[0]?.filename ? `/uploads/${files.fssaiCert[0].filename}` : undefined;
    const gstCert = files?.gstCert?.[0]?.filename ? `/uploads/${files.gstCert[0].filename}` : undefined;
    const shopAct = (files?.shopAct?.[0]?.filename || files?.ownerId?.[0]?.filename)
      ? `/uploads/${(files?.shopAct?.[0]?.filename || files?.ownerId?.[0]?.filename)}`
      : undefined;
    const aadhaarDoc = files?.aadhaarDoc?.[0]?.filename ? `/uploads/${files.aadhaarDoc[0].filename}` : undefined;
    const panDoc = files?.panDoc?.[0]?.filename ? `/uploads/${files.panDoc[0].filename}` : undefined;

    const profileData = { vendor_id: vendorId };
    if (has("shopName")) profileData.shop_name = shopName || null;
    if (has("ownerName")) profileData.owner_name = ownerName || null;
    if (has("email")) profileData.email = email || null;
    if (has("mobile")) profileData.mobile = mobile || null;
    if (has("alternateMobile") || has("alt_mobile")) {
      profileData.alt_mobile = alternateMobile ?? alt_mobile ?? null;
    }
    if (has("experience")) profileData.experience = experience || null;
    if (has("description")) profileData.description = description || null;
    if (has("location") || has("fullAddress")) {
      profileData.location = detectedLocation || fullAddress || null;
    }
    if (has("town")) profileData.town = town || null;
    if (has("pincode") || has("zip")) profileData.pincode = pincode || zip || null;
    if (has("radius")) profileData.service_radius = radius || null;
    if (has("dailyCapacity")) profileData.daily_capacity = dailyCapacity ? Number(dailyCapacity) : null;
    if (has("latitude") && latitude !== "") profileData.latitude = Number(latitude);
    if (has("longitude") && longitude !== "") profileData.longitude = Number(longitude);
    if (has("pureVeg")) profileData.pure_veg = toBool(pureVeg);
    if (has("nonVeg")) profileData.non_veg = toBool(nonVeg);
    if (has("jainFood")) profileData.jain_food = toBool(jainFood);
    if (has("satvik")) profileData.satvik = toBool(satvik);
    if (has("specialDiet")) profileData.special_diet = toBool(specialDiet);
    if (parsedMealType) {
      profileData.meal_type = JSON.stringify(parsedMealType);
      profileData.breakfast = !!parsedMealType.breakfast;
      profileData.lunch = !!parsedMealType.lunch;
      profileData.dinner = !!parsedMealType.dinner;
    }
    if (has("cuisine")) profileData.cuisine = cuisine || null;
    if (has("onionGarlic")) profileData.onion_garlic = onionGarlic || null;
    if (has("operatingDays")) profileData.operating_days = operatingDays || null;
    if (has("fssaiNumber")) profileData.fssai_number = fssaiNumber || null;
    if (has("aadhaarNumber")) profileData.aadhaar_number = aadhaarNumber || null;
    if (has("panNumber")) profileData.pan_number = panNumber || null;
    if (has("accountHolder")) profileData.account_holder = accountHolder || null;
    if (has("bankName")) profileData.bank_name = bankName || null;
    if (has("accountNumber")) profileData.account_number = accountNumber || null;
    if (has("ifsc")) profileData.ifsc_code = ifsc || null;
    if (has("branch")) profileData.branch_name = branch || null;

    if (profileImage) profileData.profile_image = profileImage;
    if (fssaiCert) profileData.fssai_certificate = fssaiCert;
    if (gstCert) profileData.gst_certificate = gstCert;
    if (shopAct) profileData.shop_act_license = shopAct;
    if (aadhaarDoc) profileData.aadhaar_doc = aadhaarDoc;
    if (panDoc) profileData.pan_doc = panDoc;

    await VendorProfile.findOneAndUpdate(
      { vendor_id: vendorId },
      { $set: profileData },
      { upsert: true }
    );

    const vendorUpdates = {};
    if (has("shopName") && shopName) vendorUpdates.shop_name = shopName;
    if (has("ownerName") && ownerName) vendorUpdates.owner_name = ownerName;
    if (has("mobile") && mobile) vendorUpdates.phone = mobile;
    if (has("latitude") && latitude !== "") vendorUpdates.latitude = Number(latitude);
    if (has("longitude") && longitude !== "") vendorUpdates.longitude = Number(longitude);
    if (has("location") || has("fullAddress")) vendorUpdates.location = detectedLocation || fullAddress || null;
    if (has("city") || has("town")) vendorUpdates.city = city || town || null;
    if (has("area")) vendorUpdates.area = area || null;
    if (parsedMealType) {
      vendorUpdates.breakfast = !!parsedMealType.breakfast;
      vendorUpdates.lunch = !!parsedMealType.lunch;
      vendorUpdates.dinner = !!parsedMealType.dinner;
    }
    if (!isAlreadyApproved) {
      vendorUpdates.status = "pending";
      vendorUpdates.reject_reason = null;
    }

    if (Object.keys(vendorUpdates).length > 0) {
      await Vendor.findByIdAndUpdate(mongoVendorId, { $set: vendorUpdates });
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
    
    const delivered = await Order.find({ vendor_id: vendorId, status: 'Delivered' });
    const revenue = delivered.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
    
    const totalOrders = await Order.countDocuments({ vendor_id: vendorId });
    const pendingOrders = await Order.countDocuments({ vendor_id: vendorId, status: 'Pending' });
    const completedOrders = delivered.length;

    const recentOrders = await Order.find({ vendor_id: vendorId }).populate('user_id', 'name').sort({ created_at: -1 }).limit(5);

    res.json({
      revenue,
      totalOrders,
      pendingOrders,
      completedOrders,
      recentOrders: recentOrders.map(o => ({
          id: o._id,
          customer: o.user_id ? o.user_id.name : null,
          status: o.status,
          amount: o.total_amount
      })),
    });
  } catch (err) {
    console.error("❌ GET VENDOR REPORTS ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor reports" });
  }
};

const getVendorPayments = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const payments = await Order.find({ vendor_id: vendorId })
      .populate("user_id", "name")
      .sort({ created_at: -1 });
    
    const formatted = payments.map(p => ({
        payment_id: p.razorpay_payment_id || p.razorpay_order_id || p._id,
        order_id: p._id,
        customer_name: p.user_id?.name || "Customer",
        amount: p.total_amount,
        vendor_earning: p.vendor_earning,
        payment_method: p.payment_method,
        payment_mode: p.payment_method === "COD" ? "Cash on Delivery" : "Online",
        payment_status: p.payment_status,
        delivery_status: p.status,
        txn_id: p.razorpay_payment_id,
        address: p.address,
        paidAt: p.created_at ? new Date(p.created_at).toLocaleString("en-IN") : null,
        orderTime: p.created_at ? new Date(p.created_at).toLocaleString("en-IN") : null
    }));

    res.json(formatted);
  } catch (err) {
    console.error("❌ GET PAYMENTS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch payments" });
  }
};

const getVendorEarningsDashboard = async (req, res) => {
  try {
      const vendorId = req.auth.id;
      const delivered = await Order.find({ vendor_id: vendorId, status: 'Delivered' });
      const totalEarned = delivered.reduce((sum, o) => sum + (Number(o.vendor_earning) || 0), 0);
      
      const recentOrders = await Order.find({ vendor_id: vendorId }).sort({ created_at: -1 }).limit(5).select('_id total_amount status created_at');
      
      // Simple aggregation for weekly grouping
      const weekly = []; // For brevity, can be expanded if needed by mapping over dates
      
      res.json({ totalEarned, recentOrders, weekly });
  } catch(err) {
      res.status(500).json({ message: "Error" });
  }
};

const markOrderDelivered = async (req, res) => {
  try {
    const vendorId = req.auth.id;
    const orderId = req.params.id || req.body.orderId;
    const order = await Order.findById(orderId);

    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.vendor_id.toString() !== vendorId.toString() && order.vendor_id !== vendorId) return res.status(403).json({ message: "Not your order" });
    if (order.status === "Delivered") return res.status(400).json({ message: "Already delivered" });

    const totalAmount = Number(order.total_amount);
    const adminCommission = parseFloat((totalAmount * 10 / 100).toFixed(2));
    const vendorEarning = parseFloat((totalAmount - adminCommission).toFixed(2));
    const isCOD = order.payment_method === "COD";

    order.status = 'Delivered';
    order.vendor_earning = vendorEarning;
    order.admin_commission = adminCommission;
    order.commission_percentage = 10;
    order.delivered_at = new Date();
    order.cod_commission_status = isCOD ? "Pending" : "NA";
    
    await order.save();

    const txn = new VendorWalletTransaction({
      vendor_id: vendorId,
      order_id: orderId,
      type: isCOD ? "COD_COMMISSION" : "ONLINE_EARNING",
      amount: isCOD ? adminCommission : vendorEarning,
      credit: isCOD ? vendorEarning : vendorEarning,
      debit: 0,
      status: "Completed",
      settlement_status: isCOD ? "Pending" : "Completed",
      notes: `Order #${orderId}`,
      source: "SYSTEM",
    });
    await txn.save();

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
    
    const d = new Date(firstDate);
    const weekNumber = Math.ceil((d.getDate() - d.getDay() + 1) / 7);

    await Menu.deleteMany({ vendor_id: vendorId, menu_scope: 'Weekly', week_number: weekNumber });

    for (const item of weeklyItems) {
      const { dayOfWeek, monthName } = deriveDateFields(item.menu_date);
      const newMenu = new Menu({
          vendor_id: vendorId,
          name: item.name,
          description: item.description || null,
          price: item.price,
          cuisine: item.cuisine || null,
          meal_type: item.mealType,
          food_type: item.foodType || "Veg",
          menu_scope: 'Weekly',
          day_of_week: dayOfWeek,
          week_number: weekNumber,
          month_name: monthName,
          menu_date: item.menu_date,
          image: JSON.stringify(item.images || [])
      });
      await newMenu.save();
    }
    return res.status(201).json({ success: true, message: "Weekly menu saved", weekNumber });
  } catch (err) {
    console.error("WEEKLY MENU ERROR:", err);
    return res.status(500).json({ message: "Failed to save weekly menu" });
  }
};

const toggleVendorActive = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    if (!vendorId) return res.status(401).json({ message: "Vendor not logged in" });

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const newStatus = typeof req.body?.is_active !== "undefined"
      ? Boolean(req.body.is_active)
      : !vendor.is_active;

    await Vendor.findByIdAndUpdate(vendorId, { $set: { is_active: newStatus } });

    return res.status(200).json({ 
      success: true, 
      isActive: newStatus,
      message: `Vendor is now ${newStatus ? 'Online' : 'Offline'}`
    });

  } catch (err) {
    console.error("TOGGLE ACTIVE ERROR:", err);
    return res.status(500).json({ message: "Failed to toggle status" });
  }
};

const toggleVendorMeal = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const { meal, value } = req.body;
    if (!["breakfast", "lunch", "dinner"].includes(meal)) {
      return res.status(400).json({ message: "Invalid meal type" });
    }
    const boolVal = Boolean(value);
    const vendor = await Vendor.findByIdAndUpdate(
      vendorId,
      { $set: { [meal]: boolVal } },
      { new: true }
    );
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    await VendorProfile.findOneAndUpdate(
      { vendor_id: vendor.vendor_id },
      { $set: { [meal]: boolVal } }
    );

    res.json({ success: true, [meal]: boolVal });
  } catch (err) {
    console.error("TOGGLE MEAL ERROR:", err);
    res.status(500).json({ message: "Failed to toggle meal" });
  }
};

const updateVendorQuickProfile = async (req, res) => {
  try {
    const vendorId = req.auth?.id;
    const { shop_name, owner_name, phone, location, city, area } = req.body;
    const vendorUpdates = {};
    if (shop_name !== undefined) vendorUpdates.shop_name = shop_name;
    if (owner_name !== undefined) vendorUpdates.owner_name = owner_name;
    if (phone !== undefined) vendorUpdates.phone = phone;
    if (location !== undefined) vendorUpdates.location = location;
    if (city !== undefined) vendorUpdates.city = city;
    if (area !== undefined) vendorUpdates.area = area;

    const vendor = await Vendor.findByIdAndUpdate(
      vendorId,
      { $set: vendorUpdates },
      { new: true }
    );
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const profileUpdates = {};
    if (shop_name !== undefined) profileUpdates.shop_name = shop_name;
    if (owner_name !== undefined) profileUpdates.owner_name = owner_name;
    if (phone !== undefined) profileUpdates.mobile = phone;
    if (location !== undefined) profileUpdates.location = location;
    if (city !== undefined) profileUpdates.town = city;
    if (Object.keys(profileUpdates).length > 0) {
      await VendorProfile.findOneAndUpdate(
        { vendor_id: vendor.vendor_id },
        { $set: profileUpdates }
      );
    }

    res.json({ success: true, message: "Settings updated" });
  } catch (err) {
    console.error("QUICK PROFILE UPDATE ERROR:", err);
    res.status(500).json({ message: "Failed to update settings" });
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
  toggleVendorActive,
  toggleVendorMeal,
  updateVendorQuickProfile
};