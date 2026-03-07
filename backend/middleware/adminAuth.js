const express = require("express");
const router = express.Router();
const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const sendEmail = require("../utils/sendEmail");

/* =====================
   ADMIN LOGIN
===================== */
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    console.log("LOGIN REQUEST 👉", email, password);

    const [rows] = await db.query(
      "SELECT * FROM admins WHERE email = ? LIMIT 1",
      [email]
    );

    console.log("DB RESULT 👉", rows);

    if (rows.length === 0) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const admin = rows[0];

    console.log("ADMIN DATA 👉", admin);

    const match = await bcrypt.compare(password, admin.password);

    console.log("PASSWORD MATCH 👉", match);

    if (!match) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign(
      { id: admin.id, role: "admin" },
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
   ADMIN LOGOUT
===================== */
router.post("/logout", (req, res) => {
  const auth = req.headers.authorization || "";

  if (auth.startsWith("Bearer ")) {
    try {
      const decoded = jwt.verify(
        auth.split(" ")[1],
        process.env.JWT_SECRET || "messato_secret"
      );

      db.query(
        `INSERT INTO admin_audit_logs
         (admin_id, entity, action, description, ip_address)
         VALUES (?, 'admin', 'logout', 'Admin logged out', ?)`,
        [decoded.id, req.ip]
      );
    } catch {}
  }

  res.json({ success: true });
});

/* =====================
   DB HEALTH CHECK
===================== */
router.get("/health/db", async (req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ db: "OK" });
  } catch (err) {
    res.status(500).json({ db: "DOWN" });
  }
});

module.exports = router;