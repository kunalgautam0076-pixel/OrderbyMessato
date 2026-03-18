const express = require("express");
const router  = express.Router();
const verifyToken = require("../middleware/verifytoken");

const {
  getVendorEarningPanel,
  getVendorAnalytics,
  requestWithdrawal,
  depositCodCommission,
  getTransactions,
  getPaymentMethods,
} = require("../controllers/VendorEarningcontroller");

/* ─────────────────────────────────────────────────────
   vendorEarningRoutes.js
   All routes are vendor-auth protected
   Base: /api/vendor/earnings
───────────────────────────────────────────────────── */

/* ── Dashboard panel (all-in-one) ── */
router.get("/panel",verifyToken, getVendorEarningPanel);

/* ── Analytics with period filter ── */
router.get("/analytics",verifyToken, getVendorAnalytics);

/* ── Transaction history ── */
router.get("/transactions",verifyToken, getTransactions);

/* ── Bank / payment methods ── */
router.get("/payment-methods",verifyToken, getPaymentMethods);

/* ── Withdrawal request ── */
router.post("/withdraw",verifyToken, requestWithdrawal);

/* ── COD commission deposit ── */
router.post("/deposit-cod",verifyToken, depositCodCommission);
/* ══════════════════════════════════════════════════════════════
   ADD THIS TEMPORARY DEBUG ROUTE to vendorEarningRoutes.js
   Hit it from Postman/browser to see exactly what's in the DB.
   Remove after diagnosis.
   
   Route: GET /api/vendor/earnings/debug
══════════════════════════════════════════════════════════════ */

router.get("/debug", verifyToken, async (req, res) => {
  const vendorId = req.auth.id;
  const db = require("../config/db");

  try {
    // 1. All orders for this vendor
    const [orders] = await db.query(
      `SELECT id, status, total_amount, vendor_earning, admin_commission,
              payment_method, cod_commission_status, delivered_at, created_at
       FROM orders WHERE vendor_id = ?`,
      [vendorId]
    );

    // 2. Wallet transactions (may not exist)
    let walletTxns = [];
    try {
      const [rows] = await db.query(
        `SELECT * FROM vendor_wallet_transactions WHERE vendor_id = ? LIMIT 20`,
        [vendorId]
      );
      walletTxns = rows;
    } catch (e) {
      walletTxns = [`ERROR: ${e.message}`];
    }

    // 3. Check columns on orders table
    const [cols] = await db.query(`SHOW COLUMNS FROM orders`);

    res.json({
      vendorId,
      ordersCount: orders.length,
      deliveredCount: orders.filter(o => o.status === "Delivered").length,
      orders,                    // ← see if total_amount / vendor_earning are populated
      walletTxnsCount: walletTxns.length,
      walletTxns,                // ← see if any wallet records exist
      ordersTableColumns: cols.map(c => ({ field: c.Field, type: c.Type, default: c.Default })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


/* ══════════════════════════════════════════════════════════════
   ALSO: run this SQL directly in your DB to check the issue
   
   -- Check if vendor_earning is set on delivered orders:
   SELECT id, status, total_amount, vendor_earning, admin_commission
   FROM orders
   WHERE vendor_id = YOUR_VENDOR_ID AND status = 'Delivered';
   
   -- If vendor_earning = NULL and total_amount is populated,
   -- the fix in vendorEarningController.js will compute it automatically.
   
   -- If total_amount is also NULL/0 then the order data itself is wrong.
   
   -- Check wallet transactions:
   SELECT * FROM vendor_wallet_transactions WHERE vendor_id = YOUR_VENDOR_ID;
   
   -- If this table is empty, wallet was never written.
   -- The fixed controller computes everything from orders.total_amount directly.
   
   -- Optional: manually heal vendor_earning for existing delivered orders:
   UPDATE orders
   SET vendor_earning   = total_amount * 0.90,
       admin_commission = total_amount * 0.10
   WHERE status = 'Delivered'
     AND (vendor_earning IS NULL OR vendor_earning = 0)
     AND total_amount > 0;
══════════════════════════════════════════════════════════════ */

module.exports = router;
