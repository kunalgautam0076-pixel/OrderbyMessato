const express = require("express");
const router  = express.Router();
const verifyToken = require("../middleware/verifytoken");
const Order = require("../models/orderMongoModel");
const VendorWalletTransaction = require("../models/vendorWalletTransactionMongoModel");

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

  try {
    // 1. All orders for this vendor
    const orders = await Order.find({ vendor_id: vendorId }).select(
      'status total_amount vendor_earning admin_commission payment_method cod_commission_status delivered_at created_at'
    );

    // 2. Wallet transactions (may not exist)
    let walletTxns = [];
    try {
      walletTxns = await VendorWalletTransaction.find({ vendor_id: vendorId }).limit(20);
    } catch (e) {
      walletTxns = [`ERROR: ${e.message}`];
    }

    res.json({
      vendorId,
      ordersCount: orders.length,
      deliveredCount: orders.filter(o => o.status === "Delivered").length,
      orders,                    // ← see if total_amount / vendor_earning are populated
      walletTxnsCount: walletTxns.length,
      walletTxns,                // ← see if any wallet records exist
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
