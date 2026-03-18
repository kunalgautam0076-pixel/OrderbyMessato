import { useMemo } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";

/* NO CSS IMPORT — all styles are inline to guarantee rendering */

const fmt  = (v) => Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const fmtK = (v) => {
  const n = Number(v || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000)   return `₹${(n / 1000).toFixed(1)}K`;
  return `₹${fmt(n)}`;
};
const pct = (part, total) => (!total ? 0 : Math.round((part / total) * 100));

/* ── Shared style tokens ── */
const S = {
  card: {
    background: "#fff",
    borderRadius: 18,
    padding: "20px 22px",
    boxShadow: "0 2px 16px rgba(30,64,175,0.07)",
    border: "1px solid rgba(59,130,246,0.08)",
    marginBottom: 20,
  },
  cardTitle: {
    fontFamily: "'Sora',sans-serif",
    fontSize: 15, fontWeight: 700,
    color: "#1e293b", marginBottom: 3,
  },
  cardSub: {
    fontSize: 12, color: "#94a3b8", marginBottom: 18,
  },
  label: {
    fontSize: 10.5, fontWeight: 600,
    color: "#94a3b8", textTransform: "uppercase",
    letterSpacing: "0.5px",
  },
  num: {
    fontFamily: "'Sora',sans-serif",
    fontWeight: 800, lineHeight: 1.1,
  },
};

/* ── Custom bar tooltip ── */
const BarTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"#fff", border:"1px solid rgba(59,130,246,0.2)",
      borderRadius:10, padding:"8px 14px",
      boxShadow:"0 4px 20px rgba(37,99,235,0.12)",
      fontFamily:"'DM Sans',sans-serif" }}>
      <div style={{ fontSize:11, color:"#94a3b8", marginBottom:3 }}>{label}</div>
      <div style={{ fontSize:14, fontWeight:700, color:"#1e40af",
        fontFamily:"'Sora',sans-serif" }}>₹ {fmt(payload[0].value)}</div>
    </div>
  );
};

/* ── Progress bar ── */
const ProgressBar = ({ label, value, max, color }) => {
  const w = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display:"flex", justifyContent:"space-between",
        alignItems:"center", marginBottom: 6 }}>
        <span style={{ fontSize:12.5, fontWeight:600, color:"#475569" }}>{label}</span>
        <span style={{ fontSize:12.5, fontWeight:700, color:"#1e293b",
          fontFamily:"'Sora',sans-serif" }}>
          {fmtK(value)}{" "}
          <span style={{ fontSize:11, color:"#94a3b8", fontWeight:400 }}>({w}%)</span>
        </span>
      </div>
      <div style={{ height:8, borderRadius:20, background:"#f1f5f9", overflow:"hidden" }}>
        <div style={{ height:"100%", borderRadius:20,
          background: color, width: `${w}%`,
          transition:"width 0.8s cubic-bezier(0.22,1,0.36,1)" }} />
      </div>
    </div>
  );
};

