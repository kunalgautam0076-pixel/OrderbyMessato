import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import Navbar from "../components/navbar";
import Footer from "../components/footer";
import { useCart } from "../components/useCart";
import "./OrderDetails.css";
import OrderTracking from "./orderTracking";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const OrderDetails = () => {
  const { orderId } = useParams();
  const [searchParams] = useSearchParams();
  const showTracking = searchParams.get("track") === "true";
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchOrderDetails = async () => {
      try {
        const token = localStorage.getItem("token");

        const res = await fetch(
          `${API_BASE}/api/orders/${orderId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!res.ok) throw new Error("Order not found");

        const data = await res.json();
        setOrder(data);
      } catch (err) {
        console.error(err);
        alert("Unable to load order details");
        navigate("/my-orders");
      } finally {
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, [orderId, navigate]);

  const handleReorder = () => {
    (order.items || []).forEach((item) => {
      addToCart({
        id: item.menu_id || item._id,
        vendor_id: order.vendor_id,
        quantity: Number(item.quantity || 1),
        price: Number(item.price || 0),
        name: item.name,
        image: item.image,
        meal_time: order.meal_time || "",
      });
    });
    navigate("/cart");
  };

  if (loading) return <p className="center">Loading order details...</p>;
  if (!order) return null;

  return (
    <div className="page-with-navbar">
      <Navbar />

      <div className="order-details-container">

        {(showTracking || ["Out for Delivery", "Arriving"].includes(order.status)) && (
          <div className="summary-card" style={{ marginBottom: 16 }}>
            <OrderTracking
              orderId={order.id}
              vendorLat={order.vendor_latitude}
              vendorLng={order.vendor_longitude}
            />
          </div>
        )}

        <div className="summary-card">
          <h3>Order summary</h3>

          {order.arrived_at && (
            <p className="arrival">Arrived at {order.arrived_at}</p>
          )}

          {order.bill_url && (
            <a
              href={order.bill_url}
              target="_blank"
              rel="noopener noreferrer"
              className="invoice"
            >
              Download Invoice ⬇
            </a>
          )}

          <p className="item-count">
            {order.items?.length} item in this order
          </p>

          {order.items?.map((item, i) => (
            <div className="summary-item" key={i}>
              <img src={item.image || "/food-placeholder.png"} />
              <div>
                <h4>{item.name}</h4>
                <p>{item.quantity} × ₹{item.price}</p>
              </div>
              <span>₹{item.price * item.quantity}</span>
            </div>
          ))}
        </div>

        <div className="bill-card1">
          <h3>Bill details</h3>

          <div className="bill-row">
            <span>Item total</span>
            <span>₹{order.total_amount}</span>
          </div>

          <div className="bill-row total">
            <strong>Bill total</strong>
            <strong>₹{order.total_amount}</strong>
          </div>
        </div>

        <div className="details-card1">
          <h3>Order details</h3>

          <p><strong>Order id</strong> #{order.id}</p>
          <p><strong>Order placed</strong> {order.placed_at}</p>
          <p><strong>Payment</strong> {order.payment_method}</p>
          <p><strong>Status</strong> {order.status}</p>
          <p><strong>Deliver to</strong> {order.address}</p>
        </div>

        {order.items?.length > 0 && (
          <button className="reorder-btn" onClick={handleReorder}>
            Reorder
          </button>
        )}

        <div className="help-card">
          <h3>Need help with your order?</h3>
          <div className="chat-row">
            <span>💬 Chat with us</span>
            <span>›</span>
          </div>
        </div>

        <button className="back-btn" onClick={() => navigate("/my-orders")}>
          Back to My Orders
        </button>

      </div>

      <Footer />
    </div>
  );
};

export default OrderDetails;