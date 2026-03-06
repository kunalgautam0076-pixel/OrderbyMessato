// const db = require("../config/db"); // ✅ DB
// const bcrypt = require("bcryptjs");
// const jwt = require("jsonwebtoken");

// /* =================================================
//    🔹 USER SIGNUP
// ================================================= */
// exports.signup = async (req, res) => {
//   try {
//     const { name, email, password, user_number } = req.body;

//     if (!name || !email || !password || !user_number) {
//       return res.status(400).json({ message: "All fields required" });
//     }

//     const [existing] = await db.query(
//       "SELECT id FROM users WHERE email = ?",
//       [email]
//     );

//     if (existing.length > 0) {
//       return res.status(400).json({ message: "User already exists" });
//     }

//     // 🔐 PASSWORD HASH
//     const hashedPassword = await bcrypt.hash(password, 10);

//     const [result] = await db.query(
//       "INSERT INTO users (name, email, password, role, user_number) VALUES (?, ?, ?, ?, ?)",
//       [name, email, hashedPassword, "user", user_number]
//     );

//     return res.status(201).json({
//       message: "Signup successful",
//       userId: result.insertId,
//     });
//   } catch (err) {
//     console.error("❌ SIGNUP ERROR:", err);
//     return res.status(500).json({ message: "Signup failed" });
//   }
// };

// /* =================================================
//    🔹 USER LOGIN (JWT ONLY)
// ================================================= */
// // ============================
// exports.login = async (req, res) => {
//   try {
//     const { email, password } = req.body;

//     console.log("LOGIN TRY:", email);

//     /* ===============================
//        CHECK VENDOR FIRST
//     =============================== */
//     const [vendors] = await db.query(
//       "SELECT * FROM vendors WHERE email = ?",
//       [email]
//     );

//     if (vendors.length > 0) {
//       const vendor = vendors[0];

//       const isMatch = await bcrypt.compare(password, vendor.password);
//       if (!isMatch) {
//         return res.status(401).json({ message: "Wrong password" });
//       }

//       console.log("✅ LOGGED AS VENDOR");

//       const token = jwt.sign(
//         { id: vendor.vendor_id, role: "vendor" },
//         process.env.JWT_SECRET,
//         { expiresIn: process.env.JWT_EXPIRES }
//       );

//       return res.json({
//         message: "Login successful",
//         role: "vendor",
//         token,
//         user: {
//           id: vendor.vendor_id,
//           name: vendor.shop_name,
//           email: vendor.email,
//         },
//       });
//     }

//     /* ===============================
//        CHECK USER
//     =============================== */
//     const [users] = await db.query(
//       "SELECT * FROM users WHERE email = ?",
//       [email]
//     );

//     if (users.length === 0) {
//       return res.status(404).json({ message: "Account not found" });
//     }

//     const user = users[0];

//     const isMatch = await bcrypt.compare(password, user.password);
//     if (!isMatch) {
//       return res.status(401).json({ message: "Wrong password" });
//     }

//     console.log("✅ LOGGED AS USER");

//     const token = jwt.sign(
//       { id: user.id, role: "user" },
//       process.env.JWT_SECRET,
//       { expiresIn: process.env.JWT_EXPIRES }
//     );

//     return res.json({
//       message: "Login successful",
//       role: "user",
//       token,
//       user: {
//         id: user.id,
//         name: user.name,
//         email: user.email,
//       },
//     });

//   } catch (err) {
//     console.error("LOGIN ERROR:", err);
//     res.status(500).json({ message: "Login failed" });
//   }
// };



// /* =================================================
//    🔹 AUTH CHECK
// ================================================= */
// // ============================
// // 🔹 AUTH CHECK (SESSION)
// // ============================
// exports.authCheck = (req, res) => {
//   if (req.session?.user) {
//     return res.json({
//       authenticated: true,
//       role: req.session.user.role,
//     });
//   }
//   return res.status(401).json({ authenticated: false });
// };

// /* =================================================
//    🔹 LOGOUT
// ================================================= */
// exports.logout = (req, res) => {
//   res.json({ success: true });
// };



const db = require("../config/db"); // ✅ DB
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { validationResult } = require("express-validator");

/* =================================================
   🔹 USER SIGNUP
================================================= */
exports.signup = async (req, res) => {
  // ✅ EXPRESS VALIDATOR CHECK
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { name, email, password, user_number } = req.body;

    if (!name || !email || !password || !user_number) {
      return res.status(400).json({ message: "All fields required" });
    }

    const [existing] = await db.query(
      "SELECT id FROM users WHERE email = ?",
      [email]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: "User already exists" });
    }

    // 🔐 PASSWORD HASH
    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      "INSERT INTO users (name, email, password, role, user_number) VALUES (?, ?, ?, ?, ?)",
      [name, email, hashedPassword, "user", user_number]
    );

    return res.status(201).json({
      message: "Signup successful",
      userId: result.insertId,
    });

  } catch (err) {
    console.error("❌ SIGNUP ERROR:", err);
    return res.status(500).json({ message: "Signup failed" });
  }
};


/* =================================================
   🔹 USER LOGIN (JWT ONLY)
================================================= */
exports.login = async (req, res) => {

  // ✅ EXPRESS VALIDATOR CHECK
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { email, password } = req.body;

    console.log("LOGIN TRY:", email);

    /* ===============================
       CHECK VENDOR FIRST
    =============================== */
    const [vendors] = await db.query(
      "SELECT * FROM vendors WHERE email = ?",
      [email]
    );

    if (vendors.length > 0) {
      const vendor = vendors[0];

      const isMatch = await bcrypt.compare(password, vendor.password);
      if (!isMatch) {
        return res.status(401).json({ message: "Wrong password" });
      }

      console.log("✅ LOGGED AS VENDOR");

      const token = jwt.sign(
        { id: vendor.vendor_id, role: "vendor" },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES || "1h" }
      );

      return res.json({
        message: "Login successful",
        role: "vendor",
        token,

        /* ⭐ IMPORTANT — send vendor key */
        vendor: {
          id: vendor.vendor_id,
          shop_name: vendor.shop_name,
          email: vendor.email,
          is_active: vendor.is_active,
          breakfast: vendor.breakfast,
          lunch: vendor.lunch,
          dinner: vendor.dinner,
        },
      });
    }

    /* ===============================
       CHECK USER
    =============================== */
    const [users] = await db.query(
      "SELECT * FROM users WHERE email = ?",
      [email]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: "Account not found" });
    }

    const user = users[0];

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Wrong password" });
    }

    console.log("✅ LOGGED AS USER");

    const token = jwt.sign(
      { id: user.id, role: "user" },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || "1h" }
    );

    return res.json({
      message: "Login successful",
      role: "user",
      token,

      /* keep user for normal users */
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });

  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ message: "Login failed" });
  }
};


/* =================================================
   🔹 AUTH CHECK (SESSION BASED)
================================================= */
exports.authCheck = (req, res) => {
  if (req.session?.user) {
    return res.json({
      authenticated: true,
      role: req.session.user.role,
    });
  }
  return res.status(401).json({ authenticated: false });
};


/* =================================================
   🔹 LOGOUT
================================================= */
exports.logout = (req, res) => {
  res.json({ success: true });
};