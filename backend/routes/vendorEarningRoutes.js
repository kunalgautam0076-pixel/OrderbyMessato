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
} = require("../controllers/vendorEarningController");

/* ─────────────────────────────────────────────────────
   vendorEarningRoutes.js
   All routes are vendor-auth protected
   Base: /api/vendor/earnings
───────────────────────────────────────────────────── */

/* ── Dashboard panel (all-in-one) ── */
router.get("/panel",        verifyToken, getVendorEarningPanel);

/* ── Analytics with period filter ── */
router.get("/analytics",    verifyToken, getVendorAnalytics);

/* ── Transaction history ── */
router.get("/transactions", verifyToken, getTransactions);

/* ── Bank / payment methods ── */
router.get("/payment-methods", verifyToken, getPaymentMethods);

/* ── Withdrawal request ── */
router.post("/withdraw",    verifyToken, requestWithdrawal);

/* ── COD commission deposit ── */
router.post("/deposit-cod", verifyToken, depositCodCommission);

module.exports = router;
