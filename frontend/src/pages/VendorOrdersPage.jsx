import { useEffect, useState } from "react";
import socket from "../socket";
import API from "../utils/api";
import {
  FiFilter, FiChevronDown, FiCheckCircle, FiXCircle,
  FiTruck, FiSearch, FiX, FiPackage, FiUser,
  FiMapPin, FiCreditCard, FiShoppingBag
} from "react-icons/fi";
import "./VendorOrdersPage.css";

const VendorOrdersPage = () => {
  const [orders, setOrders]               = useState([]);
  const [statusFilter, setStatusFilter]   = useState("all");
  const [search, setSearch]               = useState("");
  const [currentPage, setCurrentPage]     = useState(1);
  const [showModal, setShowModal]         = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showSuccess, setShowSuccess]     = useState(false);
  const [open, setOpen]                   = useState(false);
  const ITEMS_PER_PAGE = 10;

  /* ── close dropdown on outside click ── */
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  /* ── fetch orders ── */
  const fetchOrders = async () => {
    try {
      const token = localStorage.getItem("token");
      const res   = await API.get("/vendor/orders", {
        headers: { Authorization: `Bearer ${token}` },
      });
      console.log("ORDERS RESPONSE:", res.data); // debug
      setOrders(res.data || []);
    } catch (err) {
      console.error("FETCH ORDERS ERROR:", err.response?.data || err);
    }
  };

  useEffect(() => {
    fetchOrders();
    socket.on("orderStatusUpdated", (data) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === Number(data.orderId) ? { ...o, order_status: data.status } : o
        )
      );
    });
    return () => socket.off("orderStatusUpdated");
  }, []);

  /* ── update status ── */
  const updateOrderStatus = async (orderId, nextStatus) => {
    try {
      let rejectReason = null;
      if (nextStatus === "Cancelled") {
        if (!window.confirm("⚠️ Cancel this order?")) return;
        rejectReason = prompt("Enter cancellation reason:");
        if (!rejectReason) return;
      }
      await API.put(
        `/vendor/orders/${orderId}`,
        { order_status: nextStatus, reason: rejectReason },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      );
      fetchOrders();
    } catch (err) {
      console.error("UPDATE STATUS ERROR:", err);
      alert("❌ Failed to update order");
    }
  };

  /* ── filters ── */
  const filteredOrders = orders.filter((o) => {
    const statusOk =
      statusFilter === "all" ||
      o.order_status?.toLowerCase() === statusFilter.toLowerCase();
    const searchOk =
      o.user_name?.toLowerCase().includes(search.toLowerCase()) ||
      String(o.id).includes(search);
    return statusOk && searchOk;
  });

  const totalPages      = Math.ceil(filteredOrders.length / ITEMS_PER_PAGE);
  const paginatedOrders = filteredOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  /* ── status badge config ── */
  const getStatusCfg = (status) => ({
    Pending:           { cls: "status-pending",   dot: "#f59e0b" },
    Accepted:          { cls: "status-accepted",  dot: "#3b82f6" },
    Preparing:         { cls: "status-preparing", dot: "#8b5cf6" },
    "Out for Delivery":{ cls: "status-out",       dot: "#06b6d4" },
    Arriving:          { cls: "status-arriving",  dot: "#10b981" },
    Delivered:         { cls: "status-delivered", dot: "#22c55e" },
    Cancelled:         { cls: "status-cancelled", dot: "#ef4444" },
  }[status] || { cls: "status-pending", dot: "#6b7280" });

  /* ── modal helpers ── */
  const openModal  = (order) => { setSelectedOrder(order); setShowModal(true); };
  const closeModal = () => { setShowModal(false); setSelectedOrder(null); };

  const handleConfirmDelivered = async () => {
    await updateOrderStatus(selectedOrder.id, "Delivered");
    closeModal();
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 3000);
  };

  /* ── filter dropdown options ── */
  const filterOpts = [
    { value: "all",              label: "All Orders",       icon: <FiFilter size={13}/> },
    { value: "Pending",          label: "Pending",          icon: "🟡" },
    { value: "Accepted",         label: "Accepted",         icon: <FiCheckCircle size={13}/> },
    { value: "Preparing",        label: "Preparing",        icon: "👨‍🍳" },
    { value: "Out for Delivery", label: "Out for Delivery", icon: <FiTruck size={13}/> },
    { value: "Delivered",        label: "Delivered",        icon: "✅" },
    { value: "Cancelled",        label: "Cancelled",        icon: <FiXCircle size={13}/> },
  ];

  /* ── meal type colour tag ── */
  const mealColor = (m) => ({
    Breakfast: { bg: "#fef3c7", color: "#92400e" },
    Lunch:     { bg: "#dbeafe", color: "#1e40af" },
    Dinner:    { bg: "#ede9fe", color: "#5b21b6" },
  }[m] || { bg: "#f1f5f9", color: "#475569" });

  /* ════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════ */
  return (
    <div className="vo-page">

      {/* ── HEADER ── */}
      <div className="vo-header">
        <div>
          <h1 className="vo-title">Orders</h1>
          <p className="vo-subtitle">Manage customer orders, approvals and delivery status</p>
        </div>
        <div className="vo-header-badge">
          <span>{filteredOrders.length}</span> total
        </div>
      </div>

      {/* ── CONTROLS ── */}
      <div className="vo-controls">
        <div className="vo-search-wrap">
          <FiSearch className="vo-search-icon" size={16}/>
          <input
            className="vo-search"
            placeholder="Search by order ID or customer name..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
          />
          {search && (
            <button className="vo-search-clear" onClick={() => setSearch("")}>
              <FiX size={13}/>
            </button>
          )}
        </div>

        <div className="vo-filter-wrap" onClick={(e) => e.stopPropagation()}>
          <button className="vo-filter-btn" onClick={() => setOpen(!open)}>
            <FiFilter size={14}/>
            <span>Filter</span>
            {statusFilter !== "all" && (
              <span className="vo-active-filter">{statusFilter}</span>
            )}
            <FiChevronDown size={13} className={`vo-chevron ${open ? "rotated" : ""}`}/>
          </button>

          {open && (
            <div className="vo-dropdown">
              {filterOpts.map((opt) => (
                <button
                  key={opt.value}
                  className={`vo-dropdown-item ${statusFilter === opt.value ? "active" : ""}`}
                  onClick={() => { setStatusFilter(opt.value); setOpen(false); setCurrentPage(1); }}
                >
                  <span className="vo-dropdown-icon">{opt.icon}</span>
                  {opt.label}
                  {statusFilter === opt.value && <span className="vo-check">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── TOAST ── */}
      {showSuccess && (
        <div className="vo-toast">🎉 Order marked as delivered successfully!</div>
      )}

      {/* ── TABLE ── */}
      <div className="vo-table-card">
        <table className="vo-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {paginatedOrders.length === 0 ? (
              <tr>
                <td colSpan="6">
                  <div className="vo-empty">
                    <div className="vo-empty-icon">📦</div>
                    <p>No orders found</p>
                    <span>Try adjusting your search or filters</span>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedOrders.map((o) => {
                const cfg = getStatusCfg(o.order_status);
                return (
                  <tr key={o.id} className="vo-row">

                    {/* ORDER ID */}
                    <td>
                      <span className="vo-order-id">#{o.id}</span>
                    </td>

                    {/* CUSTOMER */}
                    <td>
                      <div className="vo-customer">
                        <div className="vo-avatar">
                          {o.user_name?.[0]?.toUpperCase() || "?"}
                        </div>
                        <div>
                          <div className="vo-cname">{o.user_name || "—"}</div>
                          <div className="vo-cphone">{o.phone || "—"}</div>
                        </div>
                      </div>
                    </td>

                    {/* ✅ ITEMS — shows names + meal type chips */}
                    <td>
                      {o.items && o.items.length > 0 ? (
                        <div className="vo-items-preview">
                          {o.items.slice(0, 2).map((item, i) => {
                            const mc = mealColor(item.meal_type);
                            return (
                              <div key={i} className="vo-item-chip-row">
                                <span className="vo-item-chip-name">{item.item_name}</span>
                                <span
                                  className="vo-item-chip-meal"
                                  style={{ background: mc.bg, color: mc.color }}
                                >
                                  {item.meal_type}
                                </span>
                              </div>
                            );
                          })}
                          {o.items.length > 2 && (
                            <span className="vo-item-more">+{o.items.length - 2} more</span>
                          )}
                        </div>
                      ) : (
                        <span className="vo-no-items-text">—</span>
                      )}
                    </td>

                    {/* TOTAL */}
                    <td>
                      <span className="vo-amount">₹{o.amount}</span>
                    </td>

                    {/* STATUS */}
                    <td>
                      <span className={`vo-status ${cfg.cls}`}>
                        <i className="vo-dot" style={{ background: cfg.dot }}/>
                        {o.order_status}
                      </span>
                    </td>

                    {/* ACTIONS */}
                    <td>
                      <div className="vo-actions">
                        <button className="vo-btn-view" onClick={() => openModal(o)}>
                          View
                        </button>
                        {o.order_status === "Pending" && (
                          <button className="vo-btn-prepare"
                            onClick={() => updateOrderStatus(o.id, "Preparing")}>
                            Prepare
                          </button>
                        )}
                        {o.order_status === "Preparing" && (
                          <button className="vo-btn-out"
                            onClick={() => updateOrderStatus(o.id, "Out for Delivery")}>
                            Ship
                          </button>
                        )}
                        {o.order_status === "Out for Delivery" && (
                          <button className="vo-btn-deliver" onClick={() => openModal(o)}>
                            Deliver
                          </button>
                        )}
                        {(o.order_status === "Delivered" || o.order_status === "Cancelled") && (
                          <span className="vo-no-action">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* ── PAGINATION ── */}
        {totalPages > 1 && (
          <div className="vo-pagination">
            <button className="vo-page-btn"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}>
              ← Prev
            </button>
            <div className="vo-page-numbers">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  className={`vo-page-num ${currentPage === p ? "active" : ""}`}
                  onClick={() => setCurrentPage(p)}>
                  {p}
                </button>
              ))}
            </div>
            <button className="vo-page-btn"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}>
              Next →
            </button>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════
          ORDER DETAILS MODAL
      ════════════════════════════════════════════ */}
      {showModal && selectedOrder && (
        <div className="vo-modal-overlay" onClick={closeModal}>
          <div className="vo-modal" onClick={(e) => e.stopPropagation()}>

            {/* Modal Header */}
            <div className="vo-modal-header">
              <div>
                <h2 className="vo-modal-title">Order Details</h2>
                <p className="vo-modal-sub">
                  Order #{selectedOrder.id} ·{" "}
                  {new Date(selectedOrder.created_at).toLocaleDateString("en-IN", {
                    day: "2-digit", month: "short", year: "numeric",
                  })}
                </p>
              </div>
              <div className="vo-modal-header-right">
                <span className={`vo-status ${getStatusCfg(selectedOrder.order_status).cls}`}>
                  <i className="vo-dot"
                    style={{ background: getStatusCfg(selectedOrder.order_status).dot }}/>
                  {selectedOrder.order_status}
                </span>
                <button className="vo-modal-close" onClick={closeModal}>
                  <FiX size={18}/>
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="vo-modal-body">

              {/* Row 1: Customer + Payment */}
              <div className="vo-modal-grid">

                {/* Customer */}
                <div className="vo-info-card">
                  <div className="vo-info-card-header">
                    <FiUser size={14}/> Customer Information
                  </div>
                  <div className="vo-info-row">
                    <span>Name</span>
                    <strong>{selectedOrder.user_name || "—"}</strong>
                  </div>
                  <div className="vo-info-row">
                    <span>Phone</span>
                    <strong>{selectedOrder.phone || "—"}</strong>
                  </div>
                  <div className="vo-info-row align-top">
                    <span><FiMapPin size={11}/> Address</span>
                    <strong className="vo-address">{selectedOrder.address || "—"}</strong>
                  </div>
                </div>

                {/* Payment */}
                <div className="vo-info-card">
                  <div className="vo-info-card-header">
                    <FiCreditCard size={14}/> Payment Information
                  </div>
                  <div className="vo-info-row">
                    <span>Method</span>
                    <strong className="vo-payment-badge">
                      {selectedOrder.payment_method || "Online"}
                    </strong>
                  </div>
                  <div className="vo-info-row">
                    <span>Status</span>
                    <strong className={`vo-pay-status ${
                      selectedOrder.payment_status === "Paid" ? "paid" : "pending"
                    }`}>
                      {selectedOrder.payment_status || "—"}
                    </strong>
                  </div>
                  <div className="vo-info-row">
                    <span>Order Total</span>
                    <strong className="vo-grand-total-small">₹{selectedOrder.amount}</strong>
                  </div>
                </div>
              </div>

              {/* Row 2: Ordered Items */}
              <div className="vo-items-card">
                <div className="vo-info-card-header">
                  <FiShoppingBag size={14}/> Ordered Items
                  <span className="vo-item-count">
                    {selectedOrder.items?.length || 0} item{selectedOrder.items?.length !== 1 ? "s" : ""}
                  </span>
                </div>

                {selectedOrder.items && selectedOrder.items.length > 0 ? (
                  <>
                    <div className="vo-items-list">
                      {selectedOrder.items.map((item, idx) => {
                        const mc = mealColor(item.meal_type);
                        return (
                          <div key={idx} className="vo-item-row">

                            {/* Image */}
                            <div className="vo-item-img-wrap">
                              {item.image ? (
                                <img
                                  src={item.image}
                                  alt={item.item_name}
                                  className="vo-item-img"
                                  onError={(e) => {
                                    e.target.style.display = "none";
                                    e.target.nextSibling.style.display = "flex";
                                  }}
                                />
                              ) : null}
                              <div
                                className="vo-item-img-fallback"
                                style={{ display: item.image ? "none" : "flex" }}
                              >
                                🍽️
                              </div>
                            </div>

                            {/* Name + meal tag */}
                            <div className="vo-item-details">
                              <div className="vo-item-name">{item.item_name}</div>
                              <div className="vo-item-meta">
                                <span
                                  className="vo-meal-tag"
                                  style={{ background: mc.bg, color: mc.color }}
                                >
                                  {item.meal_type}
                                </span>
                                {item.food_type && (
                                  <span className={`vo-food-type ${
                                    item.food_type?.toLowerCase() === "veg" ? "veg" : "nonveg"
                                  }`}>
                                    {item.food_type}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Qty × Price = Total */}
                            <div className="vo-item-pricing">
                              <div className="vo-item-unit">
                                {item.quantity} × ₹{item.price}
                              </div>
                              <div className="vo-item-total">
                                ₹{(item.price * item.quantity).toFixed(2)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Grand Total Block */}
                    <div className="vo-grand-total">
                      <div className="vo-gt-row sub">
                        <span>
                          Subtotal ({selectedOrder.items.length} item{selectedOrder.items.length !== 1 ? "s" : ""})
                        </span>
                        <span>
                          ₹{selectedOrder.items
                            .reduce((s, i) => s + i.price * i.quantity, 0)
                            .toFixed(2)}
                        </span>
                      </div>
                      <div className="vo-gt-divider"/>
                      <div className="vo-gt-row final">
                        <span>Grand Total</span>
                        <span>₹{Number(selectedOrder.amount).toFixed(2)}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="vo-no-items-block">
                    <FiPackage size={36}/>
                    <p>No item details available</p>
                    <small>Items may not have been saved at order time</small>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="vo-modal-footer">
              <button className="vo-modal-cancel" onClick={closeModal}>Close</button>

              {selectedOrder.order_status === "Pending" && (
                <button className="vo-modal-prepare"
                  onClick={() => { updateOrderStatus(selectedOrder.id, "Preparing"); closeModal(); }}>
                  Start Preparing
                </button>
              )}
              {selectedOrder.order_status === "Preparing" && (
                <button className="vo-modal-ship"
                  onClick={() => { updateOrderStatus(selectedOrder.id, "Out for Delivery"); closeModal(); }}>
                  Mark Out for Delivery
                </button>
              )}
              {selectedOrder.order_status === "Out for Delivery" && (
                <button className="vo-modal-confirm" onClick={handleConfirmDelivered}>
                  ✓ Confirm Delivered
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VendorOrdersPage;
