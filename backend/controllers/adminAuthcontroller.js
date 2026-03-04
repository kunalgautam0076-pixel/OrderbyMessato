// const jwt = require("jsonwebtoken");

// /* after password verification */

// const token = jwt.sign(
//   {
//     id: admin.id,
//     email: admin.email,
//     role: "admin",
//   },
//   process.env.JWT_SECRET || "messato_secret_key",
//   { expiresIn: process.env.JWT_EXPIRES || "1d" }
// );

// res.json({
//   success: true,
//   token,
// });