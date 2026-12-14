/* ─────────────────────────────────────────────────────
   withdrawalModel.js  (Mongoose / MongoDB — no MySQL)
   All helper queries for the withdrawal_requests collection.
───────────────────────────────────────────────────── */
const mongoose = require("mongoose");
const WithdrawalRequest = require("./withdrawalRequestMongoModel");
const Vendor            = require("./vendorMongoModel");
const VendorProfile     = require("./vendorProfileMongoModel");

const toId = (id) => {
  try { return new mongoose.Types.ObjectId(id); } catch { return id; }
};

/* ── 1. Create a withdrawal request ── */
const createRequest = async (vendorId, amount) => {
  const ref = `WTH-${Date.now().toString().slice(-8)}`;
  const req = new WithdrawalRequest({
    vendor_id:    vendorId,
    amount,
    status:       "Pending",
    reference_id: ref,
  });
  await req.save();
  return { id: req._id, ref };
};

/* ── 2. Get all withdrawal requests for a vendor ── */
const getByVendor = async (vendorId) => {
  return WithdrawalRequest.find({ vendor_id: vendorId })
    .sort({ created_at: -1 })
    .lean();
};

/* ── 3. Get all pending withdrawal requests (admin) ── */
const getAllPending = async () => {
  // Aggregate to join vendor + profile data
  return WithdrawalRequest.aggregate([
    { $match: { status: "Pending" } },
    {
      $lookup: {
        from:         "vendors",
        localField:   "vendor_id",
        foreignField: "_id",
        as:           "vendor",
      }
    },
    { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from:         "vendorprofiles",
        localField:   "vendor.vendor_id",
        foreignField: "vendor_id",
        as:           "profile",
      }
    },
    { $unwind: { path: "$profile", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 1, vendor_id: 1, amount: 1, status: 1,
        reference_id: 1, created_at: 1, updated_at: 1,
        vendorName:   "$vendor.shop_name",
        ownerName:    "$vendor.owner_name",
        vendorEmail:  "$vendor.email",
        bank_name:       "$profile.bank_name",
        account_number:  "$profile.account_number",
        ifsc_code:       "$profile.ifsc_code",
        account_holder:  "$profile.account_holder",
        branch_name:     "$profile.branch_name",
      }
    },
    { $sort: { created_at: 1 } },
  ]);
};

/* ── 4. Get all withdrawal requests (admin, all statuses) ── */
const getAll = async (limit = 50) => {
  return WithdrawalRequest.aggregate([
    {
      $lookup: {
        from:         "vendors",
        localField:   "vendor_id",
        foreignField: "_id",
        as:           "vendor",
      }
    },
    { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from:         "vendorprofiles",
        localField:   "vendor.vendor_id",
        foreignField: "vendor_id",
        as:           "profile",
      }
    },
    { $unwind: { path: "$profile", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 1, vendor_id: 1, amount: 1, status: 1,
        reference_id: 1, created_at: 1, updated_at: 1, remarks: 1,
        vendorName:      "$vendor.shop_name",
        ownerName:       "$vendor.owner_name",
        bank_name:       "$profile.bank_name",
        account_number:  "$profile.account_number",
        ifsc_code:       "$profile.ifsc_code",
        account_holder:  "$profile.account_holder",
      }
    },
    { $sort: { created_at: -1 } },
    { $limit: limit },
  ]);
};

/* ── 5. Approve a withdrawal request ── */
const approveRequest = async (requestId, adminId) => {
  await WithdrawalRequest.findOneAndUpdate(
    { _id: toId(requestId), status: "Pending" },
    { $set: { status: "Processing", approved_by: adminId, approved_at: new Date() } }
  );
};

/* ── 6. Complete a withdrawal request ── */
const completeRequest = async (requestId) => {
  await WithdrawalRequest.findByIdAndUpdate(toId(requestId), {
    $set: { status: "Completed" },
  });
};

/* ── 7. Reject a withdrawal request ── */
const rejectRequest = async (requestId, remarks, adminId) => {
  await WithdrawalRequest.findByIdAndUpdate(toId(requestId), {
    $set: { status: "Rejected", remarks, approved_by: adminId },
  });
};

/* ── 8. Get single request by id ── */
const getById = async (requestId) => {
  const rows = await WithdrawalRequest.aggregate([
    { $match: { _id: toId(requestId) } },
    {
      $lookup: {
        from:         "vendors",
        localField:   "vendor_id",
        foreignField: "_id",
        as:           "vendor",
      }
    },
    { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from:         "vendorprofiles",
        localField:   "vendor.vendor_id",
        foreignField: "vendor_id",
        as:           "profile",
      }
    },
    { $unwind: { path: "$profile", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 1, vendor_id: 1, amount: 1, status: 1, reference_id: 1,
        created_at: 1, updated_at: 1, remarks: 1,
        vendorName:     "$vendor.shop_name",
        bank_name:      "$profile.bank_name",
        account_number: "$profile.account_number",
        ifsc_code:      "$profile.ifsc_code",
        account_holder: "$profile.account_holder",
      }
    },
  ]);
  return rows[0] || null;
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
