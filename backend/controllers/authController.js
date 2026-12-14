const User = require("../models/userMongoModel");
const Vendor = require("../models/vendorMongoModel");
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

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({
      email: { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    });

    if (existing) {
      return res.status(400).json({ message: "User already exists" });
    }

    // 🔐 PASSWORD HASH
    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      role: "user",
      user_number,
    });

    const result = await newUser.save();

    return res.status(201).json({
      message: "Signup successful",
      userId: result._id,
    });

  } catch (err) {
    console.error("❌ SIGNUP ERROR:", err);
    if (err?.code === 11000) {
      return res.status(400).json({ message: "User already exists" });
    }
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
    const email = req.body.email?.trim().toLowerCase();
    const { password } = req.body;

    console.log("LOGIN TRY:", email);

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password required" });
    }

    /* ===============================
       CHECK VENDOR
    =============================== */
    let vendor = await Vendor.findOne({ email });

    if (vendor) {
      const isMatch = await bcrypt.compare(password, vendor.password);
      if (!isMatch) {
        return res.status(401).json({ message: "Wrong password" });
      }

      console.log("✅ LOGGED AS VENDOR (MongoDB)");

      const token = jwt.sign(
        { id: vendor._id, role: "vendor" }, // Use MongoDB _id
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES || "7d" }
      );

      return res.json({
        message: "Login successful",
        role: "vendor",
        token,
        vendor: {
          id: vendor._id,
          shop_name: vendor.shop_name,
          email: vendor.email,
          status: vendor.status,
          is_active: vendor.is_active,
        },
      });
    }

    /* ===============================
       CHECK USER
    =============================== */
    let user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: "Account not found. Please register." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Wrong password" });
    }

    console.log("✅ LOGGED AS USER/ADMIN (MongoDB)");


    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || "7d" }
    );

    return res.json({
      message: "Login successful",
      role: user.role,
      token,
      user: {
        id: user._id,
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