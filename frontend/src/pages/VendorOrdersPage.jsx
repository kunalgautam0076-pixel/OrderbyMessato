import { useEffect, useState, useCallback, useRef } from "react";
import socket from "../socket";
import API from "../utils/api";
import "./VendorOrdersPage.css";

/* ─────────────────────────────────────────
   STATUS CONFIG
───────────────────────────────────────── */
const SC = {
  Pending:            { dot:"#f59e0b", text:"#92400e", bg:"#fffbeb", border:"#fde68a" },
  Accepted:           { dot:"#3b82f6", text:"#1e40af", bg:"#eff6ff", border:"#bfdbfe" },
  Preparing:          { dot:"#8b5cf6", text:"#5b21b6", bg:"#f5f3ff", border:"#ddd6fe" },
  "Out for Delivery": { dot:"#06b6d4", text:"#0e7490", bg:"#ecfeff", border:"#a5f3fc" },
  Arriving:           { dot:"#06b6d4", text:"#0e7490", bg:"#ecfeff", border:"#a5f3fc" },
  Delivered:          { dot:"#10b981", text:"#065f46", bg:"#f0fdf4", border:"#a7f3d0" },
  Cancelled:          { dot:"#ef4444", text:"#991b1b", bg:"#fef2f2", border:"#fecaca" },
};

const ACTIONS = {
  Pending:            [
    { label:"✓ Accept Order",     next:"Accepted",         cls:"btn-accept"                   },
    { label:"✕ Reject",           next:"Cancelled",        cls:"btn-reject", needsReason:true  },
  ],
  Accepted:           [{ label:"🍳 Start Preparing",  next:"Preparing",        cls:"btn-prep"    }],
  Preparing:          [{ label:"🚚 Out for Delivery",  next:"Out for Delivery", cls:"btn-out"     }],
  "Out for Delivery": [{ label:"✓ Mark Delivered",    next:"Delivered",        cls:"btn-deliver", needsOtp:true }],
  Arriving:           [{ label:"✓ Mark Delivered",    next:"Delivered",        cls:"btn-deliver", needsOtp:true }],
  Delivered: [],
  Cancelled: [],
};

const STATUS_OPTS = ["all","Pending","Accepted","Preparing","Out for Delivery","Delivered","Cancelled"];

/* Safe money formatter — handles strings, numbers, null */
const money = v => {
  const n = parseFloat(v);
  return isNaN(n) ? "₹—" : `₹${n.toFixed(2)}`;
};

