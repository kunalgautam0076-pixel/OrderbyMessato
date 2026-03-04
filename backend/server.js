process.env.TZ = "Asia/Kolkata";

require("dotenv").config();

const express = require("express");
const http = require("http");
const cors = require("cors");
const session = require("express-session");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const hpp = require("hpp");
const cron = require("node-cron");
const fs = require("fs");
const { URL } = require("url");
const { Server } = require("socket.io");
const db = require("./config/db");
const MySQLStore = require("express-mysql-session")(session);

/* ================= INIT ================= */
const app = express();
const server = http.createServer(app);

app.set("trust proxy", 1); // ✅ REQUIRED FOR RAILWAY

/* ================= FOLDERS ================= */
if (!fs.existsSync("bills")) fs.mkdirSync("bills");
if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");

/* ================= ALLOWED ORIGINS ================= */
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "https://messatoweb-five.vercel.app",
  "https://messatoweb.vercel.app"
];

/* ================= CORS ================= */
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

/* ================= SECURITY ================= */
app.use(helmet());
app.use(hpp());

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
}));

/* ================= BODY ================= */
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

/* ================= SESSION ================= */
const dbUrl = new URL(process.env.MYSQL_SERVICE_URL);

const sessionStore = new MySQLStore({
  host: dbUrl.hostname,
  port: dbUrl.port,
  user: dbUrl.username,
  password: dbUrl.password,
  database: dbUrl.pathname.replace("/", ""),
  ssl: { rejectUnauthorized: false },
});

app.use(
  session({
    name: "messato.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      secure: true, // ✅ railway production
      sameSite: "none",
      maxAge: 86400000,
    },
  })
);

/* ================= ROUTES ================= */
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/vendor", require("./routes/vendorRoutes"));
app.use("/api/orders", require("./routes/orderRoutes"));
app.use("/api/profile", require("./routes/profileRoutes"));
app.use("/api/user", require("./routes/userRoutes"));
app.use("/api/payment", require("./routes/paymentRoutes"));
app.use("/api/location", require("./routes/locationRoutes"));
app.use("/api/subscriptions", require("./routes/subscriptionRoutes"));
app.use("/api/menu", require("./routes/menuRoutes"));
app.use("/api", require("./routes/uploadRoutes"));
app.use("/api", require("./routes/otpRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/map", require("./routes/mapRoutes"));

/* ================= ROOT ================= */
app.get("/", (req, res) => {
  res.send("🚀 Messato Backend API is running");
});

/* ================= DB HEALTH ================= */
app.get("/api/health/db", async (req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ status: "OK", db: "CONNECTED" });
  } catch {
    res.status(500).json({ status: "FAIL", db: "DOWN" });
  }
});

/* ================= SOCKET ================= */
const io = new Server(server, {
  transports: ["websocket", "polling"],
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
  allowEIO3: true
});

app.use((req, res, next) => {
  req.io = io;
  next();
});

require("./socket")(io);

/* ================= START ================= */
const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log("🚀 Server running on", PORT);
});