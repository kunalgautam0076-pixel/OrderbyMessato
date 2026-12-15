import { useEffect, useState, useCallback } from "react";
import {
  GoogleMap,
  Marker,
  Polyline,
  useLoadScript,
} from "@react-google-maps/api";
import API from "../utils/api";
import socket from "../socket";

const mapContainerStyle = {
  width: "100%",
  height: "450px",
};

const deg2rad = (deg) => deg * (Math.PI / 180);

const getDistanceFromLatLonInKm = (lat1, lon1, lat2, lon2) => {
  const R = 6371;
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

export default function OrderTracking({ orderId, vendorLat, vendorLng }) {
  /* ================= STATE ================= */
  const [vendorLocation, setVendorLocation] = useState(
    vendorLat && vendorLng
      ? { lat: Number(vendorLat), lng: Number(vendorLng) }
      : null
  );

  const [userLocation, setUserLocation] = useState(null);
  const [orderStatus, setOrderStatus] = useState("");
  const [routePath, setRoutePath] = useState([]);
  const [eta, setEta] = useState(null);

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  const { isLoaded, loadError } = useLoadScript({
    googleMapsApiKey: mapsApiKey,
  });

  /* ================= FETCH ORDER ================= */
  const fetchOrder = useCallback(async () => {
    if (!orderId) return;

    try {
      const res = await API.get(`/orders/${orderId}`);
      setOrderStatus(res.data.status);
    } catch (err) {
      console.error("Order fetch error:", err);
    }
  }, [orderId]);

  /* ================= ARRIVAL CHECK ================= */
  const checkArrival = useCallback((vendor, user) => {
    const distance = getDistanceFromLatLonInKm(
      vendor.lat,
      vendor.lng,
      user.lat,
      user.lng
    );

    if (distance < 0.15) {
      setOrderStatus("Arriving");
    }
  }, []);

  /* ================= GET USER LOCATION ================= */
  useEffect(() => {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => console.log("Location error:", err)
    );
  }, []);

  /* ================= SOCKET TRACKING ================= */
  useEffect(() => {
    if (!orderId) return;

    const token = localStorage.getItem("token");

    if (!socket.connected) {
      socket.connect();
    }
    socket.emit("joinOrderRoom", { orderId, token });

    const handleTracking = (data) => {
      const lat = Number(data.lat || data.latitude);
      const lng = Number(data.lng || data.longitude);

      const newVendorLoc = { lat, lng };

      setVendorLocation(newVendorLoc);
      setEta("10-15 mins");

      if (userLocation) {
        setRoutePath([newVendorLoc, userLocation]);
        checkArrival(newVendorLoc, userLocation);
      }
    };

    socket.on(`track_${orderId}`, handleTracking);
    socket.on("locationUpdated", handleTracking);

    const init = async () => {
    await fetchOrder();
  };
   init();

    const interval = setInterval(fetchOrder, 5000);

    return () => {
      socket.off(`track_${orderId}`, handleTracking);
      socket.off("locationUpdated", handleTracking);
      clearInterval(interval);
    };
   
  }, [orderId, userLocation, fetchOrder, checkArrival]);

  if (!isLoaded && mapsApiKey && !loadError) return <div>Loading Map...</div>;

  /* ================= UI ================= */
  return (
    <div style={{ padding: "20px" }}>
      <h2>🍱 Live Order Tracking</h2>

      {!vendorLocation && (
        <p style={{ color: "#666" }}>
          📡 Waiting for vendor to start delivery…
        </p>
      )}

      {mapsApiKey && !loadError && isLoaded && vendorLocation && userLocation && (
        <>
          <GoogleMap
            zoom={15}
            center={vendorLocation}
            mapContainerStyle={mapContainerStyle}
          >
            <Marker position={vendorLocation} label="🍱 Vendor" />
            <Marker position={userLocation} label="🏠 You" />

            <Polyline
              path={routePath}
              options={{
                strokeColor: "#FF0000",
                strokeOpacity: 0.8,
                strokeWeight: 4,
              }}
            />
          </GoogleMap>

          {eta && (
            <p style={{ marginTop: "10px", fontWeight: "bold" }}>
              🚚 Estimated Arrival: {eta}
            </p>
          )}
        </>
      )}

      <OrderTimeline currentStatus={orderStatus} />
    </div>
  );
}

/* ================= TIMELINE ================= */
function OrderTimeline({ currentStatus }) {
  const steps = [
    "Pending",
    "Accepted",
    "Preparing",
    "Out for Delivery",
    "Arriving",
    "Delivered",
  ];

  return (
    <div style={{ marginTop: "25px" }}>
      {steps.map((step, index) => {
        const active = steps.indexOf(currentStatus) >= index;

        return (
          <div
            key={index}
            style={{
              padding: "12px",
              marginBottom: "10px",
              borderRadius: "8px",
              background: active ? "#16a34a" : "#e5e7eb",
              color: active ? "white" : "#444",
            }}
          >
            {active ? "✅ " : "⏳ "}
            {step}
          </div>
        );
      })}
    </div>
  );
}