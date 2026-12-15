import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useCart } from "../components/useCart";
import Navbar from "../components/navbar";
import ReviewModal from "../components/ReviewModal";
import { useState, useEffect } from "react";
import { API_ORIGIN } from "../utils/api";
import "./Payment.css";

const API = API_ORIGIN;

/* ═══════════════════════════════════════════════════════════════
   EMBEDDED CSS — light blue + white theme
   Injected once into <head> via a style tag
═══════════════════════════════════════════════════════════════ */


/* ── inject styles once ── */
if (typeof document !== "undefined" && !document.getElementById("__pay-css__")) {
  const tag = document.createElement("style");
  tag.id = "__pay-css__";
  // tag.textContent = PAYMENT_CSS;
  document.head.appendChild(tag);
}

/* ══════════════════════════════════════════════════════════
   ICON COMPONENTS
══════════════════════════════════════════════════════════ */
const IcoLock = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
       stroke="currentColor" strokeWidth="2.5">
    <rect x="3" y="11" width="18" height="11" rx="2"/>
    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
  </svg>
);
const IcoCard = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
       stroke="#0284c7" strokeWidth="2">
    <rect x="1" y="4" width="22" height="16" rx="2"/>
    <line x1="1" y1="10" x2="23" y2="10"/>
  </svg>
);
const IcoCash = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
       stroke="#d97706" strokeWidth="2">
    <rect x="2" y="6" width="20" height="12" rx="2"/>
    <circle cx="12" cy="12" r="3"/>
    <path d="M6 12h.01M18 12h.01"/>
  </svg>
);
const IcoUpi = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
       stroke="#0ea5e9" strokeWidth="2">
    <path d="M12 2L2 7l10 5 10-5-10-5z"/>
    <path d="M2 17l10 5 10-5"/>
    <path d="M2 12l10 5 10-5"/>
  </svg>
);
const IcoTag = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" strokeWidth="2">
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
    <line x1="7" y1="7" x2="7.01" y2="7"/>
  </svg>
);

