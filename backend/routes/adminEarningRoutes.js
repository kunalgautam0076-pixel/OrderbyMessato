const express = require("express");
const router  = express.Router();
const verifyToken  = require("../middleware/verifytoken");
// const verifyAdmin  = require("../middleware/verifyAdmin"); // uncomment if you have admin middleware

const {
  getAdminEarningPanel,
  getVendorList,
  getVendorDetail,
  approveWithdrawal,
  completeWithdrawal,
  rejectWithdrawal,
  getAllWithdrawals,
  getCodSummary,
} = require("../controllers/adminEarningController");

/* ─────────────────────────────────────────────────────
   adminEarningRoutes.js
   All routes are admin-auth protected
   Base: /api/admin/earnings
───────────────────────────────────────────────────── */

/* ── Full dashboard panel ── */
router.get("/panel",                   verifyToken, getAdminEarningPanel);

/* ── Vendor list with stats ── */
router.get("/vendors",                 verifyToken, getVendorList);

/* ── Single vendor drill-down ── */
router.get("/vendor/:vendorId",        verifyToken, getVendorDetail);

/* ── COD commission summary ── */
router.get("/cod-summary",             verifyToken, getCodSummary);

/* ── All withdrawals (with optional ?status=Pending filter) ── */
router.get("/withdrawals",             verifyToken, getAllWithdrawals);

/* ── Approve withdrawal ── */
router.post("/withdrawals/:id/approve",  verifyToken, approveWithdrawal);

/* ── Complete withdrawal (paid out) ── */
router.post("/withdrawals/:id/complete", verifyToken, completeWithdrawal);

/* ── Reject withdrawal ── */
router.post("/withdrawals/:id/reject",   verifyToken, rejectWithdrawal);

module.exports = router;
