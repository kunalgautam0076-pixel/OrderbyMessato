const db = require("../config/db");

/* ─────────────────────────────────────────────────────
   walletModel.js
   All raw DB queries for vendor wallet / earnings
───────────────────────────────────────────────────── */

/* ── 1. Wallet balance summary ── */
const getWalletSummary = async (vendorId) => {
  const [[row]] = await db.query(
    `SELECT
       COALESCE(SUM(credit), 0)                                        AS totalCredit,
       COALESCE(SUM(debit),  0)                                        AS totalDebit,
       COALESCE(SUM(CASE WHEN status='Completed' THEN credit - debit ELSE 0 END), 0) AS availableBalance,
       COALESCE(SUM(CASE WHEN status='Processing' AND credit > 0 THEN credit ELSE 0 END), 0) AS processingBalance
     FROM vendor_wallet_transactions
     WHERE vendor_id = ?`,
    [vendorId]
  );
  return row;
};

/* ── 2. COD commission due (Pending ONLINE_EARNING from COD orders not yet deducted) ── */
const getCodCommissionDue = async (vendorId) => {
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(ABS(debit)), 0) AS codDue
     FROM vendor_wallet_transactions
     WHERE vendor_id = ?
       AND type = 'COD_COMMISSION'
       AND status = 'Completed'
       AND settlement_status = 'Pending'`,
    [vendorId]
  );
  return Number(row.codDue);
};

/* ── 3. Total withdrawn ── */
const getTotalWithdrawn = async (vendorId) => {
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(debit), 0) AS totalWithdrawn
     FROM vendor_wallet_transactions
     WHERE vendor_id = ? AND type = 'WITHDRAWAL' AND status = 'Completed'`,
    [vendorId]
  );
  return Number(row.totalWithdrawn);
};

/* ── 4. Earning stats (today / weekly / monthly) ── */
const getEarningStats = async (vendorId) => {
  const [[today]] = await db.query(
    `SELECT COALESCE(SUM(vendor_earning), 0) AS amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered' AND DATE(delivered_at) = CURDATE()`,
    [vendorId]
  );
  const [[weekly]] = await db.query(
    `SELECT COALESCE(SUM(vendor_earning), 0) AS amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'
       AND YEARWEEK(delivered_at, 1) = YEARWEEK(CURDATE(), 1)`,
    [vendorId]
  );
  const [[monthly]] = await db.query(
    `SELECT COALESCE(SUM(vendor_earning), 0) AS amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'
       AND MONTH(delivered_at) = MONTH(CURDATE())
       AND YEAR(delivered_at)  = YEAR(CURDATE())`,
    [vendorId]
  );
  const [[allTime]] = await db.query(
    `SELECT COALESCE(SUM(vendor_earning), 0) AS amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'`,
    [vendorId]
  );
  return {
    today:   Number(today.amount),
    weekly:  Number(weekly.amount),
    monthly: Number(monthly.amount),
    allTime: Number(allTime.amount),
  };
};

/* ── 5. 7-day graph data ── */
const getGraphData = async (vendorId) => {
  const [rows] = await db.query(
    `SELECT DATE(delivered_at) AS date,
            COALESCE(SUM(vendor_earning), 0) AS amount
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'
       AND delivered_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
     GROUP BY DATE(delivered_at)
     ORDER BY date ASC`,
    [vendorId]
  );
  return rows;
};

/* ── 6. Recent transactions ── */
const getTransactions = async (vendorId, limit = 30) => {
  const [rows] = await db.query(
    `SELECT
       id, type, amount, credit, debit, balance,
       status, notes, source, created_at,
       COALESCE(reference_id, CONCAT('TXN-', id)) AS ref
     FROM vendor_wallet_transactions
     WHERE vendor_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
    [vendorId, limit]
  );
  return rows;
};

/* ── 7. COD orders pending deposit ── */
const getCodPendingOrders = async (vendorId) => {
  const [rows] = await db.query(
    `SELECT
       id AS orderId,
       total_amount,
       vendor_earning,
       admin_commission,
       commission_percentage,
       cod_commission_status,
       delivered_at,
       created_at
     FROM orders
     WHERE vendor_id = ?
       AND payment_method = 'COD'
       AND status = 'Delivered'
       AND cod_commission_status = 'Pending'
     ORDER BY delivered_at DESC`,
    [vendorId]
  );
  return rows;
};

/* ── 8. Insert a wallet transaction ── */
const insertTransaction = async ({
  vendor_id, type, amount, credit = 0, debit = 0,
  status = "Completed", notes = null, source = "SYSTEM",
  order_id = null,
  settlement_status = null   // ADD THIS
}) => {
  const [[bal]] = await db.query(
    `SELECT COALESCE(balance, 0) AS lastBalance
     FROM vendor_wallet_transactions
     WHERE vendor_id = ? ORDER BY id DESC LIMIT 1`,
    [vendor_id]
  );
  const newBalance = Number(bal?.lastBalance || 0) + credit - debit;

  const [result] = await db.query(
    `INSERT INTO vendor_wallet_transactions
       (vendor_id, order_id, type, amount, credit, debit, balance, status, notes, source, settlement_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,   // ADD settlement_status column
    [vendor_id, order_id || null, type, amount, credit, debit, newBalance, status, notes, source, settlement_status]
  );
  return result.insertId;
};

/* ── 9. Gross order value ── */
const getGrossOrderValue = async (vendorId) => {
  const [[row]] = await db.query(
    `SELECT
       COALESCE(SUM(total_amount), 0)    AS grossTotal,
       COALESCE(SUM(admin_commission), 0) AS totalCommission,
       COALESCE(SUM(vendor_earning), 0)   AS totalVendorEarning,
       COUNT(*)                            AS totalOrders
     FROM orders
     WHERE vendor_id = ? AND status = 'Delivered'`,
    [vendorId]
  );
  return row;
};
// In insertTransaction, update the INSERT query to include settlement_status

module.exports = {
  getWalletSummary,
  getCodCommissionDue,
  getTotalWithdrawn,
  getEarningStats,
  getGraphData,
  getTransactions,
  getCodPendingOrders,
  insertTransaction,
  getGrossOrderValue,
  
};