/* ══════════════════════════════════════════════════════════
   MAIN PAGE COMPONENT
══════════════════════════════════════════════════════════ */
const PaymentPage = () => {
  const { state }    = useLocation();
  const { orderId: paramOrderId } = useParams();
  const navigate     = useNavigate();
  const { clearCart } = useCart();

  const token = localStorage.getItem("token");

  const [paymentMode, setPaymentMode] = useState(null);
  const [loading,     setLoading]     = useState(false);
  const [orderId,     setOrderId]     = useState(paramOrderId || null);
  const [fetchedState, setFetchedState] = useState(null);
  const [loadingOrder, setLoadingOrder] = useState(!state && Boolean(paramOrderId));
  const [showReview,  setShowReview]  = useState(false);
  const [payFailed,   setPayFailed]   = useState(false);
  const [coupon,      setCoupon]      = useState("");
  const [couponOk,    setCouponOk]    = useState(false);
  const [success,     setSuccess]     = useState(false);

  useEffect(() => {
    if (state || !paramOrderId) return;
    let alive = true;
    (async () => {
      try {
        setLoadingOrder(true);
        const res = await fetch(`${API}/api/orders/${paramOrderId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("Failed to load order");
        const order = await res.json();
        if (!alive) return;
        setOrderId(order.id || order._id);
        setFetchedState({
          bill: {
            itemTotal: Number(order.item_total || order.total_amount || 0),
            deliveryCharge: Number(order.delivery_charge || 0),
            handlingCharge: Number(order.handling_charge || 0),
            gst: Number(order.gst_amount || 0),
            grandTotal: Number(order.total_amount || 0),
          },
          mergedCart: (order.items || []).map((it) => ({
            id: it.menu_id || it._id,
            menu_id: it.menu_id,
            vendor_id: order.vendor_id,
            vendor_name: order.vendor_name,
            name: it.name,
            price: Number(it.price || 0),
            quantity: Number(it.quantity || 1),
            image: it.image,
          })),
          address: order.address,
          meal_time: order.meal_time,
        });
      } catch (err) {
        console.error(err);
      } finally {
        if (alive) setLoadingOrder(false);
      }
    })();
    return () => { alive = false; };
  }, [state, paramOrderId, token]);

  const activeState = state || fetchedState;

  if (loadingOrder) {
    return <p style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>Loading payment details…</p>;
  }

  if (!activeState) {
    return <p style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>Invalid access.</p>;
  }

  const { bill, mergedCart, address, meal_time } = activeState;
  const vendorId = mergedCart?.[0]?.vendor_id ?? null;
  const menuId   = mergedCart?.[0]?.menu_id ?? mergedCart?.[0]?.id ?? null;

  const storedLoc = localStorage.getItem("USER_LOCATION");
  const userLoc   = storedLoc ? JSON.parse(storedLoc) : null;

  /* ── helpers ── */
  const loadRazorpay = () =>
    new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload  = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });

  const createOrder = async () => {
    if (!userLoc?.lat || !userLoc?.lng) { alert("Location missing. Please refresh."); return null; }
    if (orderId) return orderId;
    if (!paymentMode) { alert("Please select a payment method."); return null; }

    setLoading(true);
    try {
      const res  = await fetch(`${API}/api/orders/place`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          cart: mergedCart.map((i) => ({
            id: i.id, vendor_id: i.vendor_id,
            quantity: i.quantity, price: i.price,
          })),
          total_amount: bill.grandTotal,
          meal_time, address,
          latitude: userLoc.lat,
          longitude: userLoc.lng,
          payment_method: paymentMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setOrderId(data.order_id);
      return data.order_id;
    } catch (err) {
      alert("Order creation failed: " + err.message);
      return null;
    } finally {
      setLoading(false);
    }
  };

  const onPaymentSuccess = (id) => {
    setSuccess(true);
    setOrderId(id);
    clearCart();
    setTimeout(() => setShowReview(true), 900);
  };

  const handleOnline = async () => {
    if (loading) return;
    const id = await createOrder();
    if (!id) return;

    const loaded = await loadRazorpay();
    if (!loaded) { alert("Razorpay SDK failed to load."); return; }

    const res  = await fetch(`${API}/api/payment/create-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: id, amount: bill.grandTotal }),
    });
    const data = await res.json();

    new window.Razorpay({
      key: data.key, amount: data.amount, currency: "INR",
      name: "Messato", order_id: data.razorpayOrderId,
      handler: async (response) => {
        try {
          const vr = await fetch(`${API}/api/payment/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...response, order_id: id }),
          });
          const vd = await vr.json();
          if (!vr.ok) throw new Error(vd.message);
          onPaymentSuccess(id);
        } catch { setPayFailed(true); }
      },
      modal: { ondismiss: () => setPayFailed(true) },
    }).open();
  };

  const handleCOD = async () => {
    const id = await createOrder();
    if (!id) return;
    onPaymentSuccess(id);
  };

  const handlePay = () => {
    setPayFailed(false);
    if      (paymentMode === "ONLINE") handleOnline();
    else if (paymentMode === "COD")    handleCOD();
    else alert("Please select a payment method.");
  };

  /* computed grand total */
  const grandTotal = (bill?.grandTotal || 0) - (couponOk ? 10 : 0);

  /* button content */
  const BtnContent = () => {
    if (success)  return <>✓ Order Placed!</>;
    if (loading)  return <><span className="pay-spinner" /> Processing…</>;
    if (paymentMode) return <><IcoLock size={13} /> Pay ₹{grandTotal}</>;
    return <>Select a payment method</>;
  };

  /* payment options */
  const METHODS = [
    {
      id: "ONLINE", icon: <IcoCard />,
      title: "Credit / Debit Card",
      sub: "Visa, Mastercard, RuPay & more",
    },
    {
      id: "UPI", icon: <IcoUpi />,
      title: "UPI Payment",
      sub: "GPay, PhonePe, Paytm & more",
      unavailable: true,
    },
    {
      id: "COD", icon: <IcoCash />,
      title: "Cash on Delivery",
      sub: "Pay when your order arrives",
    },
  ];

  /* ── render ── */
  return (
    <div className="pay-root">
      <Navbar />

      <div className="pay-page">

        {/* header */}
        <div className="pay-header">
          <button className="pay-back" onClick={() => navigate(-1)}>←</button>
          <h1 className="pay-title">Complete Payment</h1>
          <div className="pay-secure-badge"><IcoLock /> 100% Secure</div>
        </div>

        <div className="pay-grid">

          {/* ═══════ LEFT ═══════ */}
          <div className="pay-left">

            {/* Order summary */}
            <div className="pay-card">
              <p className="pay-section-label">Order Summary</p>

              {mergedCart.map((item) => (
                <div key={item.id} className="pay-food-row">
                  {item.image
                    ? <img src={item.image} alt={item.name} className="pay-food-img" />
                    : <div className="pay-food-emoji">🍛</div>
                  }
                  <div style={{ flex: 1 }}>
                    <div className="pay-food-name">{item.name}</div>
                    <div className="pay-food-meta">
                      {item.vendor_name} · Qty {item.quantity}
                    </div>
                  </div>
                  <div className="pay-food-price">₹{item.price * item.quantity}</div>
                </div>
              ))}
            </div>

            {/* Coupon */}
            <div className="pay-card">
              <p className="pay-section-label">Promo / Coupon</p>
              <div className="pay-coupon-row">
                <input
                  className="pay-coupon-input"
                  placeholder="Enter coupon code…"
                  value={coupon}
                  onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setCouponOk(false); }}
                />
                <button
                  className="pay-apply-btn"
                  onClick={() => { if (coupon.trim()) setCouponOk(true); }}
                >
                  Apply
                </button>
              </div>
              {couponOk && (
                <div className="pay-coupon-ok">
                  <IcoTag /> Coupon <strong>{coupon}</strong> applied — you saved ₹10!
                </div>
              )}
            </div>

            {/* Payment methods */}
            <div className="pay-card">
              <p className="pay-section-label">Payment Method</p>
              <div className="pay-methods">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    className={[
                      "pay-method",
                      paymentMode === m.id ? "pay-method--active" : "",
                    ].join(" ")}
                    onClick={() => !m.unavailable && setPaymentMode(m.id)}
                    disabled={!!m.unavailable}
                  >
                    <div className="pay-method-icon">{m.icon}</div>
                    <div style={{ flex: 1 }}>
                      <div className="pay-method-title">{m.title}</div>
                      <div className="pay-method-sub">{m.sub}</div>
                    </div>
                    <div className="pay-method-right">
                      {m.unavailable
                        ? <span className="pay-unavail-tag">Unavailable</span>
                        : paymentMode === m.id
                        ? <div className="pay-active-dot" />
                        : null
                      }
                    </div>
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* ═══════ RIGHT — BILL ═══════ */}
          <div className="pay-right">

            <div className="pay-card" style={{ animationDelay: ".22s" }}>
              <p className="pay-section-label">Bill Details</p>

              {/* items total */}
              <div className="pay-bill-row">
                <span>
                  Items total
                  {bill?.saved > 0 && (
                    <span className="pay-saved-pill">Saved ₹{bill.saved}</span>
                  )}
                </span>
                <span>
                  {bill?.originalTotal && (
                    <span className="pay-strike">₹{bill.originalTotal}</span>
                  )}
                  <span className="pay-curr">₹{bill?.itemTotal || 0}</span>
                </span>
              </div>

              {/* delivery */}
              <div className="pay-bill-row">
                <span>🚚 Delivery charge</span>
                <span className={bill?.deliveryCharge === 0 ? "pay-green" : ""}>
                  {bill?.deliveryCharge === 0 ? "FREE" : `₹${bill?.deliveryCharge ?? 0}`}
                </span>
              </div>

              {/* handling */}
              <div className="pay-bill-row">
                <span>🛍 Handling charge</span>
                <span>₹{bill?.handlingCharge ?? 0}</span>
              </div>

              {/* GST */}
              <div className="pay-bill-row">
                <span>GST (5%)</span>
                <span>₹{bill?.gst?.toFixed(2) || "0.00"}</span>
              </div>

              {/* MRP discount */}
              {bill?.saved > 0 && (
                <div className="pay-bill-row">
                  <span>MRP Discount</span>
                  <span className="pay-disc">−₹{bill.saved}</span>
                </div>
              )}

              {/* coupon discount */}
              {couponOk && (
                <div className="pay-bill-row">
                  <span>Coupon ({coupon})</span>
                  <span className="pay-disc">−₹10</span>
                </div>
              )}

              <div className="pay-divider" />

              {/* grand total */}
              <div className="pay-total-row">
                <span className="pay-total-label">Total Amount</span>
                <span className="pay-total-amount">₹{grandTotal}</span>
              </div>
            </div>

            {/* savings callout */}
            {bill?.saved > 0 && (
              <div className="pay-savings-box">
                🎉 <span>You're saving <strong>₹{bill.saved}</strong> on this order!</span>
              </div>
            )}

            {/* CTA */}
            <button
              className={["pay-cta", success ? "pay-cta--success" : ""].join(" ")}
              onClick={handlePay}
              disabled={loading || !paymentMode || success}
            >
              <BtnContent />
            </button>

            {payFailed && (
              <p className="pay-fail-msg">
                ⚠️ Payment failed or was cancelled. Please try again.
              </p>
            )}

            {/* secure footer */}
            <div className="pay-footer">
              <IcoLock /> 256-bit SSL encrypted · PCI DSS compliant
            </div>

            <div className="pay-trust-row">
              <span className="pay-trust-chip">🔒 Razorpay Secured</span>
              <span className="pay-trust-chip">✅ RBI Guidelines</span>
              <span className="pay-trust-chip">🛡 Buyer Protection</span>
            </div>

          </div>
        </div>
      </div>

      {showReview && (
        <ReviewModal
          orderId={orderId}
          vendorId={vendorId}
          menuId={menuId}
          onClose={() => navigate("/my-orders", { replace: true })}
        />
      )}
    </div>
  );
};

export default PaymentPage;
