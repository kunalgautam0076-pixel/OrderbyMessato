

const Vendor = require("../models/vendorMongoModel");

const checkVendorApproved = async (req, res, next) => {
  try {
    const vendor = await Vendor.findById(req.auth.id).select("status").lean();

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const status = vendor.status;

    if (status !== "approved") {
      return res.status(403).json({
        message: "Account not approved",
        status
      });
    }

    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = checkVendorApproved;
