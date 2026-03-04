const db = require("./config/db"); // MySQL connection

module.exports = (io) => {
  io.on("connection", (socket) => {
    console.log("🟢 Socket connected:", socket.id);

    /* =========================
       🔹 JOIN ORDER ROOM
    ========================= */
    socket.on("joinOrderRoom", (data) => {
      const orderId = typeof data === "object" ? data?.orderId : data;

      if (!orderId) {
        console.log("⚠️ joinOrderRoom called without orderId");
        return;
      }

      const room = `order_${orderId}`;
      socket.join(room);

      console.log(`📦 Joined room: ${room}`);
    });

    /* =========================
       🔹 VENDOR LOCATION (OLD EVENT)
    ========================= */
    socket.on("vendorLocation", (data) => {
      if (!data?.orderId) return;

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
        const { orderId, latitude, longitude } = data || {};

        if (!orderId || !latitude || !longitude) {
          console.log("⚠️ Invalid location data:", data);
          return;
        }

        /* ===== Save location to DB ===== */
        await db.query(
          "INSERT INTO order_tracking (order_id, latitude, longitude) VALUES (?, ?, ?)",
          [orderId, latitude, longitude]
        );

        /* ===== Emit standard event ===== */
        io.to(`order_${orderId}`).emit("locationUpdated", {
          latitude,
          longitude,
        });

        /* ===== Fetch delivery location (future use) ===== */
        const [[order]] = await db.query(
          "SELECT address_lat, address_lng FROM orders WHERE id=?",
          [orderId]
        );

        /* ===== Dynamic event for compatibility ===== */
        io.to(`order_${orderId}`).emit(`track_${orderId}`, {
          orderId,
          latitude,
          longitude,
        });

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