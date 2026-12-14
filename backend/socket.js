const Order = require("./models/orderMongoModel");
const OrderTracking = require("./models/orderTrackingMongoModel");

module.exports = (io) => {
  io.on("connection", (socket) => {
    console.log("🟢 Socket connected:", socket.id);

    /* =========================
       🔹 JOIN ORDER ROOM
    ========================= */
    socket.on("joinOrderRoom", (data) => {
      const orderId = typeof data === "object" ? data.orderId : data;
      if (!orderId) return;

      socket.join(`order_${orderId}`);
      console.log(`📡 Joined room: order_${orderId}`);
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
        const { orderId, latitude, longitude } = data;
        if (!orderId || !latitude || !longitude) return;

        // Save to MongoDB
        await OrderTracking.create({
          order_id: orderId,
          latitude,
          longitude
        });

        // Emit standard event
        io.to(`order_${orderId}`).emit("locationUpdated", {
          latitude,
          longitude,
        });

        const order = await Order.findById(orderId).select("address");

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