const fmt = {
  time:  d => d ? new Date(d).toLocaleTimeString("en-IN",{ hour:"2-digit", minute:"2-digit", hour12:true }) : "",
  date:  d => d ? new Date(d).toLocaleDateString("en-IN",{ day:"2-digit", month:"short" }) : "",
  full:  d => d ? new Date(d).toLocaleString("en-IN",{ day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit", hour12:true }) : "—",
  money,
};

/* ─────────────────────────────────────────
   ROOT COMPONENT
───────────────────────────────────────── */
export default function VendorOrdersPage() {
  const [orders,       setOrders]       = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [filter,       setFilter]       = useState("all");
  const [search,       setSearch]       = useState("");
  const [page,         setPage]         = useState(1);
  const [ddOpen,       setDdOpen]       = useState(false);
  const [selected,     setSelected]     = useState(null);
  const [detailLoad,   setDetailLoad]   = useState(false);
  const [updating,     setUpdating]     = useState(false);
  const [toast,        setToast]        = useState(null);
  const [delivModal,   setDelivModal]   = useState(false);
  const [delivOrder,   setDelivOrder]   = useState(null);
  const [cancelModal,  setCancelModal]  = useState(false);
  const [cancelOrder,  setCancelOrder]  = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [otp,          setOtp]          = useState(["","","",""]);
  const [payMode,      setPayMode]      = useState("cash");
  const [cashTick,     setCashTick]     = useState(false);
  const otpRefs = [useRef(),useRef(),useRef(),useRef()];
  const PER = 10;

  const showToast = (msg, type="success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  /* ── fetch list ── */
  const fetchOrders = useCallback(async () => {
    try {
      const { data } = await API.get("/vendor/orders");
      console.log("📦 Orders fetched:", data?.length, "Sample:", data?.[0]);
      setOrders(data || []);
      return data || [];
    } catch(e) {
      console.error("FETCH ORDERS ERROR:", e);
      showToast("Failed to load orders", "error");
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  /* ── fetch single order detail (guaranteed to have items + bill) ── */
  const fetchOrderDetail = async (orderId) => {
    setDetailLoad(true);
    try {
      const { data } = await API.get(`/vendor/orders/${orderId}`);
      console.log("🔍 Order detail:", data);
      return data;
    } catch(e) {
      console.error("FETCH DETAIL ERROR:", e);
      return null;
    } finally {
      setDetailLoad(false);
    }
  };

  /* ── select order — fetch full detail ── */
  const selectOrder = async (order) => {
    if (selected?.id === order.id) { setSelected(null); return; }
    // Immediately show the card data (so panel opens instantly)
    setSelected(order);
    // Then enrich with full detail from /vendor/orders/:id
    const detail = await fetchOrderDetail(order.id);
    if (detail) {
      // Merge: detail has items + bill, order has order_status field name
      setSelected({
        ...order,
        ...detail,
        order_status: detail.status || order.order_status, // detail uses 'status', list uses 'order_status'
        amount: detail.total_amount || order.amount,
      });
    }
  };

  useEffect(() => {
    fetchOrders();
    socket.on("orderStatusUpdated", ({ orderId, status }) => {
      setOrders(prev => prev.map(o =>
        o.id === Number(orderId) ? { ...o, order_status: status } : o
      ));
      // Also update selected panel if it's the same order
      setSelected(prev =>
        prev?.id === Number(orderId) ? { ...prev, order_status: status, status } : prev
      );
    });
    return () => socket.off("orderStatusUpdated");
  }, [fetchOrders]);

  useEffect(() => {
    const h = () => setDdOpen(false);
    window.addEventListener("click", h);
    return () => window.removeEventListener("click", h);
  }, []);

  /* ── update status ── */
  const updateStatus = async (orderId, nextStatus, extra={}) => {
    setUpdating(true);
    try {
      const { data } = await API.put(`/vendor/orders/${orderId}`, {
        order_status: nextStatus,
        ...extra,
      });
      console.log("✅ Status updated:", data);
      showToast(nextStatus === "Cancelled" ? "Order cancelled" : `Status → ${nextStatus}`);

      // Refresh list
      const newOrders = await fetchOrders();

      // Refresh selected panel detail
      if (selected?.id === orderId) {
        const detail = await fetchOrderDetail(orderId);
        if (detail) {
          const updatedOrder = newOrders.find(o => o.id === orderId) || selected;
          setSelected({
            ...updatedOrder,
            ...detail,
            order_status: nextStatus,
            status: nextStatus,
            amount: detail.total_amount || updatedOrder.amount,
          });
        }
      }
      return true;
    } catch(e) {
      console.error("UPDATE STATUS ERROR:", e.response?.data || e);
      showToast(e.response?.data?.message || "Update failed", "error");
      return false;
    } finally {
      setUpdating(false);
    }
  };

  const handleAction = (order, action) => {
    if (action.needsReason) { setCancelOrder(order); setCancelReason(""); setCancelModal(true); return; }
    if (action.needsOtp)    { openDeliv(order); return; }
    updateStatus(order.id, action.next);
  };

  const openDeliv  = o => { setDelivOrder(o); setOtp(["","","",""]); setPayMode("cash"); setCashTick(false); setDelivModal(true); };
  const closeDeliv = () => { setDelivModal(false); setDelivOrder(null); };

  const confirmDelivery = async () => {
    const code = otp.join("");
    if (code.length !== 4) { showToast("Enter 4-digit OTP", "error"); return; }
    const isCOD = delivOrder?.payment_method?.toLowerCase() === "cod";
    if (isCOD && payMode === "cash" && !cashTick) { showToast("Confirm cash received", "error"); return; }
    const ok = await updateStatus(delivOrder.id, "Delivered", {
      otp: code,
      ...(isCOD && { payment_type: payMode }),
    });
    if (ok) closeDeliv();
  };

  const doCancel = async () => {
    if (!cancelReason.trim()) { showToast("Enter a reason", "error"); return; }
    const ok = await updateStatus(cancelOrder.id, "Cancelled", { reason: cancelReason });
    if (ok) setCancelModal(false);
  };

  const handleOtp = (i, val) => {
    const v = val.replace(/\D/g,"").slice(-1);
    const n = [...otp]; n[i]=v; setOtp(n);
    if (v && i < 3) otpRefs[i+1]?.current?.focus();
  };
  const handleOtpKey = (i, e) => {
    if (e.key === "Backspace" && !otp[i] && i > 0) otpRefs[i-1]?.current?.focus();
  };

  const filtered = orders.filter(o => {
    const sOk = filter === "all" || o.order_status?.toLowerCase() === filter.toLowerCase();
    const q   = search.toLowerCase();
    const qOk = !q || o.user_name?.toLowerCase().includes(q)
      || String(o.id).includes(q) || (o.phone||"").includes(q);
    return sOk && qOk;
  });
  const totalPgs = Math.ceil(filtered.length / PER);
  const paged    = filtered.slice((page-1)*PER, page*PER);

  const counts = {
    pending:   orders.filter(o => o.order_status === "Pending").length,
    preparing: orders.filter(o => o.order_status === "Preparing").length,
    out:       orders.filter(o => ["Out for Delivery","Arriving"].includes(o.order_status)).length,
    total:     orders.length,
  };

  const isCODDeliv = delivOrder?.payment_method?.toLowerCase() === "cod";
  const otpFull    = otp.join("").length === 4;
  const payOk      = !isCODDeliv || payMode === "qr" || cashTick;

  return (
    <div className="vop">

      {toast && (
        <div className={`vop-toast vop-toast--${toast.type}`}>
          <span className="vop-toast-ic">{toast.type === "success" ? "✓" : "✕"}</span>
          {toast.msg}
        </div>
      )}

      {/* HEADER */}
      <div className="vop-header">
        <div className="vop-header-text">
          <h1 className="vop-title">Orders</h1>
          <p className="vop-subtitle">Real-time delivery management</p>
        </div>
        <div className="vop-stats">
          {[
            { label:"Pending",    value:counts.pending,   color:"#f59e0b" },
            { label:"Preparing",  value:counts.preparing, color:"#8b5cf6" },
            { label:"On the Way", value:counts.out,       color:"#06b6d4" },
            { label:"Total",      value:counts.total,     color:"#3b5bdb" },
          ].map(s => (
            <div key={s.label} className="vop-stat">
              <span className="vop-stat-val" style={{color:s.color}}>{s.value}</span>
              <span className="vop-stat-lbl">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* TOOLBAR */}
      <div className="vop-toolbar">
        <div className="vop-search-box">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            className="vop-search"
            placeholder="Search name, order #, phone…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
          {search && <button className="vop-search-clear" onClick={() => setSearch("")}>×</button>}
        </div>
        <div className="vop-filter-wrap" onClick={e => e.stopPropagation()}>
          <button className={`vop-filter-btn ${ddOpen?"open":""}`} onClick={() => setDdOpen(v => !v)}>
            {filter !== "all" && <span className="vop-fdot" style={{background:SC[filter]?.dot}}/>}
            {filter === "all" ? "All Orders" : filter}
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              style={{transform:ddOpen?"rotate(180deg)":"none",transition:"0.2s"}}>
              <path d="m6 9 6 6 6-6"/>
            </svg>
          </button>
          {ddOpen && (
            <div className="vop-filter-dd">
              {STATUS_OPTS.map(s => (
                <div key={s} className={`vop-filter-opt ${filter===s?"active":""}`}
                  onClick={() => { setFilter(s); setDdOpen(false); setPage(1); }}>
                  {s !== "all" && <span className="vop-dd-dot" style={{background:SC[s]?.dot}}/>}
                  {s === "all" ? "All Orders" : s}
                  {filter === s && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{marginLeft:"auto"}}><polyline points="20 6 9 17 4 12"/></svg>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LAYOUT */}
      <div className={`vop-layout ${selected ? "has-panel" : ""}`}>
        <div className="vop-list">
          {loading ? (
            <div className="vop-empty"><div className="vop-spinner"/><p>Loading orders…</p></div>
          ) : paged.length === 0 ? (
            <div className="vop-empty">
              <div style={{fontSize:42,opacity:0.3}}>📦</div>
              <p>No orders found</p>
              <span>{search || filter !== "all" ? "Try a different filter" : "Orders appear here when customers place them"}</span>
            </div>
          ) : paged.map((o, i) => (
            <OrderCard key={o.id} order={o} active={selected?.id === o.id}
              delay={i * 0.04}
              onSelect={() => selectOrder(o)}
              onAction={handleAction}
              updating={updating}
            />
          ))}
          {totalPgs > 1 && (
            <div className="vop-pag">
              <button className="vop-pag-btn" disabled={page===1} onClick={() => setPage(p=>p-1)}>←</button>
              {Array.from({length:totalPgs},(_,i)=>i+1).map(n => (
                <button key={n} className={`vop-pag-num ${page===n?"active":""}`} onClick={() => setPage(n)}>{n}</button>
              ))}
              <button className="vop-pag-btn" disabled={page===totalPgs} onClick={() => setPage(p=>p+1)}>→</button>
            </div>
          )}
        </div>

        {selected && (
          <aside className="vop-panel-wrap">
            <DetailPanel
              order={selected}
              loading={detailLoad}
              onClose={() => setSelected(null)}
              onAction={handleAction}
              updating={updating}
            />
          </aside>
        )}
      </div>

      {/* DELIVERY MODAL */}
      {delivModal && delivOrder && (
        <div className="vop-overlay" onClick={closeDeliv}>
          <div className="vop-modal" onClick={e => e.stopPropagation()}>
            <div className="vop-modal-head">
              <div>
                <h2 className="vop-modal-title">Confirm Delivery</h2>
                <span className="vop-modal-sub">Order #{delivOrder.id} · {delivOrder.user_name}</span>
              </div>
              <button className="vop-modal-close" onClick={closeDeliv}>✕</button>
            </div>
            <div className="vop-modal-body">
              <div className="vop-steps">
                {[
                  {icon:"📦", label:"Packed"},
                  {icon:"🚚", label:"On the Way"},
                  {icon:"💰", label: isCODDeliv ? `Collect ₹${delivOrder.amount}` : "Paid ✓"},
                  {icon:"🔑", label:"OTP Verify"},
                  {icon:"✅", label:"Delivered"},
                ].map((s,i) => {
                  const done = i<=1 || (i===2 && payOk) || (i===3 && otpFull);
                  return (
                    <div key={i} className="vop-step-wrap">
                      <div className={`vop-step ${done?"done":""}`}>
                        <span>{s.icon}</span><span className="vop-step-lbl">{s.label}</span>
                      </div>
                      {i < 4 && <div className={`vop-step-line ${done?"done":""}`}/>}
                    </div>
                  );
                })}
              </div>

              <div className="vop-modal-summary">
                {[["Customer",delivOrder.user_name],["Phone",delivOrder.phone||"—"],["Address",delivOrder.address]].map(([l,v]) => (
                  <div key={l} className="vop-ms-row"><span>{l}</span><strong>{v}</strong></div>
                ))}
                <div className="vop-ms-total"><span>Total</span><strong>₹{delivOrder.amount}</strong></div>
              </div>

              <div className="vop-modal-section">
                <p className="vop-sec-hd">{isCODDeliv ? "💵 Payment Collection" : "💳 Payment Status"}</p>
                {!isCODDeliv ? (
                  <div className="vop-paid-banner">
                    <span className="vop-paid-check">✓</span>
                    <div><b>Payment Confirmed</b><span>₹{delivOrder.amount} via {delivOrder.payment_method}</span></div>
                  </div>
                ) : (
                  <>
                    <div className="vop-tabs">
                      <button className={`vop-tab ${payMode==="cash"?"active":""}`} onClick={() => setPayMode("cash")}>💵 Cash</button>
                      <button className={`vop-tab ${payMode==="qr"?"active":""}`}   onClick={() => setPayMode("qr")}>📱 QR / UPI</button>
                    </div>
                    {payMode === "cash" && (
                      <label className="vop-cash-check">
                        <input type="checkbox" checked={cashTick} onChange={e => setCashTick(e.target.checked)}/>
                        <div><b>I collected ₹{delivOrder.amount} cash</b><span>Check only after receiving money</span></div>
                      </label>
                    )}
                    {payMode === "qr" && (
                      <div className="vop-qr">
                        <p>Show this QR to customer</p>
                        <img src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=upi://pay?pa=vendor@upi%26am=${delivOrder.amount}%26tn=Messato-${delivOrder.id}%26cu=INR`} alt="QR"/>
                        <div className="vop-qr-amt">₹{delivOrder.amount}</div>
                        <div className="vop-qr-note">GPay · PhonePe · Paytm · Any UPI</div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="vop-modal-section">
                <p className="vop-sec-hd">🔑 Delivery OTP</p>
                <p className="vop-otp-hint">Ask customer for the OTP in their Messato app</p>
                <div className="vop-otp-row">
                  {[0,1,2,3].map(i => (
                    <input key={i} ref={otpRefs[i]}
                      className={`vop-otp-box ${otp[i]?"filled":""}`}
                      type="text" inputMode="numeric" maxLength={1} value={otp[i]}
                      onChange={e => handleOtp(i, e.target.value)}
                      onKeyDown={e => handleOtpKey(i, e)}
                      onFocus={e => e.target.select()}
                    />
                  ))}
                </div>
                {otpFull && <p className="vop-otp-ok">✓ OTP entered</p>}
              </div>
            </div>
            <div className="vop-modal-foot">
              <button className="vop-btn-ghost" onClick={closeDeliv}>Cancel</button>
              <button className="vop-btn-green" onClick={confirmDelivery}
                disabled={updating || !otpFull || (isCODDeliv && payMode==="cash" && !cashTick)}>
                {updating ? <span className="spin-sm"/> : "✓ Confirm Delivered"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL MODAL */}
      {cancelModal && cancelOrder && (
        <div className="vop-overlay" onClick={() => setCancelModal(false)}>
          <div className="vop-modal vop-modal--sm" onClick={e => e.stopPropagation()}>
            <div className="vop-modal-head">
              <h2 className="vop-modal-title">Cancel Order #{cancelOrder.id}?</h2>
              <button className="vop-modal-close" onClick={() => setCancelModal(false)}>✕</button>
            </div>
            <div className="vop-modal-body">
              <div className="vop-warn">⚠ This cannot be undone and will notify the customer.</div>
              <p className="vop-sec-hd" style={{marginBottom:8}}>Reason</p>
              <textarea className="vop-textarea" rows={3}
                placeholder="e.g. Item sold out, kitchen closed…"
                value={cancelReason} onChange={e => setCancelReason(e.target.value)} autoFocus/>
            </div>
            <div className="vop-modal-foot">
              <button className="vop-btn-ghost" onClick={() => setCancelModal(false)}>Go Back</button>
              <button className="vop-btn-red" onClick={doCancel} disabled={updating || !cancelReason.trim()}>
                {updating ? <span className="spin-sm"/> : "Cancel Order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────
   ORDER CARD
───────────────────────────────────────── */
function OrderCard({ order:o, active, delay, onSelect, onAction, updating }) {
  const sc      = SC[o.order_status] || SC.Pending;
  const isCOD   = o.payment_method?.toLowerCase() === "cod";
  const actions = ACTIONS[o.order_status] || [];

  return (
    <div className={`oc ${active?"oc--active":""}`}
      style={{animationDelay:`${delay}s`}} onClick={onSelect}>

      {/* TOP: id + status */}
      <div className="oc-top">
        <div className="oc-id-group">
          <span className="oc-id">#{o.id}</span>
          <span className="oc-time">{fmt.date(o.created_at)} · {fmt.time(o.created_at)}</span>
        </div>
        <span className="oc-status-badge"
          style={{color:sc.text, background:sc.bg, borderColor:sc.border}}>
          <span className="oc-sdot" style={{background:sc.dot}}/>
          {o.order_status}
        </span>
      </div>

      {/* CUSTOMER + AMOUNT */}
      <div className="oc-mid">
        <div className="oc-avatar">{o.user_name?.[0]?.toUpperCase() || "?"}</div>
        <div className="oc-cust">
          <span className="oc-cust-name">{o.user_name || "Customer"}</span>
          {o.phone   && <span className="oc-cust-phone">{o.phone}</span>}
          {o.address && <span className="oc-cust-addr">{o.address}</span>}
        </div>
        <div className="oc-amt-block">
          <span className="oc-amount">{fmt.money(o.amount)}</span>
          <span className={`oc-pay-tag ${isCOD?"cod":"online"}`}>{isCOD?"COD":"Online"}</span>
        </div>
      </div>

      {/* ITEMS */}
      {o.items?.length > 0 && (
        <div className="oc-items">
          <div className="oc-items-header">
            <span className="oc-items-label">Items ordered</span>
            <span className="oc-items-count">{o.items.length} item{o.items.length!==1?"s":""}</span>
          </div>
          <div className="oc-items-grid">
            {o.items.map((it,i) => (
              <div key={i} className="oc-item">
                {it.image
                  ? <img src={it.image} alt={it.name} className="oc-item-img"
                      onError={e => e.target.style.display="none"}/>
                  : <div className="oc-item-img-ph">🍱</div>
                }
                <div className="oc-item-info">
                  <span className="oc-item-name">{it.name}</span>
                  <span className="oc-item-detail">Qty {it.quantity} · {fmt.money(it.price)}</span>
                </div>
                <span className="oc-item-line-total">{fmt.money(Number(it.price||0)*Number(it.quantity||0))}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACTIONS */}
      {actions.length > 0 && (
        <div className="oc-actions" onClick={e => e.stopPropagation()}>
          {actions.map((a,i) => (
            <button key={i} className={`oc-act-btn ${a.cls}`} disabled={updating}
              onClick={() => onAction(o,a)}>
              {updating ? <span className="spin-sm"/> : a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────
   DETAIL PANEL
───────────────────────────────────────── */
function DetailPanel({ order:o, loading, onClose, onAction, updating }) {
  const sc      = SC[o.order_status || o.status] || SC.Pending;
  const isCOD   = o.payment_method?.toLowerCase() === "cod";
  const actions = ACTIONS[o.order_status || o.status] || [];
  const isPaid  = o.payment_status?.toLowerCase() === "paid";

  // Bill: prefer DB values, fallback to calculating from items
  const itemSubtotal = (o.items||[]).reduce((s,it) =>
    s + parseFloat(it.price||0) * parseFloat(it.quantity||0), 0
  );
  const itemTotal      = parseFloat(o.item_total)      > 0 ? o.item_total      : itemSubtotal;
  const deliveryCharge = parseFloat(o.delivery_charge) >= 0 ? o.delivery_charge : 0;
  const handlingCharge = parseFloat(o.handling_charge) >= 0 ? o.handling_charge : 0;
  const gstAmount      = parseFloat(o.gst_amount)      >= 0 ? o.gst_amount      : 0;
  const grandTotal     = o.amount || o.total_amount || 0;

  const displayStatus = o.order_status || o.status;

  return (
    <div className="dp">
      {/* Head */}
      <div className="dp-head">
        <div>
          <div className="dp-order-id">Order #{o.id}</div>
          <span className="dp-status-pill"
            style={{color:sc.text, background:sc.bg, borderColor:sc.border}}>
            <span style={{width:6,height:6,borderRadius:"50%",background:sc.dot,display:"inline-block",marginRight:5}}/>
            {displayStatus}
          </span>
        </div>
        <button className="dp-close" onClick={onClose}>✕</button>
      </div>

      {/* Loading overlay */}
      {loading && (
        <div className="dp-loading">
          <div className="vop-spinner"/>
          <span>Loading details…</span>
        </div>
      )}

      {/* Payment strip */}
      <div className={`dp-pay-strip ${isPaid?"paid":"pending"}`}>
        <div className="dp-pay-left">
          <span className="dp-pay-icon">{isCOD?"💵":"💳"}</span>
          <div>
            <b>{isCOD ? "Cash on Delivery" : `${o.payment_method||"Online"} Payment`}</b>
            <span>{isCOD ? (isPaid?"Cash collected":"Collect at delivery") : "Paid online"}</span>
          </div>
        </div>
        <span className={`dp-pay-tag ${isPaid?"paid":"pending"}`}>{isPaid?"✓ Paid":"⏳ Pending"}</span>
      </div>

      {/* Customer */}
      <div className="dp-block">
        <div className="dp-block-title">Customer Details</div>
        <div className="dp-info-rows">
          {[
            ["👤","Name",    o.user_name||"—"],
            ["📞","Phone",   o.phone||"—"],
            ["📍","Address", o.address||"—"],
            ["🕐","Placed",  fmt.full(o.created_at)],
            ["🍽️","Meal",   o.meal_type||"—"],
          ].map(([ic,lb,val]) => (
            <div key={lb} className="dp-info-row">
              <span className="dp-info-ic">{ic}</span>
              <span className="dp-info-lb">{lb}</span>
              <span className="dp-info-val">{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Items */}
      <div className="dp-block">
        <div className="dp-block-title">
          Order Items
          <span className="dp-block-count">{o.items?.length||0} item{o.items?.length!==1?"s":""}</span>
        </div>
        {loading ? (
          <div className="dp-no-items">Loading items…</div>
        ) : !o.items?.length ? (
          <div className="dp-no-items">No items found for this order</div>
        ) : (
          <div className="dp-items-list">
            {o.items.map((it,i) => (
              <div key={i} className="dp-item">
                <div className="dp-item-img-wrap">
                  {it.image
                    ? <img src={it.image} alt={it.name} className="dp-item-img"
                        onError={e => { e.target.style.display="none"; e.target.nextSibling.style.display="flex"; }}/>
                    : null
                  }
                  <div className="dp-item-ph" style={{display:it.image?"none":"flex"}}>🍱</div>
                </div>
                <div className="dp-item-meta">
                  <span className="dp-item-name">{it.name}</span>
                  <span className="dp-item-sub">₹{it.price} × {it.quantity}</span>
                </div>
                <span className="dp-item-total">
                  {fmt.money(parseFloat(it.price||0) * parseFloat(it.quantity||0))}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bill Breakdown */}
      <div className="dp-block">
        <div className="dp-block-title">Bill Breakdown</div>
        <div className="dp-bill">
          <div className="dp-bill-row">
            <span>Item Total</span>
            <span>{fmt.money(itemTotal)}</span>
          </div>
          <div className="dp-bill-row">
            <span>Delivery Charge</span>
            <span>{fmt.money(deliveryCharge)}</span>
          </div>
          <div className="dp-bill-row">
            <span>Handling Fee</span>
            <span>{fmt.money(handlingCharge)}</span>
          </div>
          <div className="dp-bill-row">
            <span>GST</span>
            <span>{fmt.money(gstAmount)}</span>
          </div>
          <div className="dp-bill-grand">
            <span>Grand Total</span>
            <span>{fmt.money(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* Actions */}
      {actions.length > 0 && (
        <div className="dp-actions">
          {actions.map((a,i) => (
            <button key={i} className={`dp-act-btn ${a.cls}`} disabled={updating}
              onClick={() => onAction(o,a)}>
              {updating ? <span className="spin-sm"/> : a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
