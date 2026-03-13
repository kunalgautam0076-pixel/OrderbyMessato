const db = require("./config/db"); // MySQL connection
let _io = null;
module.exports = (io) => {
  io.on("connection", (socket) => {
    console.log("🟢 Socket connected:", socket.id);

    /* =========================
       🔹 JOIN ORDER ROOM
    ========================= */
    socket.on("joinOrderRoom", (data) => {
      // Support both formats:
      // 1. joinOrderRoom(orderId)
      // 2. joinOrderRoom({ orderId })

      const orderId =
        typeof data === "object" ? data.orderId : data;

      if (!orderId) return;

      socket.join(`order_${orderId}`);
      console.log(`📦 Joined room: order_${orderId}`);
    });

    /* =========================
       🔹 VENDOR LOCATION (OLD EVENT)
    ========================= */
    socket.on("vendorLocation", (data) => {
      if (!data?.orderId) return;

      // Emit dynamic event name (old system)
      io.to(`order_${data.orderId}`).emit(
        `track_${data.orderId}`,
        data
      );
    });

    /* =========================
       🔹 UPDATE LOCATION (NEW EVENT + DB SAVE)
    ========================= */
    socket.on("updateLocation", async (data) => {
      try {
        const { orderId, latitude, longitude } = data;

        if (!orderId || !latitude || !longitude) return;

        // Save to MySQL
        await db.query(
          "INSERT INTO order_tracking (order_id, latitude, longitude) VALUES (?, ?, ?)",
          [orderId, latitude, longitude]
        );

        // Emit standard event
        io.to(`order_${orderId}`).emit("locationUpdated", {
          latitude,
          longitude,
        });

        // 🔥 OPTIONAL AUTO ARRIVING
const [[order]] = await db.query(
  "SELECT address_lat, address_lng FROM orders WHERE id=?",
  [orderId]
);

// Add real distance calc later

        // ALSO emit dynamic event (for compatibility)
        io.to(`order_${orderId}`).emit(
          `track_${orderId}`,
          {
            orderId,
            latitude,
            longitude,
          }
        );

      } catch (error) {
        console.error("❌ Location update error:", error);
      }
    });

    /* =========================
       🔹 DISCONNECT
    ========================= */
    socket.on("disconnect", () => {
      console.log("🔴 Socket disconnected:", socket.id);
    });
  });
};
module.exports.getIO = () => _io;