import { useState, useEffect } from "react";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { vendorApi }  from "../utils/api";
import { fmt, } from "../utils/utils";

/* ─────────────────────────────────────────────────────
   AnalyticsTab.jsx
   Vendor analytics — fetches its own data from API
───────────────────────────────────────────────────── */
const fmtK = (n) => {
  n = Number(n || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(1)}K`;
  return `₹${n}`;
};
const COLORS = ["#e85d04", "#1a1a2e", "#15803d", "#c2410c", "#4338ca"];

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "#1a1a2e", borderRadius: 10, padding: "8px 14px",
      fontSize: 12, color: "#fff",
    }}>
      <div style={{ color: "rgba(255,255,255,0.6)", marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700, fontSize: 14 }}>₹ {fmt(payload[0].value)}</div>
    </div>
  );
};

const AnalyticsTab = ({ stats, wallet }) => {
  const [period,   setPeriod]   = useState("daily");
  const [data,     setData]     = useState(null);
  const [loading,  setLoading]  = useState(true);

  /* ── Fetch analytics when period changes ── */
 useEffect(() => {
  let cancelled = false;

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      const res = await vendorApi.getAnalytics(period);
      if (!cancelled) setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      if (!cancelled) setLoading(false);
    }
  };

  loadAnalytics();

  return () => {
    cancelled = true;
  };
}, [period]);
const fmtGraphDate = (date) => {
  const d = new Date(date);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
};

  /* ── Format chart data ── */
  const chartData = (data?.chart || []).map((row) => ({
    label:  row.date ? fmtGraphDate(row.date) : (row.period || ""),
    amount: Number(row.amount),
  }));

  /* ── Meal breakdown for pie chart ── */
  const mealData = (data?.mealBreakdown || []).map((m) => ({
    name:   m.meal_time || "Unknown",
    value:  Number(m.orders),
    amount: Number(m.amount),
  }));

  /* ── Payment split ── */
  const paymentData = data?.paymentSplit || [];
  const totalOrders = paymentData.reduce((s, p) => s + Number(p.orders), 0);

  return (
    <>
      {/* ── Stat Cards ── */}
      <div className="grid-3">
        {[
          { label: "Today",      value: stats?.today,   accent: "#e85d04" },
          { label: "This Week",  value: stats?.weekly,  accent: "#1a1a2e" },
          { label: "This Month", value: stats?.monthly, accent: "#15803d" },
        ].map((s) => (
          <div key={s.label} className="metric-card">
            <div className="mc-accent" style={{ background: s.accent }} />
            <div className="mc-label">{s.label}</div>
            <div className="mc-val">{fmtK(s.value)}</div>
            <div className="mc-sub">₹ {fmt(s.value)}</div>
          </div>
        ))}
      </div>

      {/* ── Main Area/Bar Chart ── */}
      <div className="chart-card">
        <div className="chart-card-header">
          <div>
            <div className="chart-card-title">Earnings Overview</div>
            <div className="chart-card-sub">
              {period === "daily" ? "Last 30 days" : period === "weekly" ? "Last 12 weeks" : "Last 6 months"}
            </div>
          </div>
          <div className="period-btns">
            {["daily", "weekly", "monthly"].map((p) => (
              <button
                key={p}
                className={`pbtn ${period === p ? "active" : ""}`}
                onClick={() => setPeriod(p)}
              >
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="chart-loading">Loading chart…</div>
        ) : chartData.length > 0 ? (
          <div className="chart-wrap" style={{ height: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="earningsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor="#e85d04" stopOpacity={0.15} />
                    <stop offset="100%" stopColor="#e85d04" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="label" tick={{ fill: "#9ca3af", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtK} />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#e85d04"
                  strokeWidth={2}
                  fill="url(#earningsGrad)"
                  dot={{ fill: "#e85d04", r: 3, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#fff", stroke: "#e85d04", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">📊</div>
            <p>No data for this period</p>
          </div>
        )}
      </div>

      {/* ── Secondary Charts ── */}
      <div className="grid-2">
        {/* Meal type donut */}
        <div className="chart-card" style={{ marginBottom: 0 }}>
          <div className="chart-card-title" style={{ marginBottom: 12 }}>Orders by Meal Type</div>
          {mealData.length > 0 ? (
            <>
              <div className="chart-wrap" style={{ height: 150 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={mealData}
                      cx="50%" cy="50%"
                      innerRadius={40} outerRadius={60}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {mealData.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v, n, p) => [`${v} orders — ₹ ${fmt(p.payload.amount)}`, p.payload.name]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {mealData.map((m, i) => (
                  <div key={m.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ width: 10, height: 10, borderRadius: 2, background: COLORS[i % COLORS.length] }} />
                      <span style={{ color: "#6b7280" }}>{m.name}</span>
                    </div>
                    <span style={{ fontWeight: 600, color: "#374151" }}>{m.value} orders</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state"><p>No meal data</p></div>
          )}
        </div>

        {/* Revenue split bars */}
        <div className="chart-card" style={{ marginBottom: 0 }}>
          <div className="chart-card-title" style={{ marginBottom: 12 }}>Revenue Split</div>
          {[
            { label: "Your share (80%)", value: wallet?.totalEarned,      total: wallet?.grossTotal, color: "#e85d04" },
            { label: "Platform (20%)",   value: wallet?.totalCommission,  total: wallet?.grossTotal, color: "#1a1a2e" },
          ].map((r) => (
            <div key={r.label} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
                <span style={{ color: "#6b7280" }}>{r.label}</span>
                <strong>₹ {fmt(r.value)}</strong>
              </div>
              <div style={{ height: 7, borderRadius: 4, background: "#f3f4f6" }}>
                <div style={{
                  height: 7, borderRadius: 4, background: r.color,
                  width: r.total > 0 ? `${Math.min(100, Math.round((r.value / r.total) * 100))}%` : "0%",
                  transition: "width 0.4s ease",
                }} />
              </div>
            </div>
          ))}

          <div className="chart-card-title" style={{ marginBottom: 10, marginTop: 8, fontSize: 12 }}>
            Payment Methods
          </div>
          {paymentData.map((p) => (
            <div key={p.payment_method} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                <span style={{ color: "#6b7280" }}>{p.payment_method}</span>
                <span style={{ color: "#374151" }}>
                  {p.orders} orders — <strong>₹ {fmt(p.amount)}</strong>
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: "#f3f4f6" }}>
                <div style={{
                  height: 6, borderRadius: 3,
                  background: p.payment_method === "COD" ? "#c2410c" : "#1d4ed8",
                  width: totalOrders > 0 ? `${Math.round((p.orders / totalOrders) * 100)}%` : "0%",
                }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};

export default AnalyticsTab;
