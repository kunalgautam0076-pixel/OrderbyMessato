const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const Admin = require("../models/adminMongoModel");
const sendEmail = require("../utils/sendEmail");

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

/* =====================
   ADMIN FORGOT PASSWORD
===================== */
router.post("/forgot-password", async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const admin = await Admin.findOne({ email });
    if (!admin) {
      return res.status(404).json({ message: "No admin found with this email" });
    }

    const resetToken = crypto.randomBytes(24).toString("hex");
    admin.resetPasswordToken = resetToken;
    admin.resetPasswordExpires = new Date(Date.now() + 30 * 60 * 1000);
    await admin.save();

    const adminBaseUrl = process.env.ADMIN_APP_URL || "http://localhost:5174";
    const resetLink = `${adminBaseUrl}/admin-reset-password/${resetToken}`;

    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      await sendEmail({
        to: admin.email,
        subject: "Messato Admin Password Reset",
        html: `<p>Click the link below to reset your password (valid for 30 minutes):</p><p><a href="${resetLink}">${resetLink}</a></p>`,
      });
      return res.json({ message: "Password reset link sent to your email" });
    }

    console.log("🔑 Admin password reset link:", resetLink);
    return res.json({
      message: "Reset link generated (email not configured)",
      resetToken,
      resetLink,
    });
  } catch (err) {
    console.error("FORGOT PASSWORD ERROR:", err);
    return res.status(500).json({ message: "Failed to process forgot password" });
  }
});

/* =====================
   ADMIN RESET PASSWORD
===================== */
router.post("/reset-password/:token", async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password || password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const admin = await Admin.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!admin) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    const salt = await bcrypt.genSalt(10);
    admin.password = await bcrypt.hash(password, salt);
    admin.resetPasswordToken = null;
    admin.resetPasswordExpires = null;
    await admin.save();

    return res.json({ message: "Password updated successfully" });
  } catch (err) {
    console.error("RESET PASSWORD ERROR:", err);
    return res.status(500).json({ message: "Password reset failed" });
  }
});

module.exports = router;
