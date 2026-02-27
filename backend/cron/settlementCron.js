const db = require("../config/db");

const runSettlement = async () => {
  try {
    console.log("⏳ Running settlement job...");

    /* ==============================
       ✅ SETTLE ORDER EARNINGS
    ============================== */
 const [result] = await db.query(`
  UPDATE vendor_wallet_transactions vwt
  INNER JOIN orders o 
    ON o.id = vwt.order_id
  SET 
    vwt.status = 'Completed',
    o.settlement_status = 'Settled'
  WHERE 
    LOWER(vwt.status) = 'processing'
    AND LOWER(vwt.type) = 'online_earning'
    AND o.settlement_date IS NOT NULL
    AND o.settlement_date <= NOW()
    AND (o.settlement_status IS NULL OR o.settlement_status != 'Settled')
`);

    console.log(`✅ Settlement done — Rows affected: ${result.affectedRows}`);

    /* ==============================
       🔍 DEBUG — WHAT IS STILL PENDING?
    ============================== */
const [pending] = await db.query(`
  SELECT 
    vwt.id,
    vwt.status,
    vwt.type,
    o.settlement_date,
    NOW() AS nowTime,
    TIMESTAMPDIFF(SECOND, NOW(), o.settlement_date) AS seconds_left
  FROM vendor_wallet_transactions vwt
  INNER JOIN orders o ON o.id = vwt.order_id
  WHERE LOWER(vwt.status) = 'processing'
  AND LOWER(vwt.type) = 'online_earning'
`);
console.log(pending);

    if (pending.length > 0) {
      console.log("⚠️ Still waiting for settlement:");
      pending.forEach(row => {
        console.log(row);
      });
    } else {
      console.log("🎉 No pending settlements");
    }

  } catch (err) {
    console.error("❌ Settlement cron error:", err);
  }
};

module.exports = runSettlement;