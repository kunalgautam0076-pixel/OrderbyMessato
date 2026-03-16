const express = require("express");
const router = express.Router();
const mysql = require("mysql2/promise");
const { URL } = require("url");
require("dotenv").config();
const controller = require("../controllers/orderController");
const { updateOrderStatus } = require("../controllers/vendorController");


const verifyToken = require("../middleware/verifytoken");

/* =========================
   DB SETUP
========================= */
const dbUrl = new URL(process.env.MYSQL_SERVICE_URL);

const db = mysql.createPool({
  host: dbUrl.hostname,
  port: dbUrl.port,
  user: dbUrl.username,
  password: dbUrl.password,
  database: dbUrl.pathname.replace("/", ""),
  ssl: { rejectUnauthorized: false },
});

console.log("✅ orderRoutes loaded (JWT based)");



/* =========================
   TIME VALIDATION FUNCTION
========================= */
const isMealAllowed = (mealType) => {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 11 && mealType === "Breakfast") return false;
  if (hour >= 11 && hour < 17 && mealType === "Lunch") return false;
  if (hour >= 17 && mealType === "Dinner") return false;

  return true;
};

router.get("/my-orders", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;

    const [orders] = await db.query(
      `
      SELECT *
      FROM orders
      WHERE user_id = ?
      ORDER BY id DESC
      `,
      [userId]
    );

    for (const order of orders) {
      const [items] = await db.query(
        `
        SELECT
          oi.quantity,
          oi.price,
          m.name,
          m.image
        FROM order_items oi
        LEFT JOIN menu m ON oi.menu_id = m.id
        WHERE oi.order_id = ?
        `,
        [order.id]
      );

      order.items = Array.isArray(items)
        ? items.map(item => {
            let images = [];

            if (item.image) {
              // ✅ Try JSON parse (for multiple images stored as JSON)
              try {
                const parsed = JSON.parse(item.image);
                images = Array.isArray(parsed) ? parsed : [item.image];
              } catch {
                // ✅ Comma separated OR single image
                images = item.image.includes(",")
                  ? item.image.split(",")
                  : [item.image];
              }
            }

            // ✅ Convert to full URL
            images = images.map(img =>
              img.startsWith("http")
                ? img
                : `https://messatoweb-beryl.vercel.app/${img.replace(/^\/+/, "")}`
            );

            return {
              ...item,

              // 🔥 keep backward compatibility
              image: images[0] || null,

              // ⭐ new field for multiple images
              images
            };
          })
        : [];
    }
     orders.forEach(order => {
  if (order.created_at) {
    const utc = new Date(order.created_at);

    order.created_at_ist = utc.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
});
    res.json(orders);
  } catch (err) {
    console.error("❌ Get orders error:", err);
    res.status(500).json({ message: "Server error" });
  }
});





