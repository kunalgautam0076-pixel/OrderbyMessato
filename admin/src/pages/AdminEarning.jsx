import { useEffect, useState, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from "recharts";
import { MdCheckCircle, MdError, MdRefresh } from "react-icons/md";
import {adminEarningApi} from "../services/api";
import { fmt, fmtK, fmtDateTime } from "../utils";
import "./adminEarning.css";

/* ─────────────────────────────────────────────────────
   AdminEarnings.jsx  –  Admin earning panel page
   Route: /admin/earnings
───────────────────────────────────────────────────── */

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#1a1a2e", borderRadius: 10, padding: "8px 14px", fontSize: 12, color: "#fff" }}>
      <div style={{ color: "rgba(255,255,255,0.6)", marginBottom: 2 }}>{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ fontWeight: 600 }}>
          {p.name}: ₹ {fmt(p.value)}
        </div>
      ))}
    </div>
  );
};

const StatusPill = ({ status }) => {
  const map = {
    Pending:    "sp-pending",
    Processing: "sp-processing",
    Completed:  "sp-completed",
    Rejected:   "sp-pending",
    Cleared:    "sp-completed",
    Partial:    "sp-partial",
  };
  return <span className={`ae-status-pill ${map[status] || "sp-pending"}`}>{status}</span>;
};

