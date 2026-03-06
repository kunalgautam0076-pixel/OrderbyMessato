
const verifyToken = require("../middleware/verifytoken");
const verifyAdmin = require("../middleware/verifyAdmin");

router.post("/login", loginAdmin);

router.get(
  "/dashboard",
  verifyToken,
  verifyAdmin,
  adminDashboardController
);