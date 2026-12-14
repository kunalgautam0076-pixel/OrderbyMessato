

const checkVendorApproved = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      "SELECT status FROM vendors WHERE vendor_id=?",
      [req.auth.id]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const status = rows[0].status;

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
