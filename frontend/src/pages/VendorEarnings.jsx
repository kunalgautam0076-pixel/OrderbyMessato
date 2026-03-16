import { useEffect, useState, useCallback } from "react";
import { MdCheckCircle, MdError, MdAccountBalanceWallet, MdRefresh, MdLock } from "react-icons/md";
import { RiTimeLine, RiMoneyDollarCircleLine } from "react-icons/ri";
import { TbPackage, TbTag, TbCashBanknote, TbArrowsExchange, TbReportMoney } from "react-icons/tb";
import { PiHandWithdrawLight } from "react-icons/pi";

import WithdrawModal  from "../components/WithdrawalModel"
import DepositModal   from "../components/DepositeModel";
import AnalyticsTab   from "../components/Analytics";
import { vendorApi }  from "../utils/api";
import { fmt, fmtK, fmtDateTime, fmtGraphDate } from "../utils/utils";
import "./VendorEarning.css";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid
} from "recharts";

/* ─────────────────────────────────────────────────────
   VendorEarnings.jsx  –  Main vendor earning panel page
   Route: /vendor/earnings
───────────────────────────────────────────────────── */

/* Transaction type display config */
const TYPE_CONFIG = {
  ONLINE_EARNING: { label: "Online Earning", icon: <TbPackage size={13} />,          bg: "#dcfce7", color: "#15803d" },
  COD_COMMISSION: { label: "COD Commission", icon: <TbTag size={13} />,              bg: "#ffedd5", color: "#c2410c" },
  WITHDRAWAL:     { label: "Withdrawal",     icon: <PiHandWithdrawLight size={13} />, bg: "#dbeafe", color: "#1d4ed8" },
  SETTLEMENT:     { label: "COD Deposit",    icon: <TbCashBanknote size={13} />,     bg: "#dcfce7", color: "#15803d" },
};

/* Status badge */
const StatusBadge = ({ status = "" }) => {
  const s   = status.toLowerCase();
  const cls = s === "completed" ? "status-completed" : s === "processing" ? "status-processing" : "status-pending";
  return (
    <span className={`status-badge ${cls}`}>
      {s === "completed"   && <MdCheckCircle size={9} />}
      {s === "processing"  && <RiTimeLine size={9} />}
      {s === "pending"     && <RiTimeLine size={9} />}
      {status}
    </span>
  );
};

