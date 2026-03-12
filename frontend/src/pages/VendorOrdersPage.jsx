import { useEffect, useState } from "react";
import socket from "../socket";
import API from "../utils/api";
import {
  FiFilter, FiChevronDown, FiCheckCircle,
  FiXCircle, FiTruck, FiX, FiPackage,
  FiUser, FiPhone, FiMapPin, FiCreditCard,
  FiDollarSign, FiHash, FiClock, FiSearch,
} from "react-icons/fi";
import "./VendorOrdersPage.css";

/* ─── constants ─────────────────── */
const STATUS_OPTIONS = [
  "all", "Pending", "Accepted", "Preparing",
  "Out for Delivery", "Delivered", "Cancelled",
];

const statusIcon = (s) => {
  const map = {
    all: <FiFilter size={13} />,
    Pending: "🟡",
    Accepted: <FiCheckCircle size={13} />,
    Preparing: <FiPackage size={13} />,
    "Out for Delivery": <FiTruck size={13} />,
    Delivered: <FiCheckCircle size={13} />,
    Cancelled: <FiXCircle size={13} />,
  };
  return map[s] ?? null;
};

/* ════════════════════════════════════════════════
   COMPONENT
════════════════════════════════════════════════ */
const VendorOrdersPage = () => {

  const [orders,        setOrders]        = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [statusFilter,  setStatusFilter]  = useState("all");
  const [search,        setSearch]        = useState("");
  const [currentPage,   setCurrentPage]   = useState(1);
  const [filterOpen,    setFilterOpen]    = useState(false);

  /* detail modal */
  const [orderDetails,  setOrderDetails]  = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError,   setDetailError]   = useState(null);

  /* delivery modal */
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [selectedOrder,     setSelectedOrder]     = useState(null);
  const [deliveryOtp,       setDeliveryOtp]       = useState("");
  const [cashReceived,      setCashReceived]       = useState(false);
  const [otpSending,        setOtpSending]        = useState(false);
  const [otpSent,           setOtpSent]           = useState(false);

  const [toast, setToast] = useState(null);
  const ITEMS_PER_PAGE = 10;

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const tk = () => localStorage.getItem("token");

  /* ── fetch orders ── */
  const fetchOrders = async () => {
    try {
      const res = await API.get("/vendor/orders", {
        headers: { Authorization: `Bearer ${tk()}` },
      });
      setOrders(res.data || []);
    } catch (err) {
      console.error("FETCH ORDERS:", err.response?.data || err);
      showToast("Failed to load orders", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    socket.on("orderStatusUpdated", ({ orderId, status }) => {
      setOrders(prev =>
        prev.map(o => o.id === Number(orderId) ? { ...o, order_status: status } : o)
      );
    });
    return () => socket.off("orderStatusUpdated");
  }, []);

  useEffect(() => {
    const close = () => setFilterOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  /* ── open order detail (FIXED) ──
     Backend returns `status` not `order_status`
     Items join might fail silently → normalise here
  ── */
  const openOrderDetails = async (id) => {
    setOrderDetails(null);
    setDetailError(null);
    setDetailLoading(true);

    try {
      const res = await API.get(`/vendor/orders/${id}`, {
        headers: { Authorization: `Bearer ${tk()}` },
      });

      const data = res.data;

      setOrderDetails({
        ...data,
        /* CRITICAL FIX: backend returns `status`, UI needs `order_status` */
        order_status: data.order_status ?? data.status ?? "Unknown",
        /* always an array even if backend sends null */
        items: Array.isArray(data.items) ? data.items : [],
      });

    } catch (err) {
      const msg = err.response?.data?.message || "Could not load order details";
      console.error("ORDER DETAIL ERROR:", err.response?.data || err);
      setDetailError(msg);
    } finally {
      setDetailLoading(false);
    }
  };

  /* ── update status ── */
  const updateOrderStatus = async (orderId, nextStatus) => {
    try {
      let rejectReason = null;
      if (nextStatus === "Cancelled") {
        if (!window.confirm("Cancel this order?")) return;
        rejectReason = prompt("Cancellation reason:");
        if (!rejectReason) return;
      }
      await API.put(
        `/vendor/orders/${orderId}`,
        { order_status: nextStatus, reason: rejectReason },
        { headers: { Authorization: `Bearer ${tk()}` } }
      );
      showToast(`Order marked as ${nextStatus}`);
      fetchOrders();
    } catch (err) {
      console.error("STATUS UPDATE:", err);
      showToast("Failed to update order status", "error");
    }
  };

  /* ── send OTP ── */
  const sendOtp = async () => {
    if (!selectedOrder) return;
    setOtpSending(true);
    try {
      await axios.post(
        `https://messatoweb-beryl.vercel.app/api/vendor/orders/${selectedOrder.id}/send-otp`,
        {},
        { headers: { Authorization: `Bearer ${tk()}` } }
      );
      setOtpSent(true);
      showToast("OTP sent to customer");
    } catch {
      showToast("Failed to send OTP", "error");
    } finally {
      setOtpSending(false);
    }
  };

  /* ── confirm delivery ── */
  const confirmDelivery = async () => {
    if (!selectedOrder) return;
    const isCOD = selectedOrder.payment_method?.toLowerCase() === "cod";
    if (isCOD && !cashReceived) { showToast("Please confirm cash received", "error"); return; }
    if (!deliveryOtp.trim())    { showToast("Please enter the delivery OTP", "error"); return; }
    await updateOrderStatus(selectedOrder.id, "Delivered");
    closeDeliveryModal();
  };

  const closeDeliveryModal = () => {
    setShowDeliveryModal(false);
    setSelectedOrder(null);
    setDeliveryOtp("");
    setCashReceived(false);
    setOtpSent(false);
  };

  /* ── filter + paginate ── */
  const filteredOrders = orders.filter(o => {
    const statusOk =
      statusFilter === "all" ||
      o.order_status?.toLowerCase() === statusFilter.toLowerCase();
      statusFilter === "all" ||
      o.order_status?.toLowerCase() === statusFilter.toLowerCase();
    const searchOk =
      o.user_name?.toLowerCase().includes(search.toLowerCase()) ||
      String(o.id).includes(search);
    return statusOk && searchOk;
  });

  const totalPages      = Math.ceil(filteredOrders.length / ITEMS_PER_PAGE);
  const totalPages      = Math.ceil(filteredOrders.length / ITEMS_PER_PAGE);
  const paginatedOrders = filteredOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const counts = {
    pending:    orders.filter(o => o.order_status === "Pending").length,
    preparing:  orders.filter(o => o.order_status === "Preparing").length,
    delivering: orders.filter(o => o.order_status === "Out for Delivery").length,
  };

  /* ══════════════ RENDER ══════════════ */
  return (
    <div className="vop-page">

      {/* TOAST */}
      {toast && (
        <div className={`vop-toast vop-toast--${toast.type}`}>
          {toast.type === "success" ? "✅" : "❌"} {toast.msg}
        </div>
      )}

      {/* HEADER */}
      <div className="vop-header">
        <div className="vop-header-text">
          <h2 className="vop-title">Orders</h2>
          <p className="vop-subtitle">Manage customer orders and delivery status</p>
        </div>
        <div className="vop-stat-pills">
          <div className="vop-stat-pill pill--pending">
            <span className="pill-num">{counts.pending}</span>
            <span className="pill-label">Pending</span>
          </div>
          <div className="vop-stat-pill pill--prep">
            <span className="pill-num">{counts.preparing}</span>
            <span className="pill-label">Preparing</span>
          </div>
          <div className="vop-stat-pill pill--out">
            <span className="pill-num">{counts.delivering}</span>
            <span className="pill-label">On the way</span>
          </div>
          <div className="vop-stat-pill pill--total">
            <span className="pill-num">{orders.length}</span>
            <span className="pill-label">Total</span>
          </div>
        </div>
      </div>

      {/* CONTROLS */}
      <div className="vop-controls">
        <div className="vop-search-wrap">
          <FiSearch className="vop-search-icon" size={15} />
          <input
            className="vop-search"
            placeholder="Search by order ID or customer…"
            value={search}
            onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
          />
        </div>

        <div className="vop-filter-wrap" onClick={e => e.stopPropagation()}>
          <button className="vop-filter-btn" onClick={() => setFilterOpen(!filterOpen)}>
            <FiFilter size={14} />
            <span>{statusFilter === "all" ? "All Status" : statusFilter}</span>
            <FiChevronDown size={13} style={{ transform: filterOpen ? "rotate(180deg)" : "none", transition: "0.2s" }} />
          </button>

          {filterOpen && (
            <div className="vop-filter-popover">
              {STATUS_OPTIONS.map(s => (
                <div
                  key={s}
                  className={`vop-filter-option ${statusFilter === s ? "active" : ""}`}
                  onClick={() => { setStatusFilter(s); setFilterOpen(false); setCurrentPage(1); }}
                >
                  <span className="opt-icon">{statusIcon(s)}</span>
                  <span>{s === "all" ? "All Orders" : s}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TABLE */}
      <div className="vop-table-card">
        {loading ? (
          <div className="vop-loading">
            <div className="vop-spinner" />
            <p>Loading orders…</p>
          </div>
        ) : (
          <table className="vop-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Meal</th>
                <th>Amount</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan="7" className="vop-empty">
                    <FiPackage size={36} />
                    <p>No orders found</p>
                    <span>Try adjusting your filters</span>
                  </td>
                </tr>
              ) : (
                paginatedOrders.map(o => (
                  <tr key={o.id} className="vop-row" onClick={() => openOrderDetails(o.id)}>
                    <td>
                      <span className="vop-order-id">#{o.id}</span>
                      {o.created_at && (
                        <span className="vop-order-date">
                          {new Date(o.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                        </span>
                      )}
                    </td>

                    <td>
                      <div className="vop-user">
                        <b>{o.user_name}</b>
                        {o.phone && <span>{o.phone}</span>}
                      </div>
                    </td>

                    <td><span className="vop-meal">{o.meal_type || "—"}</span></td>
                    <td><span className="vop-amount">₹{o.amount}</span></td>

                    <td>
                      <span className={`vop-pay-badge ${o.payment_method?.toLowerCase() === "cod" ? "cod" : "online"}`}>
                        {o.payment_method?.toLowerCase() === "cod" ? "💵 COD" : "💳 Online"}
                      </span>
                    </td>

                    <td>
                      <span className={`vop-status vop-status--${o.order_status?.replace(/\s+/g, "-").toLowerCase()}`}>
                        {o.order_status}
                      </span>
                    </td>

                    <td className="vop-action-cell" onClick={e => e.stopPropagation()}>
                      {o.order_status === "Pending" && (
                        <button className="vop-btn vop-btn--prepare" onClick={() => updateOrderStatus(o.id, "Preparing")}>
                          Start Preparing
                        </button>
                      )}
                      {o.order_status === "Preparing" && (
                        <button className="vop-btn vop-btn--out" onClick={() => updateOrderStatus(o.id, "Out for Delivery")}>
                          Out for Delivery
                        </button>
                      )}
                      {o.order_status === "Out for Delivery" && (
                        <button className="vop-btn vop-btn--deliver" onClick={() => { setSelectedOrder(o); setShowDeliveryModal(true); }}>
                          Mark Delivered
                        </button>
                      )}
                      {(o.order_status === "Delivered" || o.order_status === "Cancelled") && (
                        <span className="vop-no-action">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {/* PAGINATION */}
        {totalPages > 1 && (
          <div className="vop-pagination">
            <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>← Prev</button>
            <div className="vop-page-nums">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button key={p} className={`vop-page-num ${currentPage === p ? "active" : ""}`} onClick={() => setCurrentPage(p)}>{p}</button>
              ))}
            </div>
            <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}>Next →</button>
          </div>
        )}
      </div>

      {/* ══ ORDER DETAIL MODAL (outside table) ══ */}
      {(detailLoading || orderDetails || detailError) && (
        <div className="vop-overlay" onClick={() => { setOrderDetails(null); setDetailError(null); }}>
          <div className="vop-modal vop-detail-modal" onClick={e => e.stopPropagation()}>

            {detailLoading && (
              <div className="vop-modal-loading">
                <div className="vop-spinner vop-spinner--blue" />
                <p>Loading order details…</p>
              </div>
            )}

            {!detailLoading && detailError && (
              <div className="vop-modal-error">
                <FiXCircle size={30} />
                <p>{detailError}</p>
                <button onClick={() => setDetailError(null)}>Close</button>
              </div>
            )}

            {!detailLoading && orderDetails && !detailError && (
              <>
                <div className="vop-modal-head">
                  <div>
                    <h3>Order <span className="vop-modal-id">#{orderDetails.id}</span></h3>
                    <span className={`vop-status vop-status--${orderDetails.order_status?.replace(/\s+/g, "-").toLowerCase()}`}>
                      {orderDetails.order_status}
                    </span>
                  </div>
                  <button className="vop-close-btn" onClick={() => setOrderDetails(null)}><FiX /></button>
                </div>

                <div className="vop-modal-section">
                  {[
                    { icon: <FiUser size={13}/>,       label: "Customer",   val: orderDetails.user_name },
                    { icon: <FiPhone size={13}/>,      label: "Phone",      val: orderDetails.phone || "—" },
                    { icon: <FiMapPin size={13}/>,     label: "Address",    val: orderDetails.address },
                    { icon: <FiCreditCard size={13}/>, label: "Payment",    val: orderDetails.payment_method?.toLowerCase() === "cod" ? "💵 Cash on Delivery" : `💳 ${orderDetails.payment_method}` },
                    { icon: <FiCheckCircle size={13}/>,label: "Pay Status", val: orderDetails.payment_status, cls: `vop-pay-status--${orderDetails.payment_status?.toLowerCase()}` },
                  ].map((r, i) => (
                    <div key={i} className="vop-detail-row">
                      <span className="dr-icon">{r.icon}</span>
                      <span className="dr-label">{r.label}</span>
                      <b className={`dr-val ${r.cls || ""}`}>{r.val}</b>
                    </div>
                  ))}
                  {orderDetails.created_at && (
                    <div className="vop-detail-row">
                      <span className="dr-icon"><FiClock size={13}/></span>
                      <span className="dr-label">Placed At</span>
                      <b className="dr-val">
                        {new Date(orderDetails.created_at).toLocaleString("en-IN", {
                          day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true,
                        })}
                      </b>
                    </div>
                  )}
                </div>

                <div className="vop-items-header">Order Items</div>
                <div className="vop-items-list">
                  {orderDetails.items?.length === 0 ? (
                    <div className="vop-items-empty">No item data available</div>
                  ) : (
                    orderDetails.items?.map((item, i) => (
                      <div key={i} className="vop-item-row">
                        {item.image
                          ? <img src={item.image} alt={item.name} className="vop-item-img" />
                          : <div className="vop-item-img vop-item-placeholder"><FiPackage size={16} /></div>
                        }
                        <div className="vop-item-info">
                          <b>{item.name}</b>
                          <span>Qty: {item.quantity}</span>
                        </div>
                        <span className="vop-item-price">₹{item.price}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="vop-totals">
                  <div className="vop-total-row"><span>Item Total</span><span>₹{orderDetails.item_total ?? "—"}</span></div>
                  <div className="vop-total-row"><span>Delivery</span><span>₹{orderDetails.delivery_charge ?? "—"}</span></div>
                  <div className="vop-total-row"><span>Handling</span><span>₹{orderDetails.handling_charge ?? "—"}</span></div>
                  <div className="vop-total-row"><span>GST</span><span>₹{orderDetails.gst_amount ?? "—"}</span></div>
                  <div className="vop-total-row vop-total-grand">
                    <span>Grand Total</span>
                    <span>₹{orderDetails.total_amount}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ══ DELIVERY CONFIRM MODAL ══ */}
      {showDeliveryModal && selectedOrder && (
        <div className="vop-overlay" onClick={closeDeliveryModal}>
          <div className="vop-modal vop-delivery-modal" onClick={e => e.stopPropagation()}>

            <div className="vop-modal-head">
              <h3>Confirm Delivery</h3>
              <button className="vop-close-btn" onClick={closeDeliveryModal}><FiX /></button>
            </div>

            <div className="vop-modal-section">
              {[
                { icon: <FiHash size={13}/>,       label: "Order",     val: `#${selectedOrder.id}` },
                { icon: <FiUser size={13}/>,       label: "Customer",  val: selectedOrder.user_name },
                { icon: <FiPhone size={13}/>,      label: "Phone",     val: selectedOrder.phone || "—" },
                { icon: <FiMapPin size={13}/>,     label: "Address",   val: selectedOrder.address },
                { icon: <FiDollarSign size={13}/>, label: "Amount",    val: `₹${selectedOrder.amount}`, cls: "vop-amount" },
                { icon: <FiCreditCard size={13}/>, label: "Payment",   val: selectedOrder.payment_method?.toLowerCase() === "cod" ? "💵 Cash on Delivery" : `💳 ${selectedOrder.payment_method}`, cls: selectedOrder.payment_method?.toLowerCase() === "cod" ? "vop-cod-label" : "vop-online-label" },
              ].map((r, i) => (
                <div key={i} className="vop-detail-row">
                  <span className="dr-icon">{r.icon}</span>
                  <span className="dr-label">{r.label}</span>
                  <b className={`dr-val ${r.cls || ""}`}>{r.val}</b>
                </div>
              ))}
            </div>

            {/* Online: QR */}
            {selectedOrder.payment_method?.toLowerCase() !== "cod" && (
              <div className="vop-qr-box">
                <p>Verify online payment</p>
                <img src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=PAY ₹${selectedOrder.amount}`} alt="QR" />
              </div>
            )}

            {/* COD: cash checkbox */}
            {selectedOrder.payment_method?.toLowerCase() === "cod" && (
              <label className="vop-cash-check">
                <input type="checkbox" checked={cashReceived} onChange={e => setCashReceived(e.target.checked)} />
                <span>I have received <strong>₹{selectedOrder.amount}</strong> cash from the customer</span>
              </label>
            )}

            {/* OTP */}
            <div className="vop-otp-section">
              <div className="vop-otp-row">
                <div className="vop-otp-input-wrap">
                  <label>Delivery OTP</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={deliveryOtp}
                    onChange={e => setDeliveryOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="Enter OTP from customer"
                  />
                </div>
                <button className={`vop-send-otp-btn ${otpSent ? "sent" : ""}`} onClick={sendOtp} disabled={otpSending || otpSent}>
                  {otpSending ? "Sending…" : otpSent ? "✓ Sent" : "Send OTP"}
                </button>
              </div>
              {otpSent && <p className="vop-otp-hint">✓ OTP sent to customer's phone</p>}
            </div>

            {/* COD warning */}
            {selectedOrder.payment_method?.toLowerCase() === "cod" && !cashReceived && (
              <div className="vop-cod-warning">
                ⚠️ Confirm you collected ₹{selectedOrder.amount} cash before proceeding
              </div>
            )}

            <div className="vop-modal-actions">
              <button className="vop-modal-cancel" onClick={closeDeliveryModal}>Cancel</button>
              <button
                className="vop-modal-confirm"
                onClick={confirmDelivery}
                disabled={!deliveryOtp.trim() || (selectedOrder.payment_method?.toLowerCase() === "cod" && !cashReceived)}
              >
                ✓ Confirm Delivered
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};

export default VendorOrdersPage;
