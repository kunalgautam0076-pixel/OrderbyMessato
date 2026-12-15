const jwt = require("jsonwebtoken");

const verifyToken = (req, res, next) => {
  try {

    /* get header safely */
    const authHeader = req.headers.authorization || req.headers.Authorization;

    if (!authHeader) {
      return res.status(401).json({ message: "No token provided" });
    }

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Invalid token format" });
    }

    const token = authHeader.split(" ")[1];

    if (!token || token === "null" || token === "undefined") {
      return res.status(401).json({ message: "Invalid token" });
    }

    /* verify JWT */
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "messato_secret");

    /* ✅ UNIVERSAL OBJECT (new system) */
    req.auth = {
      id: decoded.id,
      role: decoded.role,
    };

    /* ✅ OLD SYSTEM SUPPORT */
    req.user = {
      id: decoded.id,
      role: decoded.role,
    };

    /* ✅ vendor compatibility */
    req.vendor = {
      id: decoded.id,
      role: decoded.role,
    };

    next();

  } catch (err) {

    console.error("JWT ERROR 👉", err.message);

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Token expired" });
    }

    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

module.exports = verifyToken;