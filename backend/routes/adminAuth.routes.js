const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const Admin = require("../models/adminMongoModel");
const logAdminAction = require("../utils/auditLogger");

const router = express.Router();

/* =====================
   ADMIN LOGIN
===================== */
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    console.log("LOGIN REQUEST 👉", email, password);

    const admin = await Admin.findOne({ email });

    console.log("DB RESULT 👉", admin);

    if (!admin) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    console.log("ADMIN DATA 👉", admin);

    const match = await bcrypt.compare(password, admin.password);

    console.log("PASSWORD MATCH 👉", match);

    if (!match) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign(
      { id: admin._id, role: "admin" },
      process.env.JWT_SECRET || "messato_secret",
      { expiresIn: "1d" }
    );

    console.log("TOKEN GENERATED");

    return res.json({ token });

  } catch (err) {
    console.error("LOGIN ERROR FULL 👉", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
});

/* =====================
   ADMIN REGISTER
===================== */
router.post("/register", async (req, res) => {
  const { name, email, password } = req.body;

  try {
    console.log("REGISTER REQUEST 👉", email);

    // Check if admin already exists
    const existingAdmin = await Admin.findOne({ email });
    if (existingAdmin) {
      return res.status(400).json({ message: "Admin with this email already exists" });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create new admin
    const newAdmin = await Admin.create({
      name,
      email,
      password: hashedPassword
    });

    console.log("NEW ADMIN CREATED 👉", newAdmin.email);

    // Generate token
    const token = jwt.sign(
      { id: newAdmin._id, role: "admin" },
      process.env.JWT_SECRET || "messato_secret",
      { expiresIn: "1d" }
    );

    return res.status(201).json({ 
      message: "Admin registered successfully",
      token,
      admin: { name: newAdmin.name, email: newAdmin.email }
    });

  } catch (err) {
    console.error("REGISTER ERROR FULL 👉", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
});

module.exports = router;