/* ════════════════════════════════════
   MAIN COMPONENT
════════════════════════════════════ */
const AnalyticsTab = ({ stats = {}, wallet = {} }) => {

  const grossTotal      = Number(wallet.grossTotal       || 0);
  const totalCommission = Number(wallet.totalCommission  || 0);
  const codDue          = Number(wallet.codCommissionDue || 0);
  const withdrawn       = Number(wallet.withdrawn        || 0);
  const available       = Number(wallet.availableBalance || 0);
  const processing      = Number(wallet.processingBalance|| 0);
  const totalEarned     = Number(wallet.totalEarned      || 0);
  const totalOrders     = Number(wallet.totalOrders      || 0);
  const avgOrder        = totalOrders > 0 ? Math.round(totalEarned / totalOrders) : 0;

  const barData = useMemo(() => [
    { period: "Today",      amount: Number(stats.today   || 0) },
    { period: "This Week",  amount: Number(stats.weekly  || 0) },
    { period: "This Month", amount: Number(stats.monthly || 0) },
  ], [stats]);

  const pieData = useMemo(() => [
    { name: "Available",  value: available,       color: "#2563eb" },
    { name: "Processing", value: processing,      color: "#60a5fa" },
    { name: "Withdrawn",  value: withdrawn,       color: "#10b981" },
    { name: "COD Due",    value: codDue,          color: "#f59e0b" },
    { name: "Commission", value: totalCommission, color: "#ef4444" },
  ].filter(d => d.value > 0), [available, processing, withdrawn, codDue, totalCommission]);

  /* KPI config */
  const kpis = [
    { icon:"💰", label:"Total Earned",  value: fmtK(totalEarned),
      sub:`${totalOrders} orders delivered`,
      valColor:"#2563eb", stripColor:"linear-gradient(90deg,#2563eb,#60a5fa)", iconBg:"#eff6ff" },
    { icon:"📅", label:"This Month",    value: fmtK(stats.monthly),
      sub:"Net earnings this month",
      valColor:"#059669", stripColor:"#10b981", iconBg:"#f0fdf4" },
    { icon:"📆", label:"This Week",     value: fmtK(stats.weekly),
      sub:"Net earnings this week",
      valColor:"#7c3aed", stripColor:"#7c3aed", iconBg:"#f5f3ff" },
    { icon:"☀️", label:"Today",         value: fmtK(stats.today),
      sub:"Today's net earnings",
      valColor:"#d97706", stripColor:"#f59e0b", iconBg:"#fffbeb" },
  ];

  /* Summary tiles */
  const tiles = [
    { icon:"🛒", label:"Total Orders",    value: String(totalOrders),   color:"#2563eb" },
    { icon:"💵", label:"Avg Order Value", value: `₹${fmt(avgOrder)}`,  color:"#059669" },
    { icon:"🏦", label:"Processing",      value: fmtK(processing),      color:"#7c3aed" },
    { icon:"📊", label:"Commission Rate", value: grossTotal > 0 ? `${pct(totalCommission,grossTotal)}%` : "—", color:"#dc2626" },
    { icon:"✅", label:"Payout Ratio",    value: totalEarned > 0 ? `${pct(withdrawn,totalEarned)}%` : "—", color:"#0891b2" },
  ];

  /* Insights */
  const insights = [
    available > 0    && { icon:"💡", bg:"#eff6ff", border:"rgba(37,99,235,0.15)",  color:"#1e40af",
      text: `You have ${fmtK(available)} available to withdraw right now.` },
    processing > 0   && { icon:"⏳", bg:"#f5f3ff", border:"rgba(124,58,237,0.15)", color:"#5b21b6",
      text: `${fmtK(processing)} is processing — available in 1–2 business days.` },
    codDue > 0       && { icon:"⚠️", bg:"#fffbeb", border:"rgba(245,158,11,0.2)",  color:"#92400e",
      text: `You owe ${fmtK(codDue)} COD commission. Deposit soon to avoid account issues.` },
    totalOrders > 0  && { icon:"📊", bg:"#f0fdf4", border:"rgba(16,185,129,0.15)", color:"#065f46",
      text: `Your average order value is ₹${fmt(avgOrder)} across ${totalOrders} delivered orders.` },
    (grossTotal > 0 && totalCommission > 0) && { icon:"🔢", bg:"#ecfeff", border:"rgba(8,145,178,0.15)", color:"#164e63",
      text: `Platform took ${pct(totalCommission,grossTotal)}% commission (${fmtK(totalCommission)}) from gross earnings of ${fmtK(grossTotal)}.` },
  ].filter(Boolean);

  return (
    <div style={{ fontFamily:"'DM Sans',sans-serif", display:"flex",
      flexDirection:"column", gap: 0 }}>

      {/* ── KPI CARDS ── */}
      <div style={{ display:"grid",
        gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",
        gap:14, marginBottom:20 }}>
        {kpis.map(k => (
          <div key={k.label} style={{ background:"#fff", borderRadius:16,
            padding:"18px 18px 16px", border:"1px solid rgba(59,130,246,0.08)",
            boxShadow:"0 2px 12px rgba(30,64,175,0.06)",
            position:"relative", overflow:"hidden",
            transition:"transform 0.2s" }}
            onMouseEnter={e=>e.currentTarget.style.transform="translateY(-2px)"}
            onMouseLeave={e=>e.currentTarget.style.transform="translateY(0)"}>

            {/* top colour strip */}
            <div style={{ position:"absolute", top:0, left:0, right:0,
              height:3, borderRadius:"16px 16px 0 0",
              background: k.stripColor }} />

            <div style={{ display:"flex", alignItems:"flex-start", gap:12, marginTop:6 }}>
              <div style={{ width:40, height:40, borderRadius:11,
                background: k.iconBg, display:"flex",
                alignItems:"center", justifyContent:"center",
                fontSize:19, flexShrink:0 }}>{k.icon}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ ...S.label, marginBottom:5 }}>{k.label}</div>
                <div style={{ ...S.num, fontSize:"clamp(17px,2.5vw,23px)",
                  color: k.valColor }}>{k.value}</div>
                <div style={{ fontSize:11, color:"#94a3b8", marginTop:4 }}>{k.sub}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── CHARTS ROW ── */}
      <div style={{ display:"grid",
        gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",
        gap:18, marginBottom:20 }}>

        {/* Bar chart */}
        <div style={S.card}>
          <div style={S.cardTitle}>Earnings by Period</div>
          <div style={S.cardSub}>Today · Week · Month comparison</div>
          <ResponsiveContainer width="100%" height={190}>
            <BarChart data={barData} barSize={44}
              margin={{ top:4, right:4, left:-18, bottom:0 }}>
              <defs>
                <linearGradient id="anGradBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%"   stopColor="#2563eb" />
                  <stop offset="100%" stopColor="#60a5fa" />
                </linearGradient>
              </defs>
              <XAxis dataKey="period"
                tick={{ fontSize:11, fill:"#94a3b8",
                  fontFamily:"'DM Sans',sans-serif" }}
                axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize:11, fill:"#94a3b8",
                  fontFamily:"'DM Sans',sans-serif" }}
                axisLine={false} tickLine={false}
                tickFormatter={v=>v>=1000?`${(v/1000).toFixed(0)}K`:v} />
              <Tooltip content={<BarTip />}
                cursor={{ fill:"rgba(37,99,235,0.06)", radius:8 }} />
              <Bar dataKey="amount" fill="url(#anGradBar)" radius={[8,8,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie chart */}
        <div style={S.card}>
          <div style={S.cardTitle}>Wallet Breakdown</div>
          <div style={S.cardSub}>Where your money is</div>
          {pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={190}>
              <PieChart>
                <Pie data={pieData} cx="42%" cy="50%"
                  innerRadius={50} outerRadius={76}
                  paddingAngle={3} dataKey="value">
                  {pieData.map((d,i) => (
                    <Cell key={i} fill={d.color} stroke="none" />
                  ))}
                </Pie>
                <Legend layout="vertical" align="right" verticalAlign="middle"
                  iconType="circle" iconSize={8}
                  formatter={(value, entry) => (
                    <span style={{ fontSize:12, color:"#475569" }}>
                      {value}{" "}
                      <strong style={{ fontFamily:"'Sora',sans-serif",
                        color:"#1e293b", marginLeft:4 }}>
                        {fmtK(entry.payload.value)}
                      </strong>
                    </span>
                  )} />
                <Tooltip formatter={v=>[`₹ ${fmt(v)}`]}
                  contentStyle={{ borderRadius:10,
                    border:"1px solid #e2e8f0",
                    fontFamily:"'DM Sans',sans-serif", fontSize:13 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height:190, display:"flex", alignItems:"center",
              justifyContent:"center", color:"#94a3b8", fontSize:13 }}>
              No wallet data yet
            </div>
          )}
        </div>
      </div>

      {/* ── EARNINGS FLOW PROGRESS BARS ── */}
      <div style={{ ...S.card, marginBottom:20 }}>
        <div style={S.cardTitle}>Earnings Flow</div>
        <div style={S.cardSub}>How gross revenue is distributed</div>
        <ProgressBar label="Gross Order Value"           value={grossTotal}       max={grossTotal}  color="linear-gradient(90deg,#2563eb,#60a5fa)" />
        <ProgressBar label="Net Earned (after platform)" value={totalEarned}      max={grossTotal}  color="linear-gradient(90deg,#059669,#34d399)" />
        <ProgressBar label="Available Balance"           value={available}        max={totalEarned} color="linear-gradient(90deg,#1d4ed8,#3b82f6)" />
        <ProgressBar label="Total Withdrawn"             value={withdrawn}        max={totalEarned} color="linear-gradient(90deg,#10b981,#6ee7b7)" />
        <ProgressBar label="Platform Commission"         value={totalCommission}  max={grossTotal}  color="linear-gradient(90deg,#dc2626,#f87171)" />
        {codDue > 0 && (
          <ProgressBar label="COD Commission Due"        value={codDue}           max={totalEarned} color="linear-gradient(90deg,#d97706,#fbbf24)" />
        )}
      </div>

      {/* ── SUMMARY TILES ── */}
      <div style={{ display:"grid",
        gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",
        gap:12, marginBottom:20 }}>
        {tiles.map(t => (
          <div key={t.label} style={{ background:"#fff", borderRadius:14,
            padding:"16px 12px", border:"1px solid rgba(59,130,246,0.08)",
            boxShadow:"0 1px 8px rgba(30,64,175,0.05)",
            display:"flex", flexDirection:"column",
            alignItems:"center", gap:6, textAlign:"center",
            position:"relative", overflow:"hidden",
            transition:"transform 0.18s" }}
            onMouseEnter={e=>e.currentTarget.style.transform="translateY(-2px)"}
            onMouseLeave={e=>e.currentTarget.style.transform="translateY(0)"}>

            {/* top strip */}
            <div style={{ position:"absolute", top:0, left:0, right:0,
              height:3, background: t.color,
              borderRadius:"14px 14px 0 0" }} />

            <span style={{ fontSize:22, marginTop:4 }}>{t.icon}</span>
            <span style={{ ...S.num,
              fontSize:"clamp(16px,2vw,20px)", color: t.color }}>
              {t.value}
            </span>
            <span style={{ fontSize:10, color:"#94a3b8", fontWeight:600,
              textTransform:"uppercase", letterSpacing:"0.5px" }}>
              {t.label}
            </span>
          </div>
        ))}
      </div>

      {/* ── INSIGHTS ── */}
      <div style={S.card}>
        <div style={S.cardTitle}>Quick Insights</div>
        <div style={S.cardSub}>Based on your current data</div>
        <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
          {insights.length > 0 ? insights.map((item, i) => (
            <div key={i} style={{ display:"flex", alignItems:"flex-start",
              gap:11, padding:"12px 14px", borderRadius:12,
              background: item.bg,
              border: `1px solid ${item.border}` }}>
              <span style={{ fontSize:16, flexShrink:0, marginTop:1 }}>
                {item.icon}
              </span>
              <span style={{ fontSize:13, lineHeight:1.6,
                fontWeight:500, color: item.color }}>
                {item.text}
              </span>
            </div>
          )) : (
            <div style={{ textAlign:"center", padding:"36px 20px" }}>
              <div style={{ fontSize:40, marginBottom:12 }}>📊</div>
              <div style={{ fontSize:15, fontWeight:600,
                color:"#1e293b", marginBottom:6 }}>
                No earnings data yet
              </div>
              <div style={{ fontSize:13, color:"#94a3b8" }}>
                Analytics will appear once you start receiving orders
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default AnalyticsTab;
