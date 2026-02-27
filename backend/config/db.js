const mysql = require("mysql2/promise"); // ✅ USE PROMISE VERSION

// const mysql = require("mysql2/promise");


if (!process.env.MYSQL_SERVICE_URL) {
  throw new Error("❌ MYSQL_SERVICE_URL missing in .env");
}

const db = mysql.createPool({
  uri: process.env.MYSQL_SERVICE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
    timezone: "+05:30",
});

/* =========================
   TEST CONNECTION
========================= */
(async () => {
  try {
    const conn = await db.getConnection();
    console.log("✅ MySQL connected to Aiven (Promise Pool)");
    conn.release();
  } catch (err) {
    console.error("❌ MySQL connection failed:", err.message);
  }
})();

module.exports = db;
