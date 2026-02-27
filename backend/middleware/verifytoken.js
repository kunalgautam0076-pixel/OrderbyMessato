

const jwt = require("jsonwebtoken");

const verifyToken = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader)
      return res.status(401).json({ message: "No token provided" });

    if (!authHeader.startsWith("Bearer "))
      return res.status(401).json({ message: "Invalid token format" });

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    /* ✅ UNIVERSAL OBJECT (new system) */
    req.auth = {
      id: decoded.id,
      role: decoded.role,
    };

    /* ✅ OLD SYSTEM SUPPORT (so req.user.id works everywhere) */
    req.user = {
      id: decoded.id,
      role: decoded.role,
    };

    /* ✅ vendor compatibility (your existing code uses this) */
    req.vendor = {
      id: decoded.id,
      role: decoded.role,
    };

    next();
  } catch (err) {
    console.error("JWT ERROR 👉", err.message);
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

module.exports = verifyToken;