/* =========================
   PLACE ORDER
========================= */
router.post("/place", verifyToken, async (req, res) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const userId = req.auth.id;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized user" });
    }

    let {
      cart,
      total_amount,
      meal_time,
      address,
      order_date,
      payment_method,
      order_type,
      totalAmount,
      latitude,
      longitude
    } = req.body;

    latitude = latitude ?? null;
    longitude = longitude ?? null;

    /* ================= FALLBACKS ================= */

    total_amount = Number(total_amount ?? totalAmount ?? 0);
    payment_method = payment_method ?? "COD";
    order_type = order_type ?? "One-Time";

    if (payment_method === "ONLINE") {
      payment_method = "Razorpay";
    }

    const allowedOrderTypes = ["One-Time", "Subscription"];
    if (!allowedOrderTypes.includes(order_type)) {
      order_type = "One-Time";
    }

    /* ================= VALIDATION ================= */

    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ message: "Cart is empty" });
    }

    const vendor_id = cart[0].vendor_id;

    if (!vendor_id) {
      return res.status(400).json({ message: "Vendor not found" });
    }

    /* ================= ADDRESS ================= */

    if (!address) {
      const [[user]] = await connection.query(
        "SELECT location FROM users WHERE id = ?",
        [userId]
      );

      if (latitude == null || longitude == null) {
        return res.status(400).json({
          message: "User location coordinates missing"
        });
      }

      if (!user?.location) {
        return res.status(400).json({
          message: "User address not found"
        });
      }

      address = user.location;
    }

    /* ================= MEAL TIME ================= */

    if (!meal_time) {
      return res.status(400).json({ message: "Meal time missing" });
    }

    /* ================= TIME CHECK ================= */

    if (!isMealAllowed(meal_time)) {
      await connection.rollback();
      connection.release();

      return res.status(400).json({
        message: "This meal is out of stock for current time"
      });
    }

    /* ================= ORDER DATE ================= */

    if (!order_date) {
      order_date = new Date().toISOString().slice(0, 10);
    }

    /* ================= BILL CALCULATION ================= */

    const [configRows] = await connection.query(`SELECT * FROM app_config`);

    const config = {};
    configRows.forEach(c => {
      config[c.key] = Number(c.value) || 0;
    });

    let itemTotal = 0;

    cart.forEach(item => {
      itemTotal += Number(item.price || 0) * Number(item.quantity || 0);
    });

    const deliveryCharge = Number(config.delivery_charge || 0);
    const handlingCharge = Number(config.handling_charge || 0);
    const gstPercent = Number(config.gst_percent || 0);

    const gst = (itemTotal * gstPercent) / 100;

    total_amount = itemTotal + deliveryCharge + handlingCharge + gst;

    /* ================= STATUS LOGIC ================= */

    let payment_status = "Pending";
    let order_status = "Preparing";   // FIXED FOR COD

    /* ================= INSERT ORDER ================= */

    const [orderResult] = await connection.query(
      `INSERT INTO orders (
        user_id,
        vendor_id,
        total_amount,
        item_total,
        delivery_charge,
        handling_charge,
        gst_amount,
        meal_time,
        address,
        latitude,
        longitude,
        order_date,
        payment_status,
        payment_method,
        order_type,
        status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        vendor_id,
        total_amount,
        itemTotal,
        deliveryCharge,
        handlingCharge,
        gst,
        meal_time,
        address,
        latitude,
        longitude,
        order_date,
        payment_status,
        payment_method,
        order_type,
        order_status
      ]
    );

    const orderId = orderResult.insertId;

    /* ================= ORDER ITEMS ================= */

    const orderItems = cart.map(item => [
      orderId,
      item.id,
      item.quantity,
      item.price
    ]);

    await connection.query(
      `INSERT INTO order_items (order_id, menu_id, quantity, price)
       VALUES ?`,
      [orderItems]
    );

    await connection.commit();

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order_id: orderId
    });

  } catch (err) {
    await connection.rollback();
    console.error("Place order error:", err);

    res.status(500).json({
      message: "Unable to place order",
      error: err.message
    });
  } finally {
    connection.release();
  }
});
// router.post("/place", verifyToken, async (req, res) => {
//   const connection = await db.getConnection();

//   try {
//     await connection.beginTransaction();

//     const userId = req.auth.id;

//     if (!userId) {
//       return res.status(401).json({ message: "Unauthorized user" });
//     }

//  let {
//   cart,
//   total_amount,
//   meal_time,
//   address,
//   order_date,
//   payment_method,
//   order_type,
//   totalAmount,
//   latitude,      // ✅ ADD THIS
//   longitude      // ✅ ADD THIS
// } = req.body;

// // 🔥 SAFETY FIX
// latitude = latitude ?? null;
// longitude = longitude ?? null;
//     /* ================= FALLBACKS ================= */

//     total_amount = Number(total_amount ?? totalAmount ?? 0);
//     payment_method = payment_method ?? "COD";
//     order_type = order_type ?? "One-Time";

//     if (payment_method === "ONLINE") {
//       payment_method = "RAZORPAY";
//     }

//     const allowedOrderTypes = ["One-Time", "Subscription"];
//     if (!allowedOrderTypes.includes(order_type)) {
//       order_type = "One-Time";
//     }

//     /* ================= VALIDATION ================= */

//     if (!Array.isArray(cart) || cart.length === 0) {
//       return res.status(400).json({ message: "Cart is empty" });
//     }

//     const vendor_id = cart[0].vendor_id;

//     if (!vendor_id) {
//       return res.status(400).json({ message: "Vendor not found" });
//     }

//     /* ================= ADDRESS ================= */

//     if (!address) {
//       const [[user]] = await connection.query(
//         "SELECT location FROM users WHERE id = ?",
//         [userId]
//       );

//       // 🔥 If lat/lng missing → try USER_LOCATION from frontend
// if (latitude == null || longitude == null) {
//   console.log("LAT LNG MISSING:", latitude, longitude);
//   return res.status(400).json({
//     message: "User location coordinates missing"
//   });
// }

//       if (!user?.location) {
//         return res.status(400).json({
//           message: "User address not found"
//         });
//       }

//       address = user.location;
//     }

//     /* ================= MEAL TIME ================= */

//     if (!meal_time) {
//       return res.status(400).json({ message: "Meal time missing" });
//     }

//     /* ================= TIME CHECK ================= */

// if (!isMealAllowed(meal_time)) {
//   await connection.rollback();   // 🔥 VERY IMPORTANT
//   connection.release();          // 🔥 VERY IMPORTANT

//   return res.status(400).json({
//     message: "This meal is out of stock for current time"
//   });
// }

//     /* ================= ORDER DATE ================= */

//     if (!order_date) {
//       order_date = new Date().toISOString().slice(0, 10);
//     }

//     /* =====================================================
//        🧾 BILL CALCULATION (THIS WAS MISSING ❗)
//     ===================================================== */

//     const [configRows] = await connection.query(`SELECT * FROM app_config`);

//     const config = {};
//     configRows.forEach(c => config[c.key] = Number(c.value));

//     let itemTotal = 0;

//     cart.forEach(item => {
//       itemTotal += Number(item.price) * Number(item.quantity);
//     });

//     const deliveryCharge = config.delivery_charge || 0;
//     const handlingCharge = config.handling_charge || 0;
//     const gst = (itemTotal * (config.gst_percent || 0)) / 100;

//     total_amount = itemTotal + deliveryCharge + handlingCharge + gst;

// let payment_status = "Pending"; 
// let order_status = "Pending";

// // if (payment_method === "COD") { order_status = "Preparing"; }

    

//     /* ================= INSERT ORDER ================= */

//     const [orderResult] = await connection.query(
//   `INSERT INTO orders (
//     user_id,
//     vendor_id,
//     total_amount,
//     item_total,
//     delivery_charge,
//     handling_charge,
//     gst_amount,
//     meal_time,
//     address,
//     latitude,
//     longitude,
//     order_date,
//     payment_status,
//     payment_method,
//     order_type,
//     status
//   )
//   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
//   [
//     userId,
//     vendor_id,
//     total_amount,
//     itemTotal,
//     deliveryCharge,
//     handlingCharge,
//     gst,
//     meal_time,
//     address,
//     latitude,
//     longitude,
//     order_date,
//     payment_status,
//     payment_method,
//     order_type,
//     order_status
//   ]
// );

//     const orderId = orderResult.insertId;

//     /* ================= ORDER ITEMS ================= */

//     const orderItems = cart.map(item => [
//       orderId,
//       item.id,
//       item.quantity,
//       item.price
//     ]);

//     await connection.query(
//       `INSERT INTO order_items (order_id, menu_id, quantity, price)
//        VALUES ?`,
//       [orderItems]
//     );

//     await connection.commit();

//     res.status(201).json({
//       success: true,
//       message: "Order placed successfully",
//       order_id: orderId
//     });

//   } catch (err) {
//     await connection.rollback();
//     console.error("Place order error:", err);

//     res.status(500).json({
//       message: "Unable to place order",
//       error: err.message
//     });
//   } finally {
//     connection.release();
//   }
// });
// router.post("/place", verifyToken, async (req, res) => {
//   const connection = await db.getConnection();

//   try {
//     await connection.beginTransaction();

//     const userId = req.auth.id;

//     if (!userId) {
//       return res.status(401).json({ message: "Unauthorized user" });
//     }

//     let {
//       cart,
//       total_amount,
//       meal_time,
//       address,
//       order_date,
//       payment_method,
//       order_type,
//       totalAmount,
//       latitude,
//       longitude
//     } = req.body;

//     latitude = latitude ?? null;
//     longitude = longitude ?? null;

//     /* ================= FALLBACKS ================= */

//     total_amount = Number(total_amount ?? totalAmount ?? 0);
//     payment_method = payment_method ?? "COD";
//     order_type = order_type ?? "One-Time";

//     if (payment_method === "ONLINE") {
//       payment_method = "Razorpay";
//     }

//     const allowedOrderTypes = ["One-Time", "Subscription"];
//     if (!allowedOrderTypes.includes(order_type)) {
//       order_type = "One-Time";
//     }

//     /* ================= VALIDATION ================= */

//     if (!Array.isArray(cart) || cart.length === 0) {
//       return res.status(400).json({ message: "Cart is empty" });
//     }

//     const vendor_id = cart[0]?.vendor_id;

//     if (!vendor_id) {
//       return res.status(400).json({ message: "Vendor not found" });
//     }

//     const vendorGroups = {};

//     cart.forEach(item => {
//       if (!vendorGroups[item.vendor_id]) {
//         vendorGroups[item.vendor_id] = [];
//       }

//       vendorGroups[item.vendor_id].push(item);
//     });

//     /* ================= ADDRESS ================= */

//     if (!address) {
//       const [[user]] = await connection.query(
//         "SELECT location FROM users WHERE id = ?",
//         [userId]
//       );

//       if (latitude == null || longitude == null) {
//         return res.status(400).json({
//           message: "User location coordinates missing"
//         });
//       }

//       if (!user?.location) {
//         return res.status(400).json({
//           message: "User address not found"
//         });
//       }

//       address = user.location;
//     }

//     /* ================= MEAL TIME ================= */

//     if (!meal_time) {
//       return res.status(400).json({ message: "Meal time missing" });
//     }

//     if (!isMealAllowed(meal_time)) {
//       await connection.rollback();
//       connection.release();

//       return res.status(400).json({
//         message: "This meal is out of stock for current time"
//       });
//     }

//     /* ================= ORDER DATE ================= */

//     if (!order_date) {
//       order_date = new Date().toISOString().slice(0, 10);
//     }

//     /* ================= BILL CONFIG ================= */

//     const [configRows] = await connection.query(`SELECT * FROM app_config`);

//     const config = {};
//     configRows.forEach(c => {
//       config[c.key] = Number(c.value) || 0;
//     });

//     const deliveryCharge = Number(config.delivery_charge || 0);
//     const handlingCharge = Number(config.handling_charge || 0);
//     const gstPercent = Number(config.gst_percent || 0);

//     let payment_status = "Pending";
//     let order_status = "Preparing";

//     const createdOrders = [];

//     /* ================= MULTI VENDOR ORDER INSERT ================= */

//     for (const vendorId in vendorGroups) {

//       const vendorCart = vendorGroups[vendorId];

//       let itemTotal = 0;

//       vendorCart.forEach(item => {
//         itemTotal += Number(item.price) * Number(item.quantity);
//       });

//       const gst = (itemTotal * gstPercent) / 100;
//       const totalAmount = itemTotal + deliveryCharge + handlingCharge + gst;

//       const [orderResult] = await connection.query(
//         `INSERT INTO orders (
//           user_id,
//           vendor_id,
//           total_amount,
//           item_total,
//           delivery_charge,
//           handling_charge,
//           gst_amount,
//           meal_time,
//           address,
//           latitude,
//           longitude,
//           order_date,
//           payment_status,
//           payment_method,
//           order_type,
//           status
//         )
//         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
//         [
//           userId,
//           vendorId,
//           totalAmount,
//           itemTotal,
//           deliveryCharge,
//           handlingCharge,
//           gst,
//           meal_time,
//           address,
//           latitude,
//           longitude,
//           order_date,
//           payment_status,
//           payment_method,
//           order_type,
//           order_status
//         ]
//       );

//       const orderId = orderResult.insertId;

//       const orderItems = vendorCart.map(item => [
//         orderId,
//         item.id,
//         item.quantity,
//         item.price
//       ]);

//       await connection.query(
//         `INSERT INTO order_items (order_id, menu_id, quantity, price)
//          VALUES ?`,
//         [orderItems]
//       );

//       createdOrders.push(orderId);
//     }

//     await connection.commit();

//     res.status(201).json({
//       success: true,
//       message: "Order placed successfully",
//       order_ids: createdOrders
//     });

//   } catch (err) {

//     await connection.rollback();

//     console.error("Place order error:", err);

//     res.status(500).json({
//       message: "Unable to place order",
//       error: err.message
//     });

//   } finally {
//     connection.release();
//   }
// });

/* =========================
   PAYMENT SUCCESS
========================= */
router.post("/payment-success", verifyToken, async (req, res) => {
  try {
    const { order_id, razorpay_payment_id } = req.body;

    await db.query(
  `
  UPDATE orders 
  SET payment_status = 'Paid',
      status = 'Preparing',
      razorpay_payment_id = ?
  WHERE id = ?
  `,
  [razorpay_payment_id, order_id]
);

    res.json({ message: "Payment updated successfully" });
  } catch (err) {
    console.error("Payment update failed:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   CANCEL ORDER (FIXED WITHOUT REMOVAL)
========================= */
router.put("/cancel/:id", verifyToken, async (req, res) => {
  try {
    const userId = req.auth.id;
    const orderId = req.params.id;
    const { cancel_reason } = req.body;

    const [[order]] = await db.query(
      `SELECT status FROM orders WHERE id = ? AND user_id = ?`,
      [orderId, userId]
    );

    if (!order) {
      return res.status(403).json({ message: "Not allowed" });
    }

    if (["Delivered", "Cancelled"].includes(order.status)) {
      return res
        .status(400)
        .json({ message: "Order cannot be cancelled now" });
    }

    /* ✅ ADD: define orderItems so existing INSERT doesn't crash */
    const orderItems = [];

    if (orderItems.length > 0) {
  // await db.query(
  //   `
  //   INSERT INTO order_items (order_id, menu_id, quantity, price)
  //   VALUES ?
  //   `,
  //   [orderItems]
  // );
}


    /* ✅ ADD: actual cancel logic */
    
// mnmnmnmn

await db.query(
  `
  UPDATE orders
  SET status = 'Cancelled',
      cancel_reason = ?
  WHERE id = ? AND user_id = ?
  `,
  [cancel_reason || "User Cancelled", orderId, userId]
);




    /* ❗ existing query kept (as requested) */
    await db.query(
      `
      INSERT INTO order_items (order_id, menu_id, quantity, price)
      VALUES ?
      `,
      [orderItems]
    );

    res.json({ message: "Order cancelled successfully" });
  } catch (err) {
    console.error("Cancel order error:", err);
    res.status(500).json({ message: "Order cancel failed" });
  }
});

/* =========================
   GET ORDER DETAILS BY ID
========================= */
router.get("/:id", verifyToken, async (req, res) => {
  try {
    const orderId = req.params.id;
    const userId = req.auth.id;

    // ✅ ADD THIS DEBUG
    console.log("========== ORDER DEBUG ==========");
    console.log("Requested Order ID:", orderId);
    console.log("Token User ID:", userId);
    console.log("=================================");

    const [orders] = await db.query(
      `
      SELECT
        o.id,
        o.status,
        o.payment_status,
        o.total_amount,
        o.meal_time,
        o.address,
        o.created_at,
        o.delivery_time,
        o.payment_method,
        v.shop_name AS vendor_name,
        v.latitude AS vendor_latitude,
        v.longitude AS vendor_longitude,
        b.bill_url
      FROM orders o
      JOIN vendors v ON o.vendor_id = v.vendor_id
      LEFT JOIN bills b ON b.order_id = o.id
      WHERE o.id = ? AND o.user_id = ?
      `,
      [orderId, userId]
    );

    if (!orders.length) {
      return res.status(404).json({ message: "Order not found" });
    }

    const [items] = await db.query(
      `
      SELECT
        oi.menu_id,
        oi.quantity,
        oi.price,
        m.name,
        m.image
      FROM order_items oi
      JOIN menu m ON oi.menu_id = m.id
      WHERE oi.order_id = ?
      `,
      [orderId]
    );

    const order = orders[0];

    // ✅ FORMAT TIMES (IST)
    const formatTime = (date) => {
      if (!date) return null;

      return new Date(date).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    };

    order.placed_at = formatTime(order.created_at);
    order.arrived_at = formatTime(order.delivery_time);

    // ✅ IMAGE HANDLING (unchanged logic)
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
    console.error("Order fetch error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/bill-preview", verifyToken, async (req, res) => {
  try {

    console.log("User:", req.user);

    const { cart } = req.body;

    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ message: "Cart empty" });
    }

    const ids = cart.map(i => Number(i.id)).filter(Boolean);

    const [items] = await db.query(
      "SELECT id, price, name FROM menu WHERE id IN (?)",
      [ids]
    );

    const [configRows] = await db.query("SELECT * FROM app_config");

    const config = {
      delivery_charge: 0,
      handling_charge: 0,
      gst_percent: 5
    };

    configRows.forEach(c => {
      config[c.key] = Number(c.value) || 0;
    });

    let itemTotal = 0;

    const detailedItems = items.map(dbItem => {

      const cartItem = cart.find(c => Number(c.id) === Number(dbItem.id));

      const quantity = Number(cartItem?.quantity || 1);

      const total = dbItem.price * quantity;

      itemTotal += total;

      return {
        id: dbItem.id,
        name: dbItem.name,
        price: dbItem.price,
        quantity,
        total
      };
    });

    const gst = (itemTotal * config.gst_percent) / 100;

    const grandTotal =
      itemTotal +
      config.delivery_charge +
      config.handling_charge +
      gst;

    res.json({
      items: detailedItems,
      itemTotal,
      deliveryCharge: config.delivery_charge,
      handlingCharge: config.handling_charge,
      gst,
      grandTotal
    });

  } catch (err) {

    console.error("Bill preview error:", err);

    res.status(500).json({
      message: "Bill preview failed"
    });

  }
});

router.post("/verify", async (req, res) => {
  const { razorpay_payment_id, razorpay_order_id, razorpay_signature, order_id } = req.body;

  // 🔐 signature verification logic here

  await db.query(
    `UPDATE orders 
     SET payment_status = 'Paid',
         status = 'Preparing'
     WHERE id = ?`,
    [order_id]
  );
      
  res.json({ success: true });
});

/* ================= ORDER STATUS ================= */
router.put("/status/:id", verifyToken, controller.updateOrderStatus);

/* ================= WALLET ================= */
// router.get("/wallet", verifyToken, controller.getWallet);

// router.get("/wallet/stats", verifyToken, controller.getVendorEarningStats);

// router.get("/wallet/total-earning", verifyToken, controller.getTotalVendorEarning); // ⭐ REQUIRED

// router.get("/wallet", verifyToken, controller.getWallet);
router.get("/wallet/panel", verifyToken, controller.getVendorEarningPanel);
router.post("/wallet/withdraw", verifyToken, controller.requestWithdrawal);
router.post('/wallet/deposit-cod',verifyToken, controller.depositCod);
router.get('/vendor/payment-methods',verifyToken, controller.getPaymentMethods);
// router.get("/wallet/dashboard", verifyToken, controller.getVendorFinanceDashboard);
// router.put(
//   "/update-status/:id",
//   verifyToken,
//   updateOrderStatus
// );


module.exports = router;