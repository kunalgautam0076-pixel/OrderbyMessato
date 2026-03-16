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
   TEST CONNECTION & INIT TABLES
========================= */
(async () => {
  try {
    const conn = await db.getConnection();
    console.log("✅ MySQL connected to Aiven (Promise Pool)");

    // Ensure vendor_profiles table exists
    await conn.query(`
      CREATE TABLE IF NOT EXISTS vendor_profiles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        vendor_id INT NOT NULL UNIQUE,
        shop_name VARCHAR(255),
        owner_name VARCHAR(255),
        email VARCHAR(255),
        mobile VARCHAR(20),
        experience VARCHAR(100),
        description TEXT,
        profile_image TEXT,
        location TEXT,
        town VARCHAR(255),
        service_radius VARCHAR(50),
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        pure_veg TINYINT(1) DEFAULT 0,
        jain_food TINYINT(1) DEFAULT 0,
        satvik TINYINT(1) DEFAULT 0,
        special_diet TINYINT(1) DEFAULT 0,
        meal_type TEXT,
        cuisine VARCHAR(255),
        onion_garlic VARCHAR(50),
        operating_days VARCHAR(255),
        fssai_number VARCHAR(100),
        fssai_certificate TEXT,
        gst_certificate TEXT,
        shop_act_license TEXT,
        aadhaar_doc TEXT,
        pan_doc TEXT,
        account_holder VARCHAR(255),
        bank_name VARCHAR(255),
        account_number VARCHAR(100),
        ifsc_code VARCHAR(20),
        branch_name VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    console.log("✅ vendor_profiles table ready");

    conn.release();
  } catch (err) {
    console.error("❌ MySQL connection/init failed:", err.message);
  }
})();

module.exports = db;
