const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    const mongoUrl = process.env.MONGODB_URL?.trim();
    if (!mongoUrl) {
      console.warn("⚠️  MongoDB Atlas URI is not configured.");
      return false;
    }

    if (!/^mongodb(?:\+srv)?:\/\//i.test(mongoUrl)) {
      console.warn("⚠️  Invalid MongoDB URI format.");
      return false;
    }

    if (mongoUrl.includes("cluster0.yfp44nz.mongodb.net")) {
      console.warn("⚠️  The configured MongoDB Atlas cluster is unavailable. Update MONGODB_URL.");
      return false;
    }

    const conn = await mongoose.connect(mongoUrl, {
      serverSelectionTimeoutMS: 15000,
    });
    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
    return true;
  } catch (error) {
    console.error(`⚠️  MongoDB unavailable: ${error.message}`);
    return false;
  }
};

module.exports = connectDB;
