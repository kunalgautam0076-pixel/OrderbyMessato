process.env.TZ = "Asia/Kolkata";

const dotenv = require("dotenv");
dotenv.config();

/* =========================
   🔹 CORE MODULES
========================= */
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
let MySQLStore;
if (!process.env.VERCEL) {
  MySQLStore = require("express-mysql-session")(session);
}

/* =========================
   🔹 CRON JOBS
========================= */
if (!process.env.VERCEL) {
  const runSettlement = require("./cron/settlementCron");
  require("./cron/subscriptionExpiryCron");

  cron.schedule("0 */1 * * *", () => {
    runSettlement();
  });
}

if (!process.env.VERCEL) {
  cron.schedule("0 */1 * * *", () => {
    runSettlement();
  });
}

/* =========================
   🔹 ERROR HANDLING
========================= */
process.on("uncaughtException", (err) => {
  console.error("❌ UNCAUGHT EXCEPTION:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("❌ UNHANDLED PROMISE REJECTION:", err);
});

/* =========================
   🔹 ENV CHECK
========================= */
if (!process.env.MYSQL_SERVICE_URL) {
  console.error("MYSQL_SERVICE_URL is missing");
}

/* =========================
   🔹 INIT APP
========================= */
const app = express();
const server = http.createServer(app);

/* =========================
   🔹 FILE FOLDERS
   create only when filesystem is writable (serverless platforms like
   Vercel use a read‑only image) and allow overriding via BILLS_DIR
   and UPLOADS_DIR environment variables. Fallback to `/tmp` if
   needed.
========================= */
// determine base paths (fall back to tmp on read-only filesystems)
const defaultBillsDir = process.env.BILLS_DIR || "bills";
const defaultUploadsDir = process.env.UPLOADS_DIR || "uploads";
let billsDir = defaultBillsDir;
let uploadsDir = defaultUploadsDir;

// helper to test writability
function isDirectoryWritable(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// ensure directory exists and is writable, otherwise use /tmp
[billsDir, uploadsDir].forEach((dir, idx) => {
  if (!isDirectoryWritable(dir)) {
    const tmpDir = require("path").join(require("os").tmpdir(), dir);
    console.warn(`⚠️  directory '${dir}' not writable, switching to '${tmpDir}'`);
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    if (idx === 0) billsDir = tmpDir;
    else uploadsDir = tmpDir;
  } else {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
});

/* =========================
   🔹 ALLOWED ORIGINS
========================= */
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "https://messatoweb-beryl.vercel.app",
  "https://messatoweb-drqj.vercel.app",
  "https://messatoweb-cw8c.vercel.app",
];

/* =========================
   🔹 SOCKET.IO (declared early so req.io = io works)
   Skipped on Vercel – serverless functions don't support persistent sockets
========================= */
const IS_SERVERLESS = !!process.env.VERCEL;

let io = null;
if (!IS_SERVERLESS) {
  io = new Server(server, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  require("./socket")(io);

  io.on("connection", (socket) => {
    console.log("🟢 Socket connected:", socket.id);

    socket.on("join", (userId) => {
      socket.join(`user_${userId}`);
    });

    socket.on("disconnect", () => {
      console.log("🔴 Socket disconnected:", socket.id);
    });
  });
}

/* =========================
   🔹 CORS
========================= */
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);



/* =========================
   🔹 SECURITY
========================= */
app.use(helmet());
app.use(hpp());

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

app.use("/api/auth/login", loginLimiter);
app.use("/api/admin/auth/login", loginLimiter);
app.use("/api/vendor/login", loginLimiter);


app.use((req, res, next) => {
  if (io) req.io = io;
  next();
});

/* =========================
   🔹 GLOBAL MIDDLEWARES
========================= */
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

/* =========================
   🔹 SESSION STORE
   Use MySQLStore locally / in long-running servers.
   On Vercel (serverless) skip the persistent store to avoid
   cold-start hangs caused by the TCP connection attempt.
========================= */
let sessionOptions = {
  name: "messato.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000,
  },
};

if (!IS_SERVERLESS) {
  const dbUrl = new URL(process.env.MYSQL_SERVICE_URL);
  const sessionStore = new MySQLStore({
    host: dbUrl.hostname,
    port: dbUrl.port,
    user: dbUrl.username,
    password: dbUrl.password,
    database: dbUrl.pathname.replace("/", ""),
    ssl: { rejectUnauthorized: false },
    createDatabaseTable: true,
    clearExpired: true,
  });
  sessionOptions.store = sessionStore;
}

app.use(session(sessionOptions));

/* =========================
   🔹 ROUTES
========================= */

// Public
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
app.use("/api/vendor/earnings", require("./routes/vendorEarningRoutes"));
// Admin
app.use("/api/admin/auth", require("./routes/adminAuth.routes"));
app.use("/api/admin/dashboard", require("./routes/adminDashboard"));
app.use("/api/admin/users", require("./routes/adminUsers"));
app.use("/api/admin/vendors", require("./routes/adminVendors"));
app.use("/api/admin/orders", require("./routes/adminOrders"));
app.use("/api/admin/charts", require("./routes/adminCharts"));
app.use("/api/admin/notifications", require("./routes/adminNotifications"));
app.use("/api/admin/audit", require("./routes/adminAudit"));
app.use("/api/admin/bills", require("./routes/billRoutes"));
app.use("/api/admin/earnings", require("./routes/adminEarningRoutes"));

// Static
// serve from whichever directory we ended up using (could be /tmp)
app.use("/uploads", express.static(uploadsDir));
app.use("/bills", express.static(billsDir));

/* =========================
   🔹 ROOT
========================= */
app.get("/", (req, res) => {
  res.send("🚀 Messato Backend API is running");
});

/* =========================
   🔹 DB HEALTH
========================= */
app.get("/api/health/db", async (req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ status: "OK", db: "CONNECTED" });
  } catch (err) {
    res.status(500).json({ status: "FAIL", db: "DOWN" });
  }
});

// Vercel serverless: export the Express app directly (it's a function).
// Locally: start the http server normally.
if (IS_SERVERLESS) {
  module.exports = app;
} else {
  if (io) server.io = io;
  module.exports = server;

  const PORT = process.env.PORT || 5000;
  server.listen(PORT, async () => {
    console.log(`🚀 Server + Socket.IO running on port ${PORT}`);
    try {
      const [rows] = await db.query("SELECT NOW()");
      console.log("🕒 DB TIME:", rows[0]);
    } catch (err) {
      console.error("DB TIME ERROR:", err);
    }
  });
}