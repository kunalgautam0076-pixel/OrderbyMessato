import { useEffect, useState, useCallback } from "react";
import { MdCheckCircle, MdError, MdRefresh, MdAccountBalanceWallet } from "react-icons/md";
import { RiTimeLine, RiMoneyDollarCircleLine } from "react-icons/ri";
import { TbPackage, TbTag, TbCashBanknote, TbArrowsExchange, TbReportMoney, TbChartLine } from "react-icons/tb";
import { PiHandWithdrawLight } from "react-icons/pi";

import WithdrawModal from "../components/WithdrawalModel";
import DepositModal  from "../components/DepositeModel";
import AnalyticsTab  from "../components/Analytics";
import { vendorApi } from "../utils/api";
import { fmt, fmtK, fmtDateTime, fmtGraphDate } from "../utils/utils";
import "./VendorEarning.css";

import {
  AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from "recharts";

/* ── Transaction type config ── */
const TYPE_CONFIG = {
  ONLINE_EARNING: {
    label: "Online Earning",
    icon:  <TbPackage size={12} />,
    bg:    "rgba(16,185,129,0.12)",
    color: "#059669",
  },
  COD_COMMISSION: {
    label: "COD Commission",
    icon:  <TbTag size={12} />,
    bg:    "rgba(245,158,11,0.12)",
    color: "#d97706",
  },
  WITHDRAWAL: {
    label: "Withdrawal",
    icon:  <PiHandWithdrawLight size={12} />,
    bg:    "rgba(59,130,246,0.12)",
    color: "#2563eb",
  },
  SETTLEMENT: {
    label: "COD Deposit",
    icon:  <TbCashBanknote size={12} />,
    bg:    "rgba(16,185,129,0.12)",
    color: "#059669",
  },
};

/* ── Status badge ── */
const StatusBadge = ({ status = "" }) => {
  const s = status.toLowerCase();
  const cls =
    s === "completed"  ? "ve-status-completed"  :
    s === "processing" ? "ve-status-processing" :
    "ve-status-pending";
  return (
    <span className={`ve-status-badge ${cls}`}>
      <span className="ve-status-dot" />
      {status}
    </span>
  );
};

/* ── Custom chart tooltip ── */
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="ve-chart-tooltip">
      <div className="ve-chart-tooltip-label">{label}</div>
      <div className="ve-chart-tooltip-val">₹ {fmt(payload[0].value)}</div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════ */
const VendorEarnings = () => {
  const [data,         setData]        = useState(null);
  const [tab,          setTab]         = useState("dashboard"); // ← starts on dashboard, NOT a modal
  const [showWithdraw, setShowWithdraw]= useState(false);       // ← modals start CLOSED
  const [showDeposit,  setShowDeposit] = useState(false);       // ← modals start CLOSED
  const [loading,      setLoading]     = useState(true);
  const [toast,        setToast]       = useState(null);
  const [txnType,      setTxnType]     = useState("");

  const fire = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3800);
  };

  const fetchData = useCallback((silent = false) => {
    let cancelled = false;
    (async () => {
      try {
        if (!silent) setLoading(true);
        const json = await vendorApi.getPanel();
        if (Array.isArray(json.graph)) {
          json.graph = json.graph.map((g) => ({ ...g, date: fmtGraphDate(g.date) }));
        }
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) fire(e.message || "Failed to load earnings", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const cleanup = fetchData();
    return cleanup;
  }, [fetchData]);

  const handleWithdrawSuccess = (amount) => {
    setData((prev) => ({
      ...prev,
      wallet: {
        ...prev.wallet,
        availableBalance:  prev.wallet.availableBalance  - amount,
        processingBalance: prev.wallet.processingBalance + amount,
      },
    }));
    fire(`₹ ${fmt(amount)} withdrawal initiated!`);
    setTimeout(() => fetchData(true), 1500);
  };

  const handleDepositSuccess = (amount) => {
    setData((prev) => ({
      ...prev,
      wallet: {
        ...prev.wallet,
        codCommissionDue: Math.max(0, prev.wallet.codCommissionDue - amount),
      },
    }));
    fire(`₹ ${fmt(amount)} COD deposit recorded!`);
    setTimeout(() => fetchData(true), 1500);
  };

  /* ── Loading ── */
  if (loading) {
    return (
      <div className="ve-load-screen">
        <div className="ve-spinner" />
        <p className="ve-load-text">Loading earnings…</p>
      </div>
    );
  }

  /* ── Error ── */
  if (!data) {
    return (
      <div className="ve-load-screen">
        <MdError size={28} color="#ef4444" />
        <p className="ve-load-text">Could not load data.</p>
        <button className="ve-btn-icon" style={{ marginTop: 8 }} onClick={() => fetchData()}>
          <MdRefresh size={14} />
        </button>
      </div>
    );
  }

  const {
    vendor           = {},
    wallet           = {},
    stats            = {},
    graph            = [],
    transactions     = [],
    codPendingOrders = [],
    paymentMethod,
  } = data;

  const paymentMethods = paymentMethod ? [paymentMethod] : [];
  const filteredTxns   = txnType
    ? transactions.filter((t) => t.type === txnType)
    : transactions;
  const commissionPct  = data?.commissionPct || 10;

  const NAV = [
    { key: "dashboard", label: "Overview",     icon: <MdAccountBalanceWallet size={15} /> },
    { key: "analytics", label: "Analytics",    icon: <TbChartLine size={15} /> },
    { key: "history",   label: "Transactions", icon: <TbArrowsExchange size={15} /> },
    { key: "cod",       label: "COD",          icon: <TbCashBanknote size={15} /> },
  ];

  return (
    <div className="ve-root">

      {/* Toast */}
      {toast && (
        <div className={`ve-toast ve-toast-${toast.type}`}>
          {toast.type === "success" ? <MdCheckCircle size={14} /> : <MdError size={14} />}
          {toast.msg}
        </div>
      )}

      {/* ── Hero Header ── */}
      <div className="ve-hero">
        <div className="ve-hero-inner">
          <div>
            <div className="ve-hero-title">{vendor.name || "My Store"}</div>
            <div className="ve-hero-sub">Earnings &amp; Wallet Dashboard</div>
          </div>
          <div className="ve-balance-pill">
            <RiMoneyDollarCircleLine size={16} />
            <span>Balance</span>
            <strong>₹ {fmt(wallet.availableBalance)}</strong>
          </div>
        </div>
      </div>

      {/* ── Floating Nav Card ── */}
      <div className="ve-nav-wrap">
        <div className="ve-nav-card">
          {NAV.map((n) => (
            <button
              key={n.key}
              className={`ve-nav-btn ${tab === n.key ? "ve-nav-active" : ""}`}
              onClick={() => setTab(n.key)}
            >
              {n.icon}
              <span className="ve-nav-label">{n.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Page Content ── */}
      <div className="ve-content">

        {/* ══════════ DASHBOARD ══════════ */}
        {tab === "dashboard" && (
          <>
            <div className="ve-grid-4" style={{ marginTop: 24 }}>
              {[
                {
                  label: "Total Earned",
                  value: wallet.totalEarned,
                  sub:   `${wallet.totalOrders || 0} orders delivered`,
                  orb:   "#3b82f6",
                },
                {
                  label:  "Available Balance",
                  value:  wallet.availableBalance,
                  sub:    "Ready to withdraw",
                  orb:    "#1e40af",
                  action: {
                    label: "Withdraw",
                    bg: "linear-gradient(135deg,#1e40af,#3b82f6)",
                    color: "#fff",
                    onClick: () => setShowWithdraw(true),
                  },
                },
                {
                  label:    "COD Due",
                  value:    wallet.codCommissionDue,
                  sub:      "Commission owed to platform",
                  orb:      "#f59e0b",
                  valColor: wallet.codCommissionDue > 0 ? "#d97706" : undefined,
                  action:   wallet.codCommissionDue > 0
                    ? { label: "Deposit Now", bg: "linear-gradient(135deg,#d97706,#f59e0b)", color: "#fff", onClick: () => setShowDeposit(true) }
                    : null,
                },
                {
                  label: "Total Withdrawn",
                  value: wallet.withdrawn,
                  sub:   "Paid to bank",
                  orb:   "#10b981",
                },
              ].map((c) => (
                <div key={c.label} className="ve-metric-card">
                  <div className="ve-mc-orb" style={{ background: c.orb }} />
                  <div className="ve-mc-label">{c.label}</div>
                  <div className="ve-mc-val" style={c.valColor ? { color: c.valColor } : {}}>
                    {fmtK(c.value)}
                  </div>
                  <div className="ve-mc-sub">{c.sub}</div>
                  {c.action && (
                    <button
                      className="ve-mc-action"
                      style={{ background: c.action.bg, color: c.action.color }}
                      onClick={c.action.onClick}
                    >
                      {c.action.label} →
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Quick Stats */}
            <div className="ve-stats-row">
              {[
                { label: "Today",      value: stats.today   },
                { label: "This Week",  value: stats.weekly  },
                { label: "This Month", value: stats.monthly },
              ].map((s) => (
                <div key={s.label} className="ve-stat-pill">
                  <div className="ve-stat-pill-icon">
                    <RiMoneyDollarCircleLine size={16} color="#fff" />
                  </div>
                  <div>
                    <div className="ve-stat-label">{s.label}</div>
                    <div className="ve-stat-val">₹ {fmt(s.value)}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Chart */}
            {graph.length > 0 && (
              <div className="ve-chart-card">
                <div className="ve-chart-card-header">
                  <div>
                    <div className="ve-chart-card-title">7-Day Earnings</div>
                    <div className="ve-chart-card-sub">Daily earnings after commission</div>
                  </div>
                  <div className="ve-chart-card-weekly">₹ {fmt(stats.weekly)}</div>
                </div>
                <ResponsiveContainer width="100%" height={180}>
                  <AreaChart data={graph} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="veBlueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: "#94a3b8", fontFamily: "'DM Sans',sans-serif" }}
                      axisLine={false} tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#94a3b8", fontFamily: "'DM Sans',sans-serif" }}
                      axisLine={false} tickLine={false}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    <Area
                      type="monotone" dataKey="amount"
                      stroke="#2563eb" strokeWidth={2.5}
                      fill="url(#veBlueGrad)"
                      dot={{ fill: "#2563eb", strokeWidth: 0, r: 3 }}
                      activeDot={{ r: 5, fill: "#1e40af" }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Breakdown */}
            <div className="ve-breakdown-card">
              <div className="ve-section-title"><TbReportMoney size={15} /> Earnings Breakdown</div>
              {[
                { iconBg: "#eff6ff", iconColor: "#2563eb", icon: <MdAccountBalanceWallet size={13} />, name: "Gross Order Value",            desc: "Total customer payments",       val: `+ ₹ ${fmt(wallet.grossTotal)}`,       cls: "ve-val-credit"  },
                { iconBg: "#fee2e2", iconColor: "#ef4444", icon: <MdError size={13} />,               name: `Commission (${commissionPct}%)`, desc: "Platform fee on online orders", val: `− ₹ ${fmt(wallet.totalCommission)}`,  cls: "ve-val-debit"   },
                { iconBg: "#fffbeb", iconColor: "#d97706", icon: <TbCashBanknote size={13} />,         name: "COD Commission Due",             desc: "Cash owed to platform",         val: `− ₹ ${fmt(wallet.codCommissionDue)}`, cls: "ve-val-orange"  },
                { iconBg: "#eff6ff", iconColor: "#3b82f6", icon: <RiTimeLine size={13} />,             name: "Processing Balance",             desc: "Clearing in 1–2 business days", val: `₹ ${fmt(wallet.processingBalance)}`,  cls: "ve-val-neutral" },
                { iconBg: "#ecfdf5", iconColor: "#059669", icon: <PiHandWithdrawLight size={13} />,    name: "Total Withdrawn",                desc: paymentMethod ? `→ ${paymentMethod.value}` : "Paid to bank", val: `− ₹ ${fmt(wallet.withdrawn)}`, cls: "ve-val-debit" },
              ].map((r) => (
                <div key={r.name} className="ve-brow">
                  <div className="ve-brow-left">
                    <div className="ve-brow-icon" style={{ background: r.iconBg, color: r.iconColor }}>{r.icon}</div>
                    <div>
                      <div className="ve-brow-name">{r.name}</div>
                      <div className="ve-brow-desc">{r.desc}</div>
                    </div>
                  </div>
                  <div className={`ve-brow-val ${r.cls}`}>{r.val}</div>
                </div>
              ))}
              <div className="ve-brow ve-brow-total">
                <div className="ve-brow-left">
                  <div className="ve-brow-icon" style={{ background: "#dbeafe", color: "#1e40af" }}>
                    <MdAccountBalanceWallet size={13} />
                  </div>
                  <div>
                    <div className="ve-brow-name" style={{ fontFamily: "'Sora',sans-serif", fontWeight: 700 }}>Available Balance</div>
                    <div className="ve-brow-desc">Ready to withdraw now</div>
                  </div>
                </div>
                <div className="ve-brow-val" style={{ fontSize: 18, color: "#1e40af" }}>₹ {fmt(wallet.availableBalance)}</div>
              </div>
            </div>
          </>
        )}

        {/* ══════════ ANALYTICS ══════════ */}
        {tab === "analytics" && (
          <div style={{ marginTop: 24 }}>
            <AnalyticsTab stats={stats} wallet={wallet} />
          </div>
        )}

        {/* ══════════ TRANSACTIONS ══════════ */}
        {tab === "history" && (
          <div className="ve-table-card" style={{ marginTop: 24 }}>
            <div className="ve-table-card-header">
              <div>
                <div className="ve-section-title" style={{ marginBottom: 2 }}>All Transactions</div>
                <div className="ve-table-record-count">{filteredTxns.length} records</div>
              </div>
              <div className="ve-table-card-actions">
                <select
                  className="ve-filter-select"
                  value={txnType}
                  onChange={(e) => setTxnType(e.target.value)}
                >
                  <option value="">All Types</option>
                  <option value="ONLINE_EARNING">Online Earnings</option>
                  <option value="COD_COMMISSION">COD Commission</option>
                  <option value="WITHDRAWAL">Withdrawals</option>
                  <option value="SETTLEMENT">COD Deposits</option>
                </select>
                <button className="ve-btn-icon" onClick={() => fetchData(true)}>
                  <MdRefresh size={14} />
                </button>
              </div>
            </div>

            {filteredTxns.length === 0 ? (
              <div className="ve-empty-state">
                <div className="ve-empty-icon">📋</div>
                <p>No transactions yet</p>
              </div>
            ) : (
              <div className="ve-table-scroll">
                <table className="ve-txn-table">
                  <thead>
                    <tr>
                      <th>Type</th><th>Reference</th><th>Credit</th>
                      <th>Debit</th><th>Balance</th><th>Status</th><th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTxns.map((t, i) => {
                      const meta = TYPE_CONFIG[t.type] || {
                        label: t.type,
                        icon:  <TbArrowsExchange size={12} />,
                        bg:    "#f1f5f9",
                        color: "#64748b",
                      };
                      const { date, time } = fmtDateTime(t.created_at);
                      return (
                        <tr key={t.id || i}>
                          <td>
                            <div className="ve-txn-type-cell">
                              <div className="ve-txn-type-icon" style={{ background: meta.bg, color: meta.color }}>{meta.icon}</div>
                              <span className="ve-txn-type-label">{meta.label}</span>
                            </div>
                          </td>
                          <td><span className="ve-txn-ref">{t.ref || `TXN-${t.id}`}</span></td>
                          <td className="ve-txn-credit">{Number(t.credit) > 0 ? `+₹ ${fmt(t.credit)}` : "—"}</td>
                          <td className="ve-txn-debit">{Number(t.debit)  > 0 ? `−₹ ${fmt(t.debit)}`  : "—"}</td>
                          <td className="ve-txn-balance">₹ {fmt(t.balance)}</td>
                          <td><StatusBadge status={t.status} /></td>
                          <td>
                            <div className="ve-txn-date-main">{date}</div>
                            <div className="ve-txn-date-time">{time}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ══════════ COD ══════════ */}
        {tab === "cod" && (
          <div style={{ marginTop: 24 }}>
            <div className="ve-cod-info-box">
              <strong>How COD Commission Works — </strong>
              When a customer pays cash, you collect the full amount. You keep{" "}
              <strong>{100 - commissionPct}%</strong> as your earning and must deposit the
              remaining <strong>{commissionPct}%</strong> commission back to the platform.
            </div>

            <div className="ve-grid-2">
              <div className="ve-metric-card">
                <div className="ve-mc-orb" style={{ background: "#f59e0b" }} />
                <div className="ve-mc-label">COD Commission Due</div>
                <div className="ve-mc-val" style={{ color: "#d97706" }}>₹ {fmt(wallet.codCommissionDue)}</div>
                <div className="ve-mc-sub">Pending deposit to platform</div>
                {wallet.codCommissionDue > 0 && (
                  <button
                    className="ve-mc-action"
                    style={{ background: "linear-gradient(135deg,#d97706,#f59e0b)", color: "#fff" }}
                    onClick={() => setShowDeposit(true)}
                  >
                    Deposit Now →
                  </button>
                )}
              </div>
              <div className="ve-metric-card">
                <div className="ve-mc-orb" style={{ background: "#10b981" }} />
                <div className="ve-mc-label">COD Commission Paid</div>
                <div className="ve-mc-val" style={{ color: "#059669" }}>
                  ₹ {fmt(transactions.filter((t) => t.type === "SETTLEMENT").reduce((s, t) => s + Number(t.debit), 0))}
                </div>
                <div className="ve-mc-sub">Total deposited to platform</div>
              </div>
            </div>

            {wallet.codCommissionDue > 0 && (
              <div className="ve-cod-deposit-banner">
                <div>
                  <div className="ve-cod-deposit-title">Deposit Commission to Admin</div>
                  <div className="ve-cod-deposit-sub">
                    ₹ {fmt(wallet.codCommissionDue)} pending — clear dues to keep your account in good standing
                  </div>
                </div>
                <button className="ve-btn-deposit" onClick={() => setShowDeposit(true)}>
                  <TbCashBanknote size={15} /> Deposit ₹ {fmt(wallet.codCommissionDue)}
                </button>
              </div>
            )}

            <div className="ve-table-card">
              <div className="ve-section-title">Pending COD Orders</div>
              {codPendingOrders.length === 0 ? (
                <div className="ve-empty-state">
                  <div className="ve-empty-icon">✅</div>
                  <p>All COD commissions are settled!</p>
                </div>
              ) : (
                <div className="ve-table-scroll">
                  <table className="ve-txn-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Order Amount</th>
                        <th>You Keep ({100 - (codPendingOrders[0]?.commission_percentage || commissionPct)}%)</th>
                        <th>You Owe ({codPendingOrders[0]?.commission_percentage || commissionPct}%)</th>
                        <th>Delivered On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {codPendingOrders.map((o) => {
                        const oid = o.orderId || o._id || o.id;
                        const { date } = fmtDateTime(o.delivered_at || o.created_at);
                        return (
                          <tr key={oid}>
                            <td><span className="ve-txn-ref">ORD-{oid}</span></td>
                            <td className="ve-txn-balance">₹ {fmt(o.total_amount)}</td>
                            <td className="ve-txn-credit">₹ {fmt(o.vendor_earning)}</td>
                            <td style={{ color: "#d97706", fontWeight: 700, fontFamily: "'Sora',sans-serif" }}>
                              ₹ {fmt(o.admin_commission)}
                            </td>
                            <td style={{ fontSize: 12, color: "#64748b" }}>{date}</td>
                          </tr>
                        );
                      })}
                      <tr style={{ background: "#f8fbff" }}>
                        <td colSpan={3} style={{ textAlign: "right", fontSize: 11, color: "#94a3b8", fontWeight: 600 }}>
                          Total Due
                        </td>
                        <td style={{ color: "#d97706", fontWeight: 700, fontFamily: "'Sora',sans-serif" }}>
                          ₹ {fmt(codPendingOrders.reduce((s, o) => s + Number(o.admin_commission), 0))}
                        </td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      </div>{/* /ve-content */}

      {/* ── Bottom Bar ── */}
      <div className="ve-bottom-bar">
        <div className="ve-bar-info">
          <div className="ve-bar-label">Available Balance</div>
          <div className="ve-bar-val">₹ {fmt(wallet.availableBalance)}</div>
          {wallet.codCommissionDue > 0 && (
            <div className="ve-bar-cod">COD due: ₹ {fmt(wallet.codCommissionDue)}</div>
          )}
        </div>
        <button className="ve-btn-icon" onClick={() => fetchData(true)} title="Refresh">
          <MdRefresh size={14} />
        </button>
        {wallet.codCommissionDue > 0 && (
          <button className="ve-btn-deposit" onClick={() => setShowDeposit(true)}>
            <TbCashBanknote size={15} /><span>Deposit</span>
          </button>
        )}
        <button className="ve-btn-withdraw" onClick={() => setShowWithdraw(true)}>
          <PiHandWithdrawLight size={15} /><span>Withdraw</span>
        </button>
      </div>

      {/* Modals — only render when explicitly opened */}
      {showWithdraw && (
        <WithdrawModal
          wallet={wallet}
          methods={paymentMethods}
          onClose={() => setShowWithdraw(false)}
          onSuccess={handleWithdrawSuccess}
        />
      )}
      {showDeposit && (
        <DepositModal
          wallet={wallet}
          onClose={() => setShowDeposit(false)}
          onSuccess={handleDepositSuccess}
        />
      )}

    </div>
  );
};

export default VendorEarnings;
