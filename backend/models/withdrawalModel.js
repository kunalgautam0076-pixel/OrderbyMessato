const db = require("../config/db");

/* ─────────────────────────────────────────────────────
   withdrawalModel.js
   All DB queries for withdrawal_requests table
───────────────────────────────────────────────────── */

/* ── 1. Create a withdrawal request ── */
const createRequest = async (vendorId, amount) => {
  const ref = `WTH-${Date.now().toString().slice(-8)}`;
  const [result] = await db.query(
    `INSERT INTO withdrawal_requests (vendor_id, amount, status, reference_id)
     VALUES (?, ?, 'Pending', ?)`,
    [vendorId, amount, ref]
  );
  return { id: result.insertId, ref };
};

/* ── 2. Get all withdrawal requests for a vendor ── */
const getByVendor = async (vendorId) => {
  const [rows] = await db.query(
    `SELECT wr.*,
            vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
     FROM withdrawal_requests wr
     LEFT JOIN vendor_profiles vp ON vp.vendor_id = wr.vendor_id
     WHERE wr.vendor_id = ?
     ORDER BY wr.created_at DESC`,
    [vendorId]
  );
  return rows;
};

/* ── 3. Get all pending withdrawal requests (admin) ── */
const getAllPending = async () => {
  const [rows] = await db.query(
    `SELECT wr.*,
            v.shop_name  AS vendorName,
            v.owner_name AS ownerName,
            v.email      AS vendorEmail,
            vp.bank_name, vp.account_number, vp.ifsc_code,
            vp.account_holder, vp.branch_name
     FROM withdrawal_requests wr
     JOIN vendors v        ON v.vendor_id  = wr.vendor_id
     LEFT JOIN vendor_profiles vp ON vp.vendor_id = wr.vendor_id
     WHERE wr.status = 'Pending'
     ORDER BY wr.created_at ASC`
  );
  return rows;
};

/* ── 4. Get all withdrawal requests (admin, all statuses) ── */
const getAll = async (limit = 50) => {
  const [rows] = await db.query(
    `SELECT wr.*,
            v.shop_name  AS vendorName,
            v.owner_name AS ownerName,
            vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
     FROM withdrawal_requests wr
     JOIN vendors v        ON v.vendor_id  = wr.vendor_id
     LEFT JOIN vendor_profiles vp ON vp.vendor_id = wr.vendor_id
     ORDER BY wr.created_at DESC
     LIMIT ?`,
    [limit]
  );
  return rows;
};

/* ── 5. Approve a withdrawal request ── */
const approveRequest = async (requestId, adminId) => {
  await db.query(
    `UPDATE withdrawal_requests
     SET status = 'Processing', approved_by = ?, approved_at = NOW()
     WHERE id = ? AND status = 'Pending'`,
    [adminId, requestId]
  );
};

/* ── 6. Complete a withdrawal request ── */
const completeRequest = async (requestId) => {
  await db.query(
    `UPDATE withdrawal_requests
     SET status = 'Completed', updated_at = NOW()
     WHERE id = ?`,
    [requestId]
  );
};

/* ── 7. Reject a withdrawal request ── */
const rejectRequest = async (requestId, remarks, adminId) => {
  await db.query(
    `UPDATE withdrawal_requests
     SET status = 'Rejected', remarks = ?, approved_by = ?, updated_at = NOW()
     WHERE id = ?`,
    [remarks, adminId, requestId]
  );
};

/* ── 8. Get single request by id ── */
const getById = async (requestId) => {
  const [[row]] = await db.query(
    `SELECT wr.*,
            v.shop_name AS vendorName,
            vp.bank_name, vp.account_number, vp.ifsc_code, vp.account_holder
     FROM withdrawal_requests wr
     JOIN vendors v ON v.vendor_id = wr.vendor_id
     LEFT JOIN vendor_profiles vp ON vp.vendor_id = wr.vendor_id
     WHERE wr.id = ?`,
    [requestId]
  );
  return row;
};

module.exports = {
  createRequest,
  getByVendor,
  getAllPending,
  getAll,
  approveRequest,
  completeRequest,
  rejectRequest,
  getById,
};