/* ═══════════════════════════════════════════════════ */
const AdminEarnings = () => {
  const [data,    setData]    = useState(null);
  const [tab,     setTab]     = useState("overview");
  const [loading, setLoading] = useState(true);
  const [toast,   setToast]   = useState(null);
  const [wFilter, setWFilter] = useState("");
  const [vPeriod, setVPeriod] = useState("all");

  const fire = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  /* ── Fetch panel data ── */
  const fetchData = useCallback((silent = false) => {
    let cancelled = false;
    (async () => {
      try {
        if (!silent) setLoading(true);
        const json = await adminEarningApi.getPanel();
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) fire(e.message || "Failed to load", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { return fetchData(); }, [fetchData]);

  /* ── Reload vendor list when period changes ── */
  const reloadVendors = async (period) => {
    setVPeriod(period);
    try {
      const res = await adminEarningApi.getVendors(period);
      setData((prev) => ({ ...prev, vendors: res.vendors }));
    } catch (e) { fire(e.message, "error"); }
  };

  /* ── Reload withdrawals when filter changes ── */
  const reloadWithdrawals = async (status) => {
    setWFilter(status);
    try {
      const res = await adminEarningApi.getWithdrawals(status);
      setData((prev) => ({ ...prev, withdrawals: res.withdrawals }));
    } catch (e) { fire(e.message, "error"); }
  };

  /* ── Approve withdrawal ── */
  const handleApprove = async (id) => {
    try {
      await adminEarningApi.approveWithdrawal(id);
      setData((prev) => ({
        ...prev,
        withdrawals: prev.withdrawals.map((w) =>
          w.id === id ? { ...w, status: "Processing" } : w
        ),
      }));
      fire("Withdrawal approved!");
    } catch (e) { fire(e.message, "error"); }
  };

  /* ── Approve all pending ── */
  const handleApproveAll = async () => {
    const pending = (data?.withdrawals || []).filter((w) => w.status === "Pending");
    for (const w of pending) await handleApprove(w.id);
    fire(`${pending.length} withdrawals approved!`);
  };

  /* ── Reject withdrawal ── */
  const handleReject = async (id) => {
    const remarks = window.prompt("Reason for rejection?");
    if (!remarks) return;
    try {
      await adminEarningApi.rejectWithdrawal(id, remarks);
      setData((prev) => ({
        ...prev,
        withdrawals: prev.withdrawals.map((w) =>
          w.id === id ? { ...w, status: "Rejected" } : w
        ),
      }));
      fire("Withdrawal rejected and amount reversed.");
    } catch (e) { fire(e.message, "error"); }
  };

  if (loading) {
    return (
      <div className="ae-loading">
        <div className="ae-loader" />
        <p>Loading admin panel…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="ae-loading">
        <MdError size={28} color="#b91c1c" />
        <p>Could not load data.</p>
        <button onClick={() => fetchData()}>Retry</button>
      </div>
    );
  }

  const { overview = {}, vendors = [], withdrawals = [], codSummary = [], monthlyRevenue = [] } = data;

  const pendingCount = withdrawals.filter((w) => w.status === "Pending").length;
  const pendingTotal = withdrawals.filter((w) => w.status === "Pending").reduce((s, w) => s + Number(w.amount), 0);
  const topVendors   = [...vendors].sort((a, b) => Number(b.vendorShare) - Number(a.vendorShare)).slice(0, 3);
  const codPending   = codSummary.reduce((s, v) => s + Number(v.remaining), 0);

  const NAV = [
    { key: "overview",    label: "Overview"           },
    { key: "vendors",     label: "Vendor Performance" },
    { key: "withdrawals", label: `Withdrawals${pendingCount > 0 ? ` (${pendingCount})` : ""}` },
    { key: "cod",         label: "COD Commission"     },
  ];

  const MEDAL = ["🥇", "🥈", "🥉"];
  const MEDAL_STYLE = [
    { bg: "#fef3c7", color: "#78350f", border: "#fcd34d" },
    { bg: "#f3f4f6", color: "#374151", border: "#d1d5db" },
    { bg: "#ffedd5", color: "#7c2d12", border: "#fed7aa" },
  ];

  return (
    <div className="ae-root">

      {/* Toast */}
      {toast && (
        <div className={`ae-toast ae-toast-${toast.type}`}>
          {toast.type === "success" ? <MdCheckCircle size={14} /> : <MdError size={14} />}
          {toast.msg}
        </div>
      )}

      {/* ── Top Bar ── */}
      <div className="ae-topbar">
        <div className="ae-brand">
          <div className="ae-brand-icon">
            <svg viewBox="0 0 24 24" fill="#fff" width="16" height="16">
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/>
            </svg>
          </div>
          <div>
            <div className="ae-brand-name">Admin Panel</div>
            <div className="ae-brand-sub">Earnings &amp; Commission</div>
          </div>
        </div>

        <div className="ae-chips">
          <div className="ae-chip">Revenue: <strong>{fmtK(overview.grossTotal)}</strong></div>
          <div className="ae-chip">Commission: <strong>₹ {fmt(overview.commissionEarned)}</strong></div>
          <div className="ae-chip">Vendors: <strong>{vendors.filter(v => v.active).length} active</strong></div>
          {pendingCount > 0 && (
            <div className="ae-chip ae-chip-warn">
              ⚠ {pendingCount} pending withdrawals
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="ae-tabs">
        {NAV.map((n) => (
          <button
            key={n.key}
            className={`ae-tab ${tab === n.key ? "active" : ""}`}
            onClick={() => setTab(n.key)}
          >
            {n.label}
          </button>
        ))}
      </div>

      <div className="ae-main">

        {/* ══════════ OVERVIEW ══════════ */}
        {tab === "overview" && (
          <>
            <div className="ae-grid-4">
              {[
                { label: "Gross Order Value",    value: overview.grossTotal,       sub: `${overview.totalOrders} total orders`,               accent: "#e85d04" },
                { label: "Commission Earned",    value: overview.commissionEarned, sub: "Platform earnings",                                   accent: "#1d4ed8", vc: "#1d4ed8" },
                { label: "COD Commission Pending", value: codPending,              sub: `${codSummary.filter(v=>Number(v.remaining)>0).length} vendors pending`, accent: "#c2410c", vc: "#c2410c" },
                { label: "Withdrawal Pending",   value: pendingTotal,              sub: `${pendingCount} requests awaiting`,                    accent: "#b91c1c", vc: "#b91c1c" },
              ].map((c) => (
                <div key={c.label} className="ae-metric-card">
                  <div className="ae-mc-accent" style={{ background: c.accent }} />
                  <div className="ae-mc-label">{c.label}</div>
                  <div className="ae-mc-val" style={c.vc ? { color: c.vc } : {}}>{fmtK(c.value)}</div>
                  <div className="ae-mc-sub">{c.sub}</div>
                </div>
              ))}
            </div>

            <div className="ae-grid-3">
              {[
                { label: "Total Vendor Payouts", value: overview.totalVendorPaid, sub: "80% share paid to vendors" },
                { label: "Online Commission",    value: overview.onlineCommission, sub: "Auto-deducted on Razorpay/UPI" },
                { label: "COD Commission Collected", value: overview.codCollected, sub: "Deposited by vendors" },
              ].map((c) => (
                <div key={c.label} className="ae-metric-card">
                  <div className="ae-mc-label">{c.label}</div>
                  <div className="ae-mc-val">{fmtK(c.value)}</div>
                  <div className="ae-mc-sub">{c.sub}</div>
                </div>
              ))}
            </div>

            {/* Monthly Revenue Chart */}
            {monthlyRevenue.length > 0 && (
              <div className="ae-grid-2">
                <div className="ae-card">
                  <div className="ae-section-title">Monthly Commission Revenue</div>
                  <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#6b7280" }}>
                      <div style={{ width: 10, height: 10, borderRadius: 2, background: "#1d4ed8" }} /> Online
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#6b7280" }}>
                      <div style={{ width: 10, height: 10, borderRadius: 2, background: "#c2410c" }} /> COD
                    </div>
                  </div>
                  <div style={{ position: "relative", width: "100%", height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyRevenue} margin={{ top: 4, right: 4, left: -14, bottom: 0 }} barSize={14}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                        <XAxis dataKey="month" tick={{ fill: "#9ca3af", fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: "#9ca3af", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtK} />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar dataKey="online" stackId="a" fill="#1d4ed8" name="Online" />
                        <Bar dataKey="cod"    stackId="a" fill="#c2410c" name="COD" radius={[4,4,0,0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="ae-card">
                  <div className="ae-section-title">Revenue Split</div>
                  {[
                    { label: "Vendor Payouts (80%)",   value: overview.totalVendorPaid,   total: overview.grossTotal,       color: "#e85d04" },
                    { label: "Platform Commission",    value: overview.commissionEarned,  total: overview.grossTotal,       color: "#1a1a2e" },
                    { label: "Online Commission",      value: overview.onlineCommission,  total: overview.commissionEarned, color: "#1d4ed8" },
                    { label: "COD Commission",         value: overview.codCommission,     total: overview.commissionEarned, color: "#c2410c" },
                    { label: "COD Collected",          value: overview.codCollected,      total: overview.codCommission,    color: "#15803d" },
                  ].map((r) => (
                    <div key={r.label} style={{ marginBottom: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4, color: "#6b7280" }}>
                        <span>{r.label}</span><strong style={{ color: "#111827" }}>₹ {fmt(r.value)}</strong>
                      </div>
                      <div style={{ height: 6, borderRadius: 3, background: "#f3f4f6" }}>
                        <div style={{ height: 6, borderRadius: 3, background: r.color, width: r.total > 0 ? `${Math.min(100, Math.round((r.value / r.total) * 100))}%` : "0%", transition: "width 0.4s" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ══════════ VENDOR PERFORMANCE ══════════ */}
        {tab === "vendors" && (
          <>
            {/* Top 3 */}
            <div className="ae-grid-3">
              {topVendors.map((v, i) => (
                <div key={v.id} className="ae-card" style={{ borderColor: MEDAL_STYLE[i].border }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 5, background: MEDAL_STYLE[i].bg, color: MEDAL_STYLE[i].color, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 10, marginBottom: 10 }}>
                    {MEDAL[i]} #{i + 1} Vendor
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 3 }}>{v.name}</div>
                  <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 10 }}>{v.ownerName}</div>
                  <div style={{ fontSize: 24, fontWeight: 700 }}>{fmtK(v.vendorShare)}</div>
                  <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4 }}>
                    {v.orders} orders · Commission: <strong style={{ color: "#1d4ed8" }}>₹ {fmt(v.commission)}</strong>
                  </div>
                  {Number(v.codDue) > 0 && (
                    <div style={{ fontSize: 11, marginTop: 4, color: "#c2410c" }}>
                      COD Due: <strong>₹ {fmt(v.codDue)}</strong>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Full vendor table */}
            <div className="ae-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div className="ae-section-title" style={{ margin: 0 }}>All Vendor Rankings</div>
                <div style={{ display: "flex", gap: 8 }}>
                  {["all", "month", "week"].map((p) => (
                    <button
                      key={p}
                      className={`ae-period-btn ${vPeriod === p ? "active" : ""}`}
                      onClick={() => reloadVendors(p)}
                    >
                      {p === "all" ? "All Time" : p === "month" ? "This Month" : "This Week"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ae-table-scroll">
                <table className="ae-vendor-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Vendor</th>
                      <th>Orders</th>
                      <th>Gross Value</th>
                      <th>Vendor Share (80%)</th>
                      <th>Commission</th>
                      <th>COD Due</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendors.map((v, i) => {
                      const rcls = i === 0 ? "rank-1" : i === 1 ? "rank-2" : i === 2 ? "rank-3" : "rank-n";
                      return (
                        <tr key={v.id}>
                          <td><div className={`rank-badge ${rcls}`}>{i + 1}</div></td>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{v.name}</div>
                            <div style={{ fontSize: 11, color: "#9ca3af" }}>{v.ownerName}</div>
                          </td>
                          <td>{Number(v.orders).toLocaleString("en-IN")}</td>
                          <td>₹ {fmt(v.grossValue)}</td>
                          <td style={{ color: "#15803d", fontWeight: 500 }}>₹ {fmt(v.vendorShare)}</td>
                          <td style={{ color: "#1d4ed8", fontWeight: 600 }}>₹ {fmt(v.commission)}</td>
                          <td style={{ color: Number(v.codDue) > 0 ? "#b91c1c" : "#15803d", fontWeight: Number(v.codDue) > 0 ? 600 : 400 }}>
                            ₹ {fmt(v.codDue)}
                          </td>
                          <td>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                              <span style={{ width: 7, height: 7, borderRadius: "50%", background: v.active ? "#15803d" : "#9ca3af", display: "inline-block" }} />
                              {v.active ? "Active" : "Idle"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bar chart */}
            {vendors.length > 0 && (
              <div className="ae-card" style={{ marginTop: 14 }}>
                <div className="ae-section-title">Earnings Comparison</div>
                <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#6b7280" }}>
                    <div style={{ width: 10, height: 10, borderRadius: 2, background: "#e85d04" }} /> Vendor share
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#6b7280" }}>
                    <div style={{ width: 10, height: 10, borderRadius: 2, background: "#1d4ed8" }} /> Commission
                  </div>
                </div>
                <div style={{ position: "relative", width: "100%", height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={vendors.slice(0, 10).map((v) => ({
                        name:   v.name.split(" ")[0],
                        share:  Number(v.vendorShare),
                        comm:   Number(v.commission),
                      }))}
                      margin={{ top: 4, right: 4, left: -14, bottom: 0 }}
                      barSize={16}
                      barGap={3}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: "#9ca3af", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "#9ca3af", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtK} />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar dataKey="share" fill="#e85d04" radius={[4,4,0,0]} name="Vendor Share" />
                      <Bar dataKey="comm"  fill="#1d4ed8" radius={[4,4,0,0]} name="Commission" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}

        {/* ══════════ WITHDRAWALS ══════════ */}
        {tab === "withdrawals" && (
          <>
            {pendingCount > 0 && (
              <div className="ae-alert">
                <div className="ae-alert-text">
                  <strong>{pendingCount} pending withdrawal requests</strong>
                  Total ₹ {fmt(pendingTotal)} awaiting approval.
                </div>
                <button className="ae-approve-btn" onClick={handleApproveAll}>
                  Approve All
                </button>
              </div>
            )}

            <div className="ae-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div className="ae-section-title" style={{ margin: 0 }}>Withdrawal Requests</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className="ae-select"
                    value={wFilter}
                    onChange={(e) => reloadWithdrawals(e.target.value)}
                  >
                    <option value="">All Status</option>
                    <option value="Pending">Pending</option>
                    <option value="Processing">Processing</option>
                    <option value="Completed">Completed</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                  <button style={{ border: "0.5px solid #e5e7eb", borderRadius: 7, padding: "5px 10px", cursor: "pointer", background: "transparent" }} onClick={() => fetchData(true)}>
                    <MdRefresh size={14} />
                  </button>
                </div>
              </div>

              {withdrawals.length === 0 ? (
                <div className="ae-empty"><p>No withdrawal requests</p></div>
              ) : (
                <div className="ae-table-scroll">
                  <table className="ae-vendor-table">
                    <thead>
                      <tr>
                        <th>Vendor</th>
                        <th>Reference</th>
                        <th>Amount</th>
                        <th>Bank Details</th>
                        <th>Status</th>
                        <th>Requested</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {withdrawals.map((w) => {
                        const { date } = fmtDateTime(w.created_at);
                        const masked   = w.account_number ? String(w.account_number).slice(-4) : "****";
                        return (
                          <tr key={w.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{w.vendorName}</div>
                              <div style={{ fontSize: 11, color: "#9ca3af" }}>{w.ownerName}</div>
                            </td>
                            <td><span className="ae-ref-badge">{w.reference_id || `WTH-${w.id}`}</span></td>
                            <td style={{ fontWeight: 700 }}>₹ {fmt(w.amount)}</td>
                            <td style={{ fontSize: 12, color: "#6b7280" }}>
                              {w.bank_name || "—"} ****{masked}
                              {w.ifsc_code && <div style={{ fontSize: 10 }}>{w.ifsc_code}</div>}
                            </td>
                            <td><StatusPill status={w.status} /></td>
                            <td style={{ fontSize: 12, color: "#6b7280" }}>{date}</td>
                            <td>
                              {w.status === "Pending" ? (
                                <div style={{ display: "flex", gap: 6 }}>
                                  <button className="ae-action-btn ae-approve" onClick={() => handleApprove(w.id)}>
                                    Approve
                                  </button>
                                  <button className="ae-action-btn ae-reject" onClick={() => handleReject(w.id)}>
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <span style={{ fontSize: 11, color: "#9ca3af" }}>
                                  {w.status === "Completed" ? "✓ Done" : w.status}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* ══════════ COD COMMISSION ══════════ */}
        {tab === "cod" && (
          <>
            <div className="ae-grid-3">
              {[
                { label: "Total COD Commission",    value: overview.codCommission, sub: "20% of all COD orders",           accent: "#c2410c" },
                { label: "Commission Collected",    value: overview.codCollected,  sub: "Deposited by vendors",             accent: "#15803d", vc: "#15803d" },
                { label: "Commission Still Pending",value: codPending,             sub: `${codSummary.filter(v=>Number(v.remaining)>0).length} vendors pending`, accent: "#b91c1c", vc: "#b91c1c" },
              ].map((c) => (
                <div key={c.label} className="ae-metric-card">
                  <div className="ae-mc-accent" style={{ background: c.accent }} />
                  <div className="ae-mc-label">{c.label}</div>
                  <div className="ae-mc-val" style={c.vc ? { color: c.vc } : {}}>{fmtK(c.value)}</div>
                  <div className="ae-mc-sub">{c.sub}</div>
                </div>
              ))}
            </div>

            <div className="ae-card">
              <div className="ae-section-title">COD Commission Status — Per Vendor</div>
              {codSummary.length === 0 ? (
                <div className="ae-empty"><p>No COD orders yet</p></div>
              ) : (
                <div className="ae-table-scroll">
                  <table className="ae-vendor-table">
                    <thead>
                      <tr>
                        <th>Vendor</th>
                        <th>COD Orders Total</th>
                        <th>Commission Due</th>
                        <th>Deposited</th>
                        <th>Remaining</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {codSummary.map((v) => {
                        const remaining = Number(v.remaining);
                        const deposited = Number(v.deposited);
                        const status    = remaining <= 0 ? "Cleared" : deposited > 0 ? "Partial" : "Pending";
                        return (
                          <tr key={v.vendorId}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{v.vendorName}</div>
                              <div style={{ fontSize: 11, color: "#9ca3af" }}>{v.ownerName}</div>
                            </td>
                            <td>₹ {fmt(v.codTotal)}</td>
                            <td style={{ fontWeight: 500 }}>₹ {fmt(v.commission)}</td>
                            <td style={{ color: "#15803d" }}>₹ {fmt(v.deposited)}</td>
                            <td style={{ color: remaining > 0 ? "#b91c1c" : "#15803d", fontWeight: remaining > 0 ? 600 : 400 }}>
                              ₹ {fmt(v.remaining)}
                            </td>
                            <td><StatusPill status={status} /></td>
                          </tr>
                        );
                      })}
                      <tr style={{ background: "#f9fafb" }}>
                        <td colSpan={2} style={{ textAlign: "right", fontSize: 11, color: "#9ca3af" }}>Total</td>
                        <td style={{ fontWeight: 700 }}>₹ {fmt(codSummary.reduce((s,v) => s+Number(v.commission), 0))}</td>
                        <td style={{ color: "#15803d", fontWeight: 700 }}>₹ {fmt(codSummary.reduce((s,v) => s+Number(v.deposited), 0))}</td>
                        <td style={{ color: "#b91c1c", fontWeight: 700 }}>₹ {fmt(codPending)}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

      </div>
    </div>
  );
};

export default AdminEarnings;
