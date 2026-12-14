const cron = require("node-cron");
const { UserSubscription, VendorSubscription } = require("../models/subscriptionMongoModel");

// 🕛 DAILY CRON – runs every day at 12:05 AM
cron.schedule("5 0 * * *", async () => {
  console.log("🕛 Running subscription expiry cron...");

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 🔴 EXPIRE USER SUBSCRIPTIONS
  try {
    const result = await UserSubscription.updateMany(
      {
        status: 'active',
        end_date: { $ne: null, $lt: today }
      },
      { $set: { status: 'expired' } }
    );
    console.log(`✅ User subscriptions expired: ${result.modifiedCount}`);
  } catch (err) {
    console.error("❌ USER SUB EXPIRY ERROR:", err);
  }

  // 🔴 EXPIRE VENDOR SUBSCRIPTIONS
  try {
    const result = await VendorSubscription.updateMany(
      {
        status: 'active',
        end_date: { $ne: null, $lt: today }
      },
      { $set: { status: 'expired' } }
    );
    console.log(`✅ Vendor subscriptions expired: ${result.modifiedCount}`);
  } catch (err) {
    console.error("❌ VENDOR SUB EXPIRY ERROR:", err);
  }
});

module.exports = cron;
