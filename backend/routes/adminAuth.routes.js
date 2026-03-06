const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const logAdminAction = require("../utils/auditLogger");

const router = express.Router();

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


module.exports = router;
