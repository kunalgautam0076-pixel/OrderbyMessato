const db              = require("../config/db");
const withdrawalModel = require("../models/withdrawalModel");
const walletModel     = require("../models/walletModel");

/* ─────────────────────────────────────────────────────
   adminEarningController.js
   All admin-side earning / commission / vendor overview
───────────────────────────────────────────────────── */

/* ══════════════════════════════════════════════════
   GET /admin/earnings/panel
   Full admin dashboard — overview + vendors + withdrawals + COD
══════════════════════════════════════════════════ */
const getAdminEarningPanel = async (req, res) => {
  try {

    /* ── Platform overview ── */
    const [[overview]] = await db.query(
      `SELECT
         COALESCE(SUM(total_amount),     0) AS grossTotal,
         COALESCE(SUM(vendor_earning),   0) AS totalVendorPaid,
         COALESCE(SUM(admin_commission), 0) AS totalCommission,
         COUNT(*)                            AS totalOrders
       FROM orders
       WHERE status = 'Delivered'`
    );

    /* ── COD commission totals ── */
    const [[codOverview]] = await db.query(
      `SELECT
         COALESCE(SUM(admin_commission), 0) AS totalCodCommission,
         COALESCE(SUM(CASE WHEN cod_commission_status='Pending'  THEN admin_commission ELSE 0 END), 0) AS codPending,
         COALESCE(SUM(CASE WHEN cod_commission_status='Deducted' THEN admin_commission ELSE 0 END), 0) AS codCollected
       FROM orders
       WHERE status = 'Delivered' AND payment_method = 'COD'`
    );

    /* ── Pending withdrawals total ── */
    const [[pendingWithdrawals]] = await db.query(
      `SELECT
         COUNT(*)       AS pendingCount,
         COALESCE(SUM(amount), 0) AS pendingTotal
       FROM withdrawal_requests
       WHERE status = 'Pending'`
    );

    /* ── Monthly revenue for chart (last 6 months) ── */
    const [monthlyRevenue] = await db.query(
      `SELECT
         DATE_FORMAT(delivered_at, '%b')       AS month,
         DATE_FORMAT(delivered_at, '%Y-%m')    AS monthKey,
         COALESCE(SUM(CASE WHEN payment_method != 'COD' THEN admin_commission ELSE 0 END), 0) AS online,
         COALESCE(SUM(CASE WHEN payment_method  = 'COD' THEN admin_commission ELSE 0 END), 0) AS cod
       FROM orders
       WHERE status = 'Delivered'
         AND delivered_at >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
       GROUP BY DATE_FORMAT(delivered_at, '%Y-%m'), DATE_FORMAT(delivered_at, '%b')
       ORDER BY monthKey ASC`
    );

    /* ── All vendors with earning stats ── */
    const [vendors] = await db.query(
      `SELECT
         v.vendor_id                             AS id,
         v.shop_name                             AS name,
         v.owner_name                            AS ownerName,
         v.email,
         v.is_active                             AS active,
         COALESCE(o.totalOrders,     0)          AS orders,
         COALESCE(o.grossValue,      0)          AS grossValue,
         COALESCE(o.vendorShare,     0)          AS vendorShare,
         COALESCE(o.commission,      0)          AS commission,
         COALESCE(o.codTotal,        0)          AS codTotal,
         COALESCE(o.codDue,          0)          AS codDue,
         COALESCE(o.avgCommission,   0)          AS avgCommission
       FROM vendors v
       LEFT JOIN (
         SELECT
           vendor_id,
           COUNT(*)                                          AS totalOrders,
           SUM(total_amount)                                 AS grossValue,
           SUM(vendor_earning)                               AS vendorShare,
           SUM(admin_commission)                             AS commission,
           SUM(CASE WHEN payment_method='COD' THEN admin_commission ELSE 0 END) AS codTotal,
           SUM(CASE WHEN payment_method='COD' AND cod_commission_status='Pending'
                    THEN admin_commission ELSE 0 END)        AS codDue,
           AVG(commission_percentage)                        AS avgCommission
         FROM orders
         WHERE status = 'Delivered'
         GROUP BY vendor_id
       ) o ON o.vendor_id = v.vendor_id
       WHERE v.status = 'approved'
       ORDER BY COALESCE(o.vendorShare, 0) DESC`
    );

    /* ── All withdrawal requests ── */
    const withdrawals = await withdrawalModel.getAll(100);

    /* ── COD commission per vendor ── */
    const [codSummary] = await db.query(
      `SELECT
         v.vendor_id                    AS vendorId,
         v.shop_name                    AS vendorName,
         COALESCE(SUM(o.total_amount), 0)     AS codTotal,
         COALESCE(SUM(o.admin_commission), 0) AS commission,
         COALESCE(SUM(CASE WHEN o.cod_commission_status='Deducted' THEN o.admin_commission ELSE 0 END), 0) AS deposited,
         COALESCE(SUM(CASE WHEN o.cod_commission_status='Pending'  THEN o.admin_commission ELSE 0 END), 0) AS remaining
       FROM vendors v
       LEFT JOIN orders o ON o.vendor_id = v.vendor_id
         AND o.status = 'Delivered'
         AND o.payment_method = 'COD'
       WHERE v.status = 'approved'
       GROUP BY v.vendor_id, v.shop_name
       HAVING codTotal > 0
       ORDER BY remaining DESC`
    );

    res.json({
      overview: {
        grossTotal:        Number(overview.grossTotal),
        totalVendorPaid:   Number(overview.totalVendorPaid),
        commissionEarned:  Number(overview.totalCommission),
        totalOrders:       Number(overview.totalOrders),
        codCommission:     Number(codOverview.totalCodCommission),
        codPending:        Number(codOverview.codPending),
        codCollected:      Number(codOverview.codCollected),
        onlineCommission:  Number(overview.totalCommission) - Number(codOverview.totalCodCommission),
        pendingWithdrawals: Number(pendingWithdrawals.pendingTotal),
        pendingCount:      Number(pendingWithdrawals.pendingCount),
      },
      monthlyRevenue,
      vendors,
      withdrawals,
      codSummary,
    });
  } catch (err) {
    console.error("ADMIN PANEL ERROR:", err);
    res.status(500).json({ message: "Failed to load admin panel" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/vendors
   Just vendor list with stats (for table/ranking)
══════════════════════════════════════════════════ */
const getVendorList = async (req, res) => {
  try {
    const period = req.query.period || "all"; // all | month | week
    let dateFilter = "";

    if (period === "month") {
      dateFilter = "AND MONTH(o.delivered_at)=MONTH(CURDATE()) AND YEAR(o.delivered_at)=YEAR(CURDATE())";
    } else if (period === "week") {
      dateFilter = "AND YEARWEEK(o.delivered_at,1)=YEARWEEK(CURDATE(),1)";
    }

    const [vendors] = await db.query(
      `SELECT
         v.vendor_id                             AS id,
         v.shop_name                             AS name,
         v.owner_name                            AS ownerName,
         v.email,
         v.is_active                             AS active,
         COALESCE(o.totalOrders,  0)             AS orders,
         COALESCE(o.grossValue,   0)             AS grossValue,
         COALESCE(o.vendorShare,  0)             AS vendorShare,
         COALESCE(o.commission,   0)             AS commission,
         COALESCE(o.codDue,       0)             AS codDue
       FROM vendors v
       LEFT JOIN (
         SELECT
           vendor_id,
           COUNT(*)                AS totalOrders,
           SUM(total_amount)       AS grossValue,
           SUM(vendor_earning)     AS vendorShare,
           SUM(admin_commission)   AS commission,
           SUM(CASE WHEN payment_method='COD' AND cod_commission_status='Pending'
                    THEN admin_commission ELSE 0 END) AS codDue
         FROM orders
         WHERE status = 'Delivered' ${dateFilter}
         GROUP BY vendor_id
       ) o ON o.vendor_id = v.vendor_id
       WHERE v.status = 'approved'
       ORDER BY COALESCE(o.vendorShare, 0) DESC`
    );

    res.json({ vendors });
  } catch (err) {
    console.error("VENDOR LIST ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor list" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/vendor/:vendorId
   Single vendor full detail (for admin drill-down)
══════════════════════════════════════════════════ */
const getVendorDetail = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const [[vendor]] = await db.query(
      `SELECT v.*, vp.bank_name, vp.account_number, vp.ifsc_code,
              vp.account_holder, vp.branch_name
       FROM vendors v
       LEFT JOIN vendor_profiles vp ON vp.vendor_id = v.vendor_id
       WHERE v.vendor_id = ?`,
      [vendorId]
    );
    if (!vendor) return res.status(404).json({ message: "Vendor not found" });

    const stats          = await walletModel.getEarningStats(vendorId);
    const walletSummary  = await walletModel.getWalletSummary(vendorId);
    const graph          = await walletModel.getGraphData(vendorId);
    const transactions   = await walletModel.getTransactions(vendorId, 20);
    const codDue         = await walletModel.getCodCommissionDue(vendorId);
    const withdrawn      = await walletModel.getTotalWithdrawn(vendorId);
    const grossData      = await walletModel.getGrossOrderValue(vendorId);

    res.json({
      vendor: {
        id:         vendor.vendor_id,
        name:       vendor.shop_name,
        ownerName:  vendor.owner_name,
        email:      vendor.email,
        phone:      vendor.phone,
        isActive:   vendor.is_active,
        bankName:   vendor.bank_name,
        accountNum: vendor.account_number,
        ifsc:       vendor.ifsc_code,
        holder:     vendor.account_holder,
      },
      wallet: {
        availableBalance:  Number(walletSummary.availableBalance),
        processingBalance: Number(walletSummary.processingBalance),
        totalEarned:       Number(grossData.totalVendorEarning),
        grossTotal:        Number(grossData.grossTotal),
        totalCommission:   Number(grossData.totalCommission),
        withdrawn,
        codCommissionDue:  codDue,
        totalOrders:       Number(grossData.totalOrders),
      },
      stats,
      graph,
      transactions,
    });
  } catch (err) {
    console.error("VENDOR DETAIL ERROR:", err);
    res.status(500).json({ message: "Failed to load vendor detail" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/approve
   Admin approves a withdrawal request
══════════════════════════════════════════════════ */
const approveWithdrawal = async (req, res) => {
  try {
    const adminId   = req.auth.id;
    const requestId = req.params.id;

    const request = await withdrawalModel.getById(requestId);
    if (!request)
      return res.status(404).json({ message: "Withdrawal request not found" });
    if (request.status !== "Pending")
      return res.status(400).json({ message: `Request is already ${request.status}` });

    /* ── Approve request ── */
    await withdrawalModel.approveRequest(requestId, adminId);

    /* ── Update wallet transaction to Completed ── */
    await db.query(
      `UPDATE vendor_wallet_transactions
       SET status = 'Completed'
       WHERE vendor_id = ?
         AND type = 'WITHDRAWAL'
         AND status = 'Processing'
       ORDER BY created_at DESC
       LIMIT 1`,
      [request.vendor_id]
    );

    res.json({ success: true, message: "Withdrawal approved successfully" });
  } catch (err) {
    console.error("APPROVE WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to approve withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/complete
   Admin marks withdrawal as completed (paid out)
══════════════════════════════════════════════════ */
const completeWithdrawal = async (req, res) => {
  try {
    const requestId = req.params.id;

    const request = await withdrawalModel.getById(requestId);
    if (!request)
      return res.status(404).json({ message: "Request not found" });

    await withdrawalModel.completeRequest(requestId);
    res.json({ success: true, message: "Withdrawal marked as completed" });
  } catch (err) {
    console.error("COMPLETE WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to complete withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   POST /admin/withdrawals/:id/reject
   Admin rejects a withdrawal request
══════════════════════════════════════════════════ */
const rejectWithdrawal = async (req, res) => {
  try {
    const adminId   = req.auth.id;
    const requestId = req.params.id;
    const remarks   = req.body.remarks || "Rejected by admin";

    const request = await withdrawalModel.getById(requestId);
    if (!request)
      return res.status(404).json({ message: "Request not found" });

    await withdrawalModel.rejectRequest(requestId, remarks, adminId);

    /* ── Reverse the wallet debit ── */
    await walletModel.insertTransaction({
      vendor_id: request.vendor_id,
      type:      "WITHDRAWAL",
      amount:    request.amount,
      credit:    request.amount,
      debit:     0,
      status:    "Completed",
      notes:     `Withdrawal rejected: ${remarks}`,
      source:    "ADMIN",
    });

    res.json({ success: true, message: "Withdrawal rejected and amount reversed" });
  } catch (err) {
    console.error("REJECT WITHDRAWAL ERROR:", err);
    res.status(500).json({ message: "Failed to reject withdrawal" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/withdrawals
   All withdrawal requests with filters
══════════════════════════════════════════════════ */
const getAllWithdrawals = async (req, res) => {
  try {
    const status = req.query.status || null;
    let query  = `
      SELECT wr.*,
             v.shop_name  AS vendorName,
             v.owner_name AS ownerName,
             vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
      FROM withdrawal_requests wr
      JOIN vendors v ON v.vendor_id = wr.vendor_id
      LEFT JOIN vendor_profiles vp ON vp.vendor_id = wr.vendor_id
    `;
    const params = [];
    if (status) {
      query += " WHERE wr.status = ?";
      params.push(status);
    }
    query += " ORDER BY wr.created_at DESC LIMIT 100";

    const [rows] = await db.query(query, params);
    res.json({ withdrawals: rows });
  } catch (err) {
    console.error("GET WITHDRAWALS ERROR:", err);
    res.status(500).json({ message: "Failed to load withdrawals" });
  }
};

/* ══════════════════════════════════════════════════
   GET /admin/earnings/cod-summary
   COD commission summary per vendor
══════════════════════════════════════════════════ */
const getCodSummary = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         v.vendor_id                    AS vendorId,
         v.shop_name                    AS vendorName,
         v.owner_name                   AS ownerName,
         COALESCE(SUM(o.total_amount),  0) AS codTotal,
         COALESCE(SUM(o.admin_commission), 0) AS commission,
         COALESCE(SUM(CASE WHEN o.cod_commission_status='Deducted' THEN o.admin_commission ELSE 0 END), 0) AS deposited,
         COALESCE(SUM(CASE WHEN o.cod_commission_status='Pending'  THEN o.admin_commission ELSE 0 END), 0) AS remaining,
         COUNT(o.id) AS totalCodOrders
       FROM vendors v
       LEFT JOIN orders o ON o.vendor_id = v.vendor_id
         AND o.status = 'Delivered'
         AND o.payment_method = 'COD'
       WHERE v.status = 'approved'
       GROUP BY v.vendor_id, v.shop_name, v.owner_name
       HAVING codTotal > 0
       ORDER BY remaining DESC`
    );
    res.json({ codSummary: rows });
  } catch (err) {
    console.error("COD SUMMARY ERROR:", err);
    res.status(500).json({ message: "Failed to load COD summary" });
  }
};

module.exports = {
  getAdminEarningPanel,
  getVendorList,
  getVendorDetail,
  approveWithdrawal,
  completeWithdrawal,
  rejectWithdrawal,
  getAllWithdrawals,
  getCodSummary,
};