/* ═══════════════════════════════════════════════════ */
const VendorEarnings = () => {
  const [data,         setData]         = useState(null);
  const [tab,          setTab]          = useState("dashboard");
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [showDeposit,  setShowDeposit]  = useState(false);
  const [loading,      setLoading]      = useState(true);
  const [toast,        setToast]        = useState(null);
  const [txnType,      setTxnType]      = useState("");

  const fire = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3800);
  };

  /* ── Fetch panel data ── */
  const fetchData = useCallback((silent = false) => {
    let cancelled = false;
    (async () => {
      try {
        if (!silent) setLoading(true);
        const json = await vendorApi.getPanel();
        /* Format graph dates */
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

  /* ── Optimistic updates after modal actions ── */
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

  /* ── Loading / Error ── */
  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loader" />
        <p>Loading earnings panel…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="loading-screen">
        <MdError size={28} color="#b91c1c" />
        <p>Could not load data.</p>
        <button className="btn-outline-sm" onClick={() => fetchData()}>
          <MdRefresh size={14} /> Retry
        </button>
      </div>
    );
  }

  const { vendor = {}, wallet = {}, stats = {}, graph = [], transactions = [], codPendingOrders = [], paymentMethod } = data;

  const paymentMethods = paymentMethod ? [paymentMethod] : [];

  const NAV = [
    { key: "dashboard", label: "Dashboard"    },
    { key: "analytics", label: "Analytics"    },
    { key: "history",   label: "Transactions" },
    { key: "cod",       label: "COD"          },
  ];

  /* ── Filter transactions ── */
  const filteredTxns = txnType
    ? transactions.filter((t) => t.type === txnType)
    : transactions;

  return (
    <div className="ve-root">

      {/* Toast */}
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === "success" ? <MdCheckCircle size={14} /> : <MdError size={14} />}
          {toast.msg}
        </div>
      )}

      {/* ── Top Nav ── */}
      <nav className="ve-topbar">
        <div className="ve-brand">
          <div className="ve-brand-icon">
            <svg viewBox="0 0 24 24" fill="#fff" width="16" height="16">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/>
            </svg>
          </div>
          <div>
            <div className="ve-brand-name">{vendor.name || "My Store"}</div>
            <div className="ve-brand-sub">Vendor Panel</div>
          </div>
        </div>

        <div className="ve-nav-tabs">
          {NAV.map((n) => (
            <button
              key={n.key}
              className={`ve-nav-tab ${tab === n.key ? "active" : ""}`}
              onClick={() => setTab(n.key)}
            >
              {n.label}
            </button>
          ))}
        </div>

        <div className="ve-topbar-right">
          <div className="ve-balance-chip">
            Balance: <strong>₹ {fmt(wallet.availableBalance)}</strong>
          </div>
        </div>
      </nav>

      {/* ── Page Content ── */}
      <div className="ve-main">

        {/* ══════════ DASHBOARD ══════════ */}
        {tab === "dashboard" && (
          <>
            {/* 4 Metric Cards */}
            <div className="grid-4">
              {[
                {
                  label: "Total Earned",      value: wallet.totalEarned,
                  sub: `${wallet.totalOrders || 0} delivered orders`,
                  accent: "#e85d04",
                },
                {
                  label: "Available Balance", value: wallet.availableBalance,
                  sub: "Ready to withdraw",
                  accent: "#1d4ed8",
                  badge: "Withdraw →", badgeStyle: { background: "#dbeafe", color: "#1d4ed8" },
                  onBadge: () => setShowWithdraw(true),
                },
                {
                  label: "COD Commission Due", value: wallet.codCommissionDue,
                  sub: "20% owed to platform",
                  accent: "#c2410c", valueColor: wallet.codCommissionDue > 0 ? "#c2410c" : undefined,
                  badge: wallet.codCommissionDue > 0 ? "Deposit →" : null,
                  badgeStyle: { background: "#ffedd5", color: "#c2410c" },
                  onBadge: () => setShowDeposit(true),
                },
                {
                  label: "Total Withdrawn",   value: wallet.withdrawn,
                  sub: "Paid to bank account",
                  accent: "#15803d",
                },
              ].map((c) => (
                <div key={c.label} className="metric-card">
                  <div className="mc-accent" style={{ background: c.accent }} />
                  <div className="mc-label">{c.label}</div>
                  <div className="mc-val" style={c.valueColor ? { color: c.valueColor } : {}}>
                    {fmtK(c.value)}
                  </div>
                  <div className="mc-sub">{c.sub}</div>
                  {c.badge && (
                    <div className="mc-badge" style={c.badgeStyle} onClick={c.onBadge}>
                      {c.badge}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Quick stats */}
            <div className="quick-row">
              {[
                { label: "Today",      value: stats.today,   iconBg: "#dbeafe", iconColor: "#1d4ed8" },
                { label: "This Week",  value: stats.weekly,  iconBg: "#e0e7ff", iconColor: "#4338ca" },
                { label: "This Month", value: stats.monthly, iconBg: "#dcfce7", iconColor: "#15803d" },
              ].map((s) => (
                <div key={s.label} className="qcard">
                  <div style={{ width: 34, height: 34, borderRadius: "50%", background: s.iconBg, color: s.iconColor, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <RiMoneyDollarCircleLine size={16} />
                  </div>
                  <div>
                    <div className="qcard-label">{s.label}</div>
                    <div className="qcard-val">₹ {fmt(s.value)}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* 7-day chart */}
            {graph.length > 0 && (
              <div className="chart-card">
                <div className="chart-card-header">
                  <div>
                    <div className="chart-card-title">7-Day Earnings Trend</div>
                    <div className="chart-card-sub">Daily earnings after commission</div>
                  </div>
                  <span style={{ fontSize: 11, color: "#9ca3af" }}>
                    ₹ {fmt(stats.weekly)} this week
                  </span>
                </div>
                <div className="chart-wrap" style={{ height: 200 }}>
  <ResponsiveContainer width="100%" height="100%">
    <AreaChart data={graph}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="date" />
      <YAxis />
      <Tooltip />
      <Area
        type="monotone"
        dataKey="amount"
        stroke="#e85d04"
        fill="#f97316"
        fillOpacity={0.2}
      />
    </AreaChart>
  </ResponsiveContainer>
</div>
              </div>
            )}

            {/* Full breakdown */}
            <div className="breakdown-card">
              <div className="section-title"><TbReportMoney size={15} /> Full Earnings Breakdown</div>
              {[
                { icon: <MdAccountBalanceWallet size={13} />, iconBg: "#dbeafe",  iconColor: "#1d4ed8", name: "Gross Order Value",          desc: "Total customer payments received",          val: `+ ₹ ${fmt(wallet.grossTotal)}`,       cls: "val-credit"  },
                { icon: <MdLock size={13} />,                iconBg: "#fee2e2",  iconColor: "#b91c1c", name: `Platform Commission (${data?.commissionPct || 10}%)`, desc: "Auto-deducted on online orders",           val: `− ₹ ${fmt(wallet.totalCommission)}`,  cls: "val-debit"   },
                { icon: <TbCashBanknote size={13} />,        iconBg: "#ffedd5",  iconColor: "#c2410c", name: "COD Commission Due",           desc: "Cash to hand over to platform",             val: `− ₹ ${fmt(wallet.codCommissionDue)}`, cls: "val-orange"  },
                { icon: <RiTimeLine size={13} />,            iconBg: "#e0e7ff",  iconColor: "#4338ca", name: "Processing Balance",           desc: "Clearing in 1–2 business days",             val: `₹ ${fmt(wallet.processingBalance)}`,  cls: "val-neutral" },
                { icon: <PiHandWithdrawLight size={13} />,   iconBg: "#dcfce7",  iconColor: "#15803d", name: "Total Withdrawn",              desc: paymentMethod ? `Paid to ${paymentMethod.value}` : "Paid to bank", val: `− ₹ ${fmt(wallet.withdrawn)}`,        cls: "val-debit"   },
              ].map((r) => (
                <div key={r.name} className="brow">
                  <div className="brow-left">
                    <div className="brow-icon" style={{ background: r.iconBg, color: r.iconColor }}>{r.icon}</div>
                    <div>
                      <div className="brow-name">{r.name}</div>
                      <div className="brow-desc">{r.desc}</div>
                    </div>
                  </div>
                  <div className={`brow-val ${r.cls}`}>{r.val}</div>
                </div>
              ))}
              {/* Total row */}
              <div className="brow brow-total">
                <div className="brow-left">
                  <div className="brow-icon" style={{ background: "#fff7ed", color: "#c2410c" }}>
                    <MdAccountBalanceWallet size={13} />
                  </div>
                  <div>
                    <div className="brow-name" style={{ fontWeight: 700, fontSize: 14 }}>Available Balance</div>
                    <div className="brow-desc">Ready to withdraw now</div>
                  </div>
                </div>
                <div className="brow-val" style={{ fontSize: 16, color: "#e85d04", fontWeight: 700 }}>
                  ₹ {fmt(wallet.availableBalance)}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ══════════ ANALYTICS ══════════ */}
        {tab === "analytics" && (
          <AnalyticsTab stats={stats} wallet={wallet} />
        )}

        {/* ══════════ HISTORY ══════════ */}
        {tab === "history" && (
          <div className="table-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div>
                <div className="section-title" style={{ margin: 0 }}>All Transactions</div>
                <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 2 }}>{filteredTxns.length} records</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <select
                  className="filter-select"
                  value={txnType}
                  onChange={(e) => setTxnType(e.target.value)}
                >
                  <option value="">All Types</option>
                  <option value="ONLINE_EARNING">Online Earnings</option>
                  <option value="COD_COMMISSION">COD Commission</option>
                  <option value="WITHDRAWAL">Withdrawals</option>
                  <option value="SETTLEMENT">COD Deposits</option>
                </select>
                <button className="btn-outline-sm" onClick={() => fetchData(true)}>
                  <MdRefresh size={13} />
                </button>
              </div>
            </div>

            {filteredTxns.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📋</div>
                <p>No transactions yet</p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="txn-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Reference</th>
                      <th>Credit</th>
                      <th>Debit</th>
                      <th>Balance</th>
                      <th>Status</th>
                      <th>Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTxns.map((t, i) => {
                      const meta = TYPE_CONFIG[t.type] || { label: t.type, icon: <TbArrowsExchange size={13} />, bg: "#f3f4f6", color: "#6b7280" };
                      const { date, time } = fmtDateTime(t.created_at);
                      return (
                        <tr key={t.id || i}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div style={{ width: 28, height: 28, borderRadius: 7, background: meta.bg, color: meta.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                {meta.icon}
                              </div>
                              <span style={{ fontSize: 12 }}>{meta.label}</span>
                            </div>
                          </td>
                          <td><span className="txn-ref">{t.ref || `TXN-${t.id}`}</span></td>
                          <td className="txn-credit">{Number(t.credit) > 0 ? `+ ₹ ${fmt(t.credit)}` : "—"}</td>
                          <td className="txn-debit">{Number(t.debit)  > 0 ? `− ₹ ${fmt(t.debit)}`  : "—"}</td>
                          <td style={{ fontSize: 12, fontWeight: 500 }}>₹ {fmt(t.balance)}</td>
                          <td><StatusBadge status={t.status} /></td>
                          <td>
                            <div style={{ fontSize: 12 }}>{date}</div>
                            <div style={{ fontSize: 10, color: "#9ca3af" }}>{time}</div>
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
          <>
            <div className="cod-info-box">
              <strong>How COD Commission Works</strong>
              When a customer pays cash on delivery, you collect the full amount physically.
              You keep <strong>80%</strong> as your earning. The remaining commission is the
              platform fee — you must deposit this back to admin to clear your due balance.
            </div>

            <div className="grid-2">
              <div className="metric-card">
                <div className="mc-accent" style={{ background: "#c2410c" }} />
                <div className="mc-label">COD Commission Due</div>
                <div className="mc-val" style={{ color: "#c2410c" }}>₹ {fmt(wallet.codCommissionDue)}</div>
                <div className="mc-sub">Pending deposit to platform</div>
              </div>
              <div className="metric-card">
                <div className="mc-accent" style={{ background: "#15803d" }} />
                <div className="mc-label">COD Commission Paid</div>
                <div className="mc-val" style={{ color: "#15803d" }}>
                  ₹ {fmt(transactions.filter(t => t.type === "SETTLEMENT").reduce((s, t) => s + Number(t.debit), 0))}
                </div>
                <div className="mc-sub">Total deposited to platform</div>
              </div>
            </div>

            {/* Pending COD orders */}
            <div className="table-card">
              <div className="section-title">Pending COD Orders (Commission Due)</div>
              {codPendingOrders.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">✅</div>
                  <p>All COD commissions are settled!</p>
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="txn-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Order Amount</th>
                        <th>You Keep ({100 - (codPendingOrders[0]?.commission_percentage || 10)}%)</th>
                        <th>You Owe ({codPendingOrders[0]?.commission_percentage || 10}%)</th>
                        <th>Delivered On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {codPendingOrders.map((o) => {
                        const { date } = fmtDateTime(o.delivered_at || o.created_at);
                        return (
                          <tr key={o.orderId}>
                            <td><span className="txn-ref">ORD-{o.orderId}</span></td>
                            <td>₹ {fmt(o.total_amount)}</td>
                            <td className="txn-credit">₹ {fmt(o.vendor_earning)}</td>
                            <td style={{ color: "#c2410c", fontWeight: 600 }}>₹ {fmt(o.admin_commission)}</td>
                            <td style={{ fontSize: 12, color: "#6b7280" }}>{date}</td>
                          </tr>
                        );
                      })}
                      <tr style={{ background: "#f9fafb" }}>
                        <td colSpan={3} style={{ textAlign: "right", fontSize: 11, color: "#9ca3af" }}>Total Due</td>
                        <td style={{ color: "#c2410c", fontWeight: 700 }}>
                          ₹ {fmt(codPendingOrders.reduce((s, o) => s + Number(o.admin_commission), 0))}
                        </td>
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

      {/* ── Sticky Bottom Action Bar ── */}
      <div className="bottom-action-bar">
        <div className="bar-balance">
          <div className="bar-balance-label">Available Balance</div>
          <div className="bar-balance-val">₹ {fmt(wallet.availableBalance)}</div>
          {wallet.codCommissionDue > 0 && (
            <div className="bar-balance-sub">
              COD due: <span>₹ {fmt(wallet.codCommissionDue)}</span>
            </div>
          )}
        </div>

        <button className="btn-outline-sm" onClick={() => fetchData(true)} title="Refresh">
          <MdRefresh size={14} />
        </button>

        {wallet.codCommissionDue > 0 && (
          <button className="btn-deposit" onClick={() => setShowDeposit(true)}>
            <TbCashBanknote size={15} /> Deposit COD
          </button>
        )}

        <button className="btn-withdraw" onClick={() => setShowWithdraw(true)}>
          <PiHandWithdrawLight size={15} /> Withdraw
        </button>
      </div>

      {/* Modals */}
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
