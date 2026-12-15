import { useNavigate } from "react-router-dom";
import { useCart } from "../components/useCart";
import Navbar from "../components/navbar";
import "./CartPage.css";
import { useState, useEffect, useMemo } from "react";
import { API_ORIGIN } from "../utils/api";

const API = API_ORIGIN;

const CartPage = () => {
  const navigate = useNavigate();
  const { cart, updateQty, addToCart } = useCart();

  const [details, setDetails]             = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [bill, setBill]                   = useState(null);
  const [suggestions, setSuggestions]     = useState([]);
  const [loadingSugg, setLoadingSugg]     = useState(false);
  const [addedIds, setAddedIds]           = useState({});   // track "just added" flash

  const token    = localStorage.getItem("token");
  const location = JSON.parse(localStorage.getItem("USER_LOCATION") || "{}");
  const meal_time = (cart[0]?.meal_time || "breakfast").toLowerCase();

  /* ─── safe fetch ─── */
  const safeFetch = async (url, options) => {
    try {
      const res = await fetch(url, options);
      if (!res.ok) { console.error("API ERROR:", await res.text()); return null; }
      return await res.json();
    } catch (err) { console.error("FETCH ERROR:", err); return null; }
  };

  /* ─── fetch item details ─── */
  useEffect(() => {
    if (!cart.length) return;
    const run = async () => {
      setLoadingDetails(true);
      const data = await safeFetch(`${API}/api/menu/cart-details`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: cart.map((i) => i.id) }),
      });
      if (data) setDetails(data);
      setLoadingDetails(false);
    };
    run();
  }, [cart]);

  /* ─── bill preview ─── */
  useEffect(() => {
    if (!cart.length || !token) return;
    const run = async () => {
      const data = await safeFetch(`${API}/api/orders/bill-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ cart }),
      });
      if (data) setBill(data);
    };
    run();
  }, [cart, token]);

  /* ─── fetch suggestions based on first cart item ─── */
  useEffect(() => {
    if (!cart.length) return;
    const firstId = cart[0]?.id;
    if (!firstId) return;
    const run = async () => {
      setLoadingSugg(true);
      const data = await safeFetch(`${API}/api/menu/suggestions/${firstId}`);
      if (data) {
        // exclude items already in cart
        const cartIds = new Set(cart.map((c) => c.id));
        setSuggestions((data || []).filter((s) => !cartIds.has(s.id)));
      }
      setLoadingSugg(false);
    };
    run();
  }, [cart]);

  /* ─── merge cart + db ─── */
  const mergedCart = useMemo(() => {
    return cart.map((cartItem) => {
      const dbItem = details.find((d) => d.id === cartItem.id);
      return { ...cartItem, ...(dbItem || {}) };
    });
  }, [cart, details]);

  const grandTotal = bill?.grandTotal || 0;

  /* ─── add suggestion to cart ─── */
  const handleAddSuggestion = (item) => {
    addToCart({
      id: item.id || item._id,
      vendor_id: item.vendor_id,
      name: item.name,
      price: Number(item.price),
      image: item.image,
      meal_time: item.meal_type || item.time || meal_time,
    });
    setAddedIds((prev) => ({ ...prev, [item.id]: true }));
    setTimeout(() => setAddedIds((prev) => ({ ...prev, [item.id]: false })), 1800);
  };

  /* ─── empty cart ─── */
  if (!cart.length) {
    return (
      <>
        <Navbar />
        <div className="cart-empty-state">
          <div className="cart-empty-icon">🛒</div>
          <h2>Your cart is empty</h2>
          <p>Looks like you haven't added anything yet</p>
          <button className="cart-browse-btn" onClick={() => navigate("/user-dashboard")}>
            Browse Menu
          </button>
        </div>
      </>
    );
  }

  /* ─── render ─── */
  return (
    <>
      <div className="page-with-navbar">
        <Navbar />

        <div className="cart-page">

          {/* ══ PAGE TITLE ══ */}
          <div className="cart-page-header">
            <h1 className="cart-page-title">
              Your Cart
              <span className="cart-count-pill">{cart.reduce((s, i) => s + i.quantity, 0)} items</span>
            </h1>
            <p className="cart-page-sub">Review your order before proceeding</p>
          </div>

          <div className="cart-grid">

            {/* ══════════ LEFT ══════════ */}
            <div className="cart-left">

              {/* ── 1. CART ITEMS (first) ── */}
              <div className="cart-card items-card">
                <div className="card-label">Your Items</div>

                {loadingDetails ? (
                  <div className="cart-skeleton-list">
                    {[1, 2].map((n) => (
                      <div key={n} className="cart-skeleton-row">
                        <div className="skel skel-img" />
                        <div className="skel-lines">
                          <div className="skel skel-line long" />
                          <div className="skel skel-line short" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="cart-items-list">
                    {mergedCart.map((item, idx) => (
                      <div
                        key={item.id}
                        className="cart-item-row"
                        style={{ animationDelay: `${idx * 0.06}s` }}
                      >
                        <div className="cart-item-img-wrap">
                          <img
                            src={item.image || "/placeholder.png"}
                            alt={item.name}
                            className="cart-item-img"
                          />
                          {item.food_type && (
                            <span className={`food-dot ${item.food_type?.toLowerCase().includes("non") ? "nonveg" : "veg"}`} />
                          )}
                        </div>

                        <div className="cart-item-info">
                          <h4 className="cart-item-name">{item.name}</h4>
                          <p className="cart-item-vendor">{item.vendor_name}</p>
                          {item.rating > 0 && (
                            <span className="cart-item-rating">
                              ⭐ {Number(item.rating).toFixed(1)}
                            </span>
                          )}
                        </div>

                        <div className="cart-item-right">
                          <span className="cart-item-price">
                            ₹{item.price * item.quantity}
                          </span>
                          <div className="qty-control">
                            <button
                              className="qty-btn"
                              onClick={() => updateQty(item.id, "dec")}
                            >−</button>
                            <span className="qty-val">{item.quantity}</span>
                            <button
                              className="qty-btn"
                              onClick={() => updateQty(item.id, "inc")}
                            >+</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── 2. DELIVERY ADDRESS (second) ── */}
              <div className="cart-card address-card">
                <div className="card-label">Deliver to</div>
                <div className="address-body">
                  <span className="address-icon">📍</span>
                  <p className="address-text">
                    {location?.address || "No address selected"}
                  </p>
                  <button
                    className="address-change-btn"
                    onClick={() => window.dispatchEvent(new CustomEvent("openLocationModal"))}
                  >
                    Change
                  </button>
                </div>
              </div>

              {/* ── 3. SUGGESTIONS (third) ── */}
              {(loadingSugg || suggestions.length > 0) && (
                <div className="cart-card suggestions-card">
                  <div className="card-label">
                    You may also like
                    <span className="sugg-label-tag">Based on your cart</span>
                  </div>

                  {loadingSugg ? (
                    <div className="sugg-skeleton-row">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="sugg-skeleton-card">
                          <div className="skel skel-sugg-img" />
                          <div className="skel skel-line long" style={{ margin: "10px 0 6px" }} />
                          <div className="skel skel-line short" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="suggestions-scroll">
                      {suggestions.map((item) => {
                        const inCart = cart.find((c) => c.id === item.id);
                        const justAdded = addedIds[item.id];
                        return (
                          <div
                            key={item.id}
                            className="sugg-card"
                            onClick={() => navigate(`/card-details/${item.id}`)}
                          >
                            <div className="sugg-img-wrap">
                              <img
                                src={
                                  (() => {
                                    try {
                                      const parsed = JSON.parse(item.image);
                                      return Array.isArray(parsed) ? parsed[0] : item.image;
                                    } catch {
                                      return item.image;
                                    }
                                  })()
                                }
                                alt={item.name}
                                className="sugg-img"
                              />
                              {item.food_type && (
                                <span className={`food-dot sugg-dot ${item.food_type?.toLowerCase().includes("non") ? "nonveg" : "veg"}`} />
                              )}
                            </div>

                            <div className="sugg-body">
                              <h5 className="sugg-name">{item.name}</h5>
                              <p className="sugg-vendor">{item.shop_name || item.vendor_name}</p>

                              <div className="sugg-footer">
                                <span className="sugg-price">₹{item.price}</span>

                                {inCart ? (
                                  <div
                                    className="sugg-qty-ctrl"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button onClick={() => updateQty(item.id, "dec")}>−</button>
                                    <span>{inCart.quantity}</span>
                                    <button onClick={() => updateQty(item.id, "inc")}>+</button>
                                  </div>
                                ) : (
                                  <button
                                    className={`sugg-add-btn ${justAdded ? "sugg-add-btn--done" : ""}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddSuggestion(item);
                                    }}
                                  >
                                    {justAdded ? "✓ Added" : "+ Add"}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ══════════ RIGHT — BILL ══════════ */}
            <div className="cart-right">
              <div className="cart-card bill-card">
                <div className="card-label">Bill Details</div>

                {/* items total */}
                <div className="bill-row">
                  <div className="bill-row-left">
                    <span>Items total</span>
                    {bill?.saved > 0 && (
                      <span className="bill-saved-pill">Saved ₹{bill.saved}</span>
                    )}
                  </div>
                  <div className="bill-row-right">
                    {bill?.originalTotal && (
                      <span className="bill-old">₹{bill.originalTotal}</span>
                    )}
                    <span className="bill-curr">₹{bill?.itemTotal || 0}</span>
                  </div>
                </div>

                {/* delivery */}
                <div className="bill-row">
                  <span>🚚 Delivery charge</span>
                  <span className={bill?.deliveryCharge === 0 ? "bill-free" : ""}>
                    {bill?.deliveryCharge === 0 ? "FREE" : `₹${bill?.deliveryCharge ?? 0}`}
                  </span>
                </div>

                {/* handling */}
                <div className="bill-row">
                  <span>🛍 Handling charge</span>
                  <span>₹{bill?.handlingCharge ?? 0}</span>
                </div>

                {/* gst */}
                <div className="bill-row">
                  <span>GST (5%)</span>
                  <span>₹{bill?.gst?.toFixed(2) || "0.00"}</span>
                </div>

                <div className="bill-divider" />

                {/* grand total */}
                <div className="bill-total-row">
                  <span className="bill-total-label">Grand Total</span>
                  <span className="bill-total-val">₹{grandTotal}</span>
                </div>
              </div>

              {/* savings callout */}
              {bill?.saved > 0 && (
                <div className="cart-savings-box">
                  🎉 You're saving <strong>₹{bill.saved}</strong> on this order!
                </div>
              )}

              {/* proceed button */}
              <button
                className="cart-proceed-btn"
                disabled={!bill}
                onClick={() =>
                  navigate("/payment", {
                    state: {
                      bill,
                      mergedCart,
                      address: location?.address,
                      meal_time,
                    },
                  })
                }
              >
                Proceed to Pay · ₹{grandTotal}
              </button>

              {/* trust */}
              <div className="cart-trust-row">
                <span className="cart-trust-chip">🔒 Secure Checkout</span>
                <span className="cart-trust-chip">🛡 Buyer Protection</span>
              </div>
            </div>

          </div>
        </div>
      </div>
    </>
  );
};

export default CartPage;
