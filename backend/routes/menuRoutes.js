const express = require("express");
const router = express.Router();
const mysql = require("mysql2/promise");
const { URL } = require("url");
const { verifyUser } = require("../middleware/authMiddleware");

const dbUrl = new URL(process.env.MYSQL_SERVICE_URL);

const db = mysql.createPool({
  host: dbUrl.hostname,
  port: dbUrl.port,
  user: dbUrl.username,
  password: dbUrl.password,
  database: dbUrl.pathname.replace("/", ""),
  ssl: { rejectUnauthorized: false },
});

/* =========================
   GET SINGLE MENU ITEM BY ID
========================= */
router.get("/item/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `
      SELECT
        m.id AS id,
        m.vendor_id AS vendor_id,
        m.name AS name,
        m.description AS description,
        m.price AS price,
        m.image AS image,
        m.cuisine AS cuisine,
        m.food_type AS food_type,
        m.meal_type AS meal_type,
        m.category AS category,
        m.meal_type AS time,

        v.shop_name AS shop_name,
        v.latitude AS latitude,
        v.longitude AS longitude,

        /* ⭐ REAL RATING */
        COALESCE(ROUND(AVG(r.rating), 1), 0) AS rating,
        COUNT(r.review_id) AS total_reviews

      FROM menu m

      JOIN vendors v 
        ON m.vendor_id = v.vendor_id

      LEFT JOIN reviews r 
        ON r.menu_id = m.id
        AND r.status = 'active'

      WHERE
        m.id = ?
        AND m.is_available = 1
        AND v.status = 'approved'
        AND v.is_active = 1

      GROUP BY m.id
      `,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Item not found" });
    }

    res.json(rows[0]);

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

      await db.query(
        `
        UPDATE menu SET
          name = ?,
          description = ?,
          price = ?,
          cuisine = ?,
          meal_type = ?,
          food_type = ?,
          category = ?,
          is_available = ?
        WHERE id = ?
        `,
        [
          name,
          description,
          price,
          cuisine,
          meal_type,
          food_type,
          category,
          is_available,
          req.params.menuId
        ]
      );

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

      const [result] = await db.query(
        "DELETE FROM menu WHERE id = ?",
        [menuId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "Menu not found" });
      }

      res.json({ success: true, message: "Menu deleted successfully" });
    } catch (err) {
      console.error("❌ DELETE ERROR:", err);
      res.status(500).json({ message: "Delete failed" });
    }
  }
);


/* =========================
   GET MENU BY MEAL TYPE
   breakfast | lunch | dinner
   ⚠️ MUST BE LAST
========================= */

//   try {
//     const mealType = req.params.mealType;

//     const allowedMeals = ["Breakfast", "Lunch", "Dinner"];
//     const formattedMeal =
//       mealType.charAt(0).toUpperCase() +
//       mealType.slice(1).toLowerCase();

//     if (!allowedMeals.includes(formattedMeal)) {
//       return res.status(400).json({ message: "Invalid meal type" });
//     }

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id AS id,
//         m.vendor_id AS vendor_id,
//         m.name AS name,
//         m.price AS price,
//         m.image AS image,
//         m.cuisine AS cuisine,
//         m.meal_type AS time,
//         v.rating AS rating
//       FROM menu m
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       WHERE
//         m.is_available = 1
//         AND m.meal_type = ?
//         AND v.status = 'approved'
//         AND v.is_active = 1
//       `,
//       [formattedMeal]
//     );

//     res.json(rows);
//   } catch (err) {
//     console.error("Menu fetch error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });
/* =========================
   GET SINGLE MENU ITEM BY ID
========================= */
// router.get("/item/:id", async (req, res) => {
//   try {
//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id AS id,
//         m.vendor_id AS vendor_id,
//         m.description AS description,
//         m.name AS name,
//         m.price AS price,
//         m.image AS image,
//         m.cuisine AS cuisine,
//         m.meal_type AS time,
//          m.meal_type AS time,

//         v.rating AS rating,
//         v.shop_name AS restaurant_name,
//         v.phone AS vendor_phone,
//         v.location,
//         v.area,
//         v.city
//       FROM menu m
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       WHERE
//         m.id = ?
//         AND m.is_available = 1
//         AND v.status = 'approved'
//         AND v.is_active = 1
//       `,
//       [req.params.id]
//     );

//     if (!rows.length) {
//       return res.status(404).json({ message: "Item not found" });
//     }

//     res.json(rows[0]);
//   } catch (err) {
//     console.error("MENU ITEM ERROR:", err);
//     res.status(500).json({ error: "Server error" });
//   }by


// });

// router.get("/nearby", async (req, res) => {
//   try {
//     const { lat, lng, radius = 1 } = req.query;

//     if (!lat || !lng) {
//       return res.status(400).json({ message: "Lat & Lng required" });
//     }

//     const [rows] = await db.query(
//       `
//       SELECT *,
//       (
//         6371 * acos(
//           cos(radians(?)) *
//           cos(radians(latitude)) *
//           cos(radians(longitude) - radians(?)) +
//           sin(radians(?)) *
//           sin(radians(latitude))
//         )
//       ) AS distance
//       FROM vendors
//       HAVING distance <= ?
//       ORDER BY distance
//       `,
//       [lat, lng, lat, radius]
//     );

//     res.json({ services: rows });
//   } catch (err) {
//     console.error("Nearby vendors error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });
/* =========================
   GET BREAKFAST NEARBY (WITHIN RADIUS)
========================= */
// router.get("/breakfast/nearby", async (req, res) => {
//   try {
//     let {
//       lat,
//       lng,
//       radius = 1,
//       menuScope,
//       date,
//       weekNumber,
//       dayOfWeek,
//       monthName
//     } = req.query;

//     if (!lat || !lng) {
//       return res
//         .status(400)
//         .json({ message: "Latitude and longitude required" });
//     }

//     lat = Number(lat);
//     lng = Number(lng);
//     const r = Number(radius) || 1;

//     /* 🧠 MENU SCOPE CONDITION */
//     let scopeCondition = "";
//     let scopeValues = [];

//     if (menuScope === "daily") {
//       scopeCondition = `AND m.menu_scope = 'Daily' AND m.menu_date >= ?`;
//       scopeValues.push(date);
//     }

//     if (menuScope === "weekly") {
//       scopeCondition = `AND m.menu_scope = 'Weekly'
//                         AND m.week_number = ?
//                         AND m.day_of_week = ?`;
//       scopeValues.push(weekNumber, dayOfWeek);
//     }

//     if (menuScope === "monthly") {
//       scopeCondition = `AND m.menu_scope = 'Monthly'
//                         AND m.month_name = ?`;
//       scopeValues.push(monthName);
//     }

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id,
//         m.vendor_id,
//         m.name,
//         m.price,
//         m.image AS images,
//         m.cuisine,
//         m.meal_type AS time,
//         m.menu_scope,
//         m.menu_date,

//         vp.shop_name,
//         vp.location,
//         vp.town,

//         COALESCE(ROUND(AVG(r.rating),1),0) AS rating,
//         COUNT(r.review_id) AS total_reviews,

//         (
//           6371 * ACOS(
//             LEAST(1,
//               COS(RADIANS(?)) *
//               COS(RADIANS(vp.latitude)) *
//               COS(RADIANS(vp.longitude) - RADIANS(?)) +
//               SIN(RADIANS(?)) *
//               SIN(RADIANS(vp.latitude))
//             )
//           )
//         ) AS distance

//       FROM menu m
//       JOIN vendor_profiles vp ON m.vendor_id = vp.vendor_id
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       LEFT JOIN reviews r 
//         ON r.menu_id = m.id
//         AND r.status = 'active'

//       WHERE
//         m.is_available = 1
//         AND LOWER(m.meal_type) = 'breakfast'
//         AND v.status = 'approved'
//         AND v.is_active = 1
//         AND vp.latitude IS NOT NULL
//         AND vp.longitude IS NOT NULL
//         ${scopeCondition}

//       GROUP BY m.id
//       HAVING distance <= ?
//       ORDER BY distance ASC
//       `,
//       [lat, lng, lat, ...scopeValues, r]
//     );

//     /* ✅ IMAGE PARSE (UNCHANGED) */
//     const formatted = rows.map(row => {
//       let parsedImages = [];

//       try {
//         parsedImages = row.images ? JSON.parse(row.images) : [];
//       } catch {
//         parsedImages = [];
//       }

//       return {
//         ...row,
//         images: parsedImages
//       };
//     });

//     res.json(formatted);

//   } catch (err) {
//     console.error("Breakfast nearby error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });

// router.get("/lunch/nearby", async (req, res) => {
//   try {
//     let {
//       lat,
//       lng,
//       radius = 1,
//       menuScope,
//       date,
//       weekNumber,
//       dayOfWeek,
//       monthName
//     } = req.query;

//     if (!lat || !lng) {
//       return res
//         .status(400)
//         .json({ message: "Latitude and longitude required" });
//     }

//     lat = Number(lat);
//     lng = Number(lng);
//     const r = Number(radius) || 1;

//     /* 🧠 MENU SCOPE FILTER */
//     let scopeCondition = "";
//     let scopeValues = [];

//     if (menuScope === "daily") {
//       scopeCondition = `AND m.menu_scope = 'Daily' AND m.menu_date >= ?`;
//       scopeValues.push(date);
//     }

//     if (menuScope === "weekly") {
//       scopeCondition = `AND m.menu_scope = 'Weekly'
//                         AND m.week_number = ?
//                         AND m.day_of_week = ?`;
//       scopeValues.push(weekNumber, dayOfWeek);
//     }

//     if (menuScope === "monthly") {
//       scopeCondition = `AND m.menu_scope = 'Monthly'
//                         AND m.month_name = ?`;
//       scopeValues.push(monthName);
//     }

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id,
//         m.vendor_id,
//         m.name,
//         m.price,
//         m.image AS images,
//         m.cuisine,
//         m.food_type,
//         m.meal_type AS time,
//         m.menu_scope,
//         m.menu_date,

//         vp.shop_name,
//         vp.location,
//         vp.town,

//         COALESCE(ROUND(AVG(r.rating),1),0) AS rating,
//         COUNT(r.review_id) AS total_reviews,

//         (
//           6371 * ACOS(
//             LEAST(1,
//               COS(RADIANS(?)) *
//               COS(RADIANS(vp.latitude)) *
//               COS(RADIANS(vp.longitude) - RADIANS(?)) +
//               SIN(RADIANS(?)) *
//               SIN(RADIANS(vp.latitude))
//             )
//           )
//         ) AS distance

//       FROM menu m
//       JOIN vendor_profiles vp ON m.vendor_id = vp.vendor_id
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       LEFT JOIN reviews r 
//         ON r.menu_id = m.id
//         AND r.status = 'active'

//       WHERE
//         m.is_available = 1
//         AND LOWER(m.meal_type) = 'lunch'
//         AND v.status = 'approved'
//         AND v.is_active = 1
//         AND vp.latitude IS NOT NULL
//         AND vp.longitude IS NOT NULL
//         ${scopeCondition}

//       GROUP BY m.id
//       HAVING distance <= ?
//       ORDER BY distance ASC
//       `,
//       [lat, lng, lat, ...scopeValues, r]
//     );

//     /* ✅ IMAGE PARSE (UNCHANGED) */
//     const formatted = rows.map(row => {
//       let parsedImages = [];

//       try {
//         parsedImages = row.images ? JSON.parse(row.images) : [];
//       } catch {
//         parsedImages = [];
//       }

//       return {
//         ...row,
//         images: parsedImages
//       };
//     });

//     res.json(formatted);

//   } catch (err) {
//     console.error("Lunch nearby error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });

// router.get("/lunch/nearby", async (req, res) => {
//   try {
//     const { lat, lng, radius } = req.query;
//     if (!lat || !lng) {
//       return res.status(400).json({ message: "Latitude and longitude required" });
//     }

//     const r = Number(radius) || 1;

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id,
//         m.vendor_id,
//         m.name,
//         m.price,
//         m.image,
//         m.cuisine,
//         m.meal_type AS time,
//         v.rating,
//         (
//           6371 * ACOS(
//             COS(RADIANS(?)) *
//             COS(RADIANS(m.latitude)) *
//             COS(RADIANS(m.longitude) - RADIANS(?)) +
//             SIN(RADIANS(?)) *
//             SIN(RADIANS(m.latitude))
//           )
//         ) AS distance
//       FROM menu m
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       WHERE
//         m.is_available = 1
//         AND m.meal_type = 'Lunch'
//         AND v.status = 'approved'
//         AND v.is_active = 1
//         AND m.latitude IS NOT NULL
//         AND m.longitude IS NOT NULL
//       HAVING distance <= ?
//       ORDER BY distance
//       `,
//       [lat, lng, lat, r]
//     );

//     res.json(rows);
//   } catch (err) {
//     console.error("Lunch nearby error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });
// router.get("/dinner/nearby", async (req, res) => {
//   try {
//     let {
//       lat,
//       lng,
//       radius = 1,
//       menuScope,
//       date,
//       weekNumber,
//       dayOfWeek,
//       monthName
//     } = req.query;

//     if (!lat || !lng) {
//       return res
//         .status(400)
//         .json({ message: "Latitude and longitude required" });
//     }

//     lat = Number(lat);
//     lng = Number(lng);
//     const r = Number(radius) || 1;

//     /* 🧠 MENU SCOPE FILTER */
//     let scopeCondition = "";
//     let scopeValues = [];

//     if (menuScope === "daily") {
//       scopeCondition = `AND m.menu_scope = 'Daily' AND m.menu_date >= ?`;
//       scopeValues.push(date);
//     }

//     if (menuScope === "weekly") {
//       scopeCondition = `AND m.menu_scope = 'Weekly'
//                         AND m.week_number = ?
//                         AND m.day_of_week = ?`;
//       scopeValues.push(weekNumber, dayOfWeek);
//     }

//     if (menuScope === "monthly") {
//       scopeCondition = `AND m.menu_scope = 'Monthly'
//                         AND m.month_name = ?`;
//       scopeValues.push(monthName);
//     }

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id,
//         m.vendor_id,
//         m.name,
//         m.price,
//         m.image AS images,
//         m.cuisine,
//         m.food_type,
//         m.meal_type AS time,
//         m.menu_scope,
//         m.menu_date,

//         vp.shop_name,
//         vp.location,
//         vp.town,

//         COALESCE(ROUND(AVG(r.rating),1),0) AS rating,
//         COUNT(r.review_id) AS total_reviews,

//         (
//           6371 * ACOS(
//             LEAST(1,
//               COS(RADIANS(?)) *
//               COS(RADIANS(vp.latitude)) *
//               COS(RADIANS(vp.longitude) - RADIANS(?)) +
//               SIN(RADIANS(?)) *
//               SIN(RADIANS(vp.latitude))
//             )
//           )
//         ) AS distance

//       FROM menu m
//       JOIN vendor_profiles vp ON m.vendor_id = vp.vendor_id
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       LEFT JOIN reviews r 
//         ON r.menu_id = m.id
//         AND r.status = 'active'

//       WHERE
//         m.is_available = 1
//         AND LOWER(m.meal_type) = 'dinner'
//         AND v.status = 'approved'
//         AND v.is_active = 1
//         AND vp.latitude IS NOT NULL
//         AND vp.longitude IS NOT NULL
//         ${scopeCondition}

//       GROUP BY m.id
//       HAVING distance <= ?
//       ORDER BY distance ASC
//       `,
//       [lat, lng, lat, ...scopeValues, r]
//     );

//     /* ✅ IMAGE PARSE (UNCHANGED) */
//     const formatted = rows.map(row => {
//       let parsedImages = [];

//       try {
//         parsedImages = row.images ? JSON.parse(row.images) : [];
//       } catch {
//         parsedImages = [];
//       }

//       return {
//         ...row,
//         images: parsedImages
//       };
//     });

//     res.json(formatted);

//   } catch (err) {
//     console.error("Dinner nearby error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });


// router.get("/nearby", async (req, res) => {
//   try {
//     let {
//       mealType,
//       lat,
//       lng,
//       radius = 1,
//       menuScope,
//       date,
//       weekNumber,
//       dayOfWeek,
//       monthName
//     } = req.query;

//     if (!mealType || !lat || !lng) {
//       return res.status(400).json({ message: "Missing parameters" });
//     }

//     lat = Number(lat);
//     lng = Number(lng);
//     const r = Number(radius) || 1;

//     /* 🧠 MENU SCOPE FILTER */
//     let scopeCondition = "";
//     let scopeValues = [];

//     if (menuScope === "daily") {
//       scopeCondition = `AND m.menu_scope = 'Daily' AND m.menu_date >= ?`;
//       scopeValues.push(date);
//     }

//     if (menuScope === "weekly") {
//       scopeCondition = `AND m.menu_scope = 'Weekly'
//                         AND m.week_number = ?
//                         AND m.day_of_week = ?`;
//       scopeValues.push(weekNumber, dayOfWeek);
//     }

//     if (menuScope === "monthly") {
//       scopeCondition = `AND m.menu_scope = 'Monthly'
//                         AND m.month_name = ?`;
//       scopeValues.push(monthName);
//     }

//     const [rows] = await db.query(
//       `
//       SELECT
//         m.id,
//         m.vendor_id,
//         m.name,
//         m.price,
//         m.image AS images,
//         m.cuisine,
//         m.food_type,
//         m.meal_type AS time,
//         m.menu_scope,
//         m.menu_date,

//         vp.shop_name,
//         vp.location,
//         vp.town,

//         COALESCE(ROUND(AVG(r.rating),1),0) AS rating,
//         COUNT(r.review_id) AS total_reviews,

//         (
//           6371 * ACOS(
//             LEAST(1,
//               COS(RADIANS(?)) *
//               COS(RADIANS(vp.latitude)) *
//               COS(RADIANS(vp.longitude) - RADIANS(?)) +
//               SIN(RADIANS(?)) *
//               SIN(RADIANS(vp.latitude))
//             )
//           )
//         ) AS distance

//       FROM menu m
//       JOIN vendor_profiles vp ON m.vendor_id = vp.vendor_id
//       JOIN vendors v ON m.vendor_id = v.vendor_id
//       LEFT JOIN reviews r 
//         ON r.menu_id = m.id
//         AND r.status = 'active'

//       WHERE
//         m.is_available = 1
//         AND LOWER(TRIM(m.meal_type)) = LOWER(TRIM(?))
//         AND v.status = 'approved'
//         AND v.is_active = 1
//         AND vp.latitude IS NOT NULL
//         AND vp.longitude IS NOT NULL
//         ${scopeCondition}

//       GROUP BY m.id
//       HAVING distance <= ?
//       ORDER BY distance ASC
//       `,
//       [lat, lng, lat, mealType, ...scopeValues, r]
//     );

//     /* ✅ IMAGE PARSE (UNCHANGED) */
//     const formatted = rows.map(row => {
//       let parsedImages = [];

//       try {
//         parsedImages = row.images ? JSON.parse(row.images) : [];
//       } catch {
//         parsedImages = [];
//       }

//       return {
//         ...row,
//         images: parsedImages
//       };
//     });

//     res.json(formatted);

//   } catch (err) {
//     console.error("Nearby error:", err);
//     res.status(500).json({ message: "Server error" });
//   }
// });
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

    /* ─────────────────────────────────────────────
       SCOPE LOGIC:
       daily   → menu_scope = 'Daily'
                 AND menu_date <= today  (today + all past)

       weekly  → menu_scope = 'Weekly'
                 show ALL days (Mon–Sun), no day filter

       monthly → menu_scope = 'Monthly'
                 AND month_name = current month (e.g "March")
    ───────────────────────────────────────────── */
    let scopeCondition = "";
    let scopeValues    = [];

    if (menuScope === "daily") {
      if (!date) {
        return res.status(400).json({ message: "date required for daily scope" });
      }
      scopeCondition = `AND m.menu_scope = 'Daily' AND DATE(m.menu_date) <= ?`;
      scopeValues.push(date); // "YYYY-MM-DD"
    }

    else if (menuScope === "weekly") {
      // All weekly items — every day Mon–Sun, no filter on day_of_week
      scopeCondition = `AND m.menu_scope = 'Weekly'`;
    }

    else if (menuScope === "monthly") {
      if (!monthName) {
        return res.status(400).json({ message: "monthName required for monthly scope" });
      }
      scopeCondition = `AND m.menu_scope = 'Monthly' AND LOWER(TRIM(m.month_name)) = LOWER(TRIM(?))`;
      scopeValues.push(monthName); // "March"
    }

    /* ─── QUERY VALUES ORDER ───
       1. lat       → COS(RADIANS(?)) first
       2. lng       → COS(RADIANS(v.longitude) - RADIANS(?))
       3. lat       → SIN(RADIANS(?)) second
       4. mealType  → WHERE meal_type = ?
       5. ...scopeValues (date / monthName if needed)
       6. radiusKm  → HAVING distance <= ?
    ─────────────────────────── */
    const queryValues = [lat, lng, lat, mealType, ...scopeValues, radiusKm];

    console.log("🔍 /nearby called:", {
      mealType, lat, lng, radiusKm,
      menuScope, date, monthName,
      scopeCondition, scopeValues,
    });

    const [rows] = await db.query(
      `
      SELECT
        m.id,
        m.vendor_id,
        m.name,
        m.price,
        m.image          AS images,
        m.cuisine,
        m.food_type,
        m.meal_type      AS time,
        m.menu_scope,
        m.menu_date,
        m.day_of_week,
        m.month_name,
        m.description,
        m.category,

        v.shop_name,
        v.location,
        v.area           AS town,
        v.vendor_id      AS vid,

        COALESCE(ROUND(AVG(r.rating), 1), 0)  AS rating,
        COUNT(r.review_id)                     AS total_reviews,

        (
          6371 * ACOS(
            LEAST(1,
              COS(RADIANS(?)) * COS(RADIANS(v.latitude)) *
              COS(RADIANS(v.longitude) - RADIANS(?)) +
              SIN(RADIANS(?)) * SIN(RADIANS(v.latitude))
            )
          )
        ) AS distance

      FROM menu m

      JOIN vendors v
        ON m.vendor_id = v.vendor_id

      LEFT JOIN reviews r
        ON r.menu_id   = m.id
        AND r.status   = 'active'

      WHERE
        m.is_available   = 1
        AND LOWER(TRIM(m.meal_type)) = LOWER(TRIM(?))
        AND v.status     = 'approved'
        AND v.is_active  = 1
        AND v.latitude   IS NOT NULL
        AND v.longitude  IS NOT NULL
        ${scopeCondition}

      GROUP BY
        m.id,
        m.vendor_id,
        m.name,
        m.price,
        m.image,
        m.cuisine,
        m.food_type,
        m.meal_type,
        m.menu_scope,
        m.menu_date,
        m.day_of_week,
        m.month_name,
        m.description,
        m.category,
        v.shop_name,
        v.location,
        v.area,
        v.vendor_id

      HAVING distance <= ?
      ORDER BY distance ASC
      `,
      queryValues
    );

    console.log(`✅ Rows returned: ${rows.length}`);

    /* ─── FORMAT IMAGES ─── */
    const formatted = rows.map((row) => {
      let parsedImages = [];
      try {
        parsedImages = row.images ? JSON.parse(row.images) : [];
        if (!Array.isArray(parsedImages)) parsedImages = [parsedImages];
      } catch {
        parsedImages = row.images ? [row.images] : [];
      }
      return { ...row, images: parsedImages };
    });

    res.json(formatted);

  } catch (err) {
    console.error("❌ /nearby error:", err);
    res.status(500).json({
      message: "Server error",
      error: err.message,
    });
  }
});





/* =========================
   GET SUGGESTED ITEMS
========================= */
router.get("/suggestions/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `
      SELECT
        m.id,
        m.name,
        m.price,
        m.image,
        m.cuisine,
        m.meal_type,
        v.shop_name,
        v.rating
      FROM menu m
      JOIN vendors v ON m.vendor_id = v.vendor_id
      WHERE
        m.cuisine = (
          SELECT cuisine FROM menu WHERE id = ?
        )
        AND m.id != ?
        AND m.is_available = 1
        AND v.status = 'approved'
        AND v.is_active = 1
      LIMIT 6
      `,
      [id, id]
    );

    res.json(rows);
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

    // ❌ If invalid meal type
    if (!mealMap[mealType]) {
      return res.status(400).json({
        message: "Invalid meal type. Use breakfast, lunch, or dinner.",
      });
    }

    const formattedMeal = mealMap[mealType];

    const [rows] = await db.query(
      `
      SELECT
        m.id,
        m.vendor_id,
        m.name,
        m.price,
        m.image,
        m.cuisine,
        m.food_type,
        m.meal_type AS time,
        v.rating
      FROM menu m
      JOIN vendors v ON m.vendor_id = v.vendor_id
      WHERE
        m.is_available = 1
        AND m.meal_type = ?
        AND v.status = 'approved'
        AND v.is_active = 1
      ORDER BY m.id DESC
      `,
      [formattedMeal]
    );

    res.json(rows);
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

    ids = [...new Set(ids)];

    const [items] = await db.query(
      `
      SELECT 
        m.id,
        m.name,
        m.image,
        m.price,
        m.description,
        m.is_available,

        v.shop_name AS vendor_name,
        v.area,

        /* ⭐ LIVE RATING */
        COALESCE(ROUND(AVG(r.rating),1),0) AS rating,
        COUNT(r.review_id) AS total_reviews

      FROM menu m

      JOIN vendors v 
        ON m.vendor_id = v.vendor_id

      LEFT JOIN reviews r 
        ON r.menu_id = m.id
        AND r.status = 'active'

      WHERE m.id IN (?)

      GROUP BY m.id
      `,
      [ids]
    );

    /* ✅ FIX IMAGE → JSON STRING → FIRST IMAGE */
    const formattedItems = items.map(item => {
      let firstImage = null;

      try {
        const parsed = item.image ? JSON.parse(item.image) : [];
        firstImage = parsed[0] || null;
      } catch {
        firstImage = item.image; // fallback if single string
      }

      return {
        ...item,
        image: firstImage
      };
    });

    /* ✅ KEEP ORIGINAL CART ORDER */
    const orderedItems = ids
      .map(id => formattedItems.find(item => item.id === id))
      .filter(Boolean);

    res.json(orderedItems);

  } catch (err) {
    console.error("Cart details error:", err);
    res.status(500).json({
      message: "Failed to fetch cart details",
      error: err.message,
    });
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

    let condition = "";
    let values = [];

    /* 🟢 DAILY */
    if (menuScope === "daily") {
      condition = `m.menu_scope = 'Daily' AND m.menu_date = ?`;
      values.push(date);
    }

    /* 🟡 WEEKLY */
    if (menuScope === "weekly") {
      condition = `m.menu_scope = 'Weekly' AND m.week_number = ?`;
      values.push(weekNumber);

      if (dayOfWeek) {
        condition += ` AND m.day_of_week = ?`;
        values.push(dayOfWeek);
      }
    }

    /* 🔵 MONTHLY */
    if (menuScope === "monthly") {
      condition = `m.menu_scope = 'Monthly' AND m.month_name = ?`;
      values.push(monthName);
    }

    /* 🍽 Meal filter */
    if (mealType) {
      condition += ` AND LOWER(m.meal_type) = LOWER(?)`;
      values.push(mealType);
    }

    const [rows] = await db.query(
      `
      SELECT
        m.id,
        m.name,
        m.price,
        m.image,
        m.cuisine,
        m.food_type,
        m.menu_scope,
        m.menu_date,
        m.day_of_week,
        m.week_number,
        m.month_name,
        v.shop_name

      FROM menu m
      JOIN vendors v ON m.vendor_id = v.vendor_id

      WHERE
        m.is_available = 1
        AND v.status = 'approved'
        AND v.is_active = 1
        AND ${condition}

      ORDER BY m.menu_date ASC
      `,
      values
    );

    res.json(rows);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
