import { useEffect, useState, useRef, useCallback } from "react";
import API from "../utils/api";
import "./VendorDashboardHome.css";
import {
  PieChart, Pie, Cell,
  BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid,
  ResponsiveContainer,
} from "recharts";

const PIE_COLORS = ["#3B5BDB","#748FFC","#91A7FF","#BAC8FF","#DBE4FF"];
const RV_CLASSES = ["rv1","rv2","rv3","rv4","rv5"];

/* ── Custom Tooltip ── */
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="vd-tt">
      {label && <p className="vd-tt-lbl">{label}</p>}
      {payload.filter(e => e.value != null).map((e,i) => (
        <p key={i} className="vd-tt-val">
          <span style={{color: e.color || "#748FFC"}}>●</span>&nbsp;
          {e.name === 'revenue' ? `₹ ${Number(e.value).toLocaleString()}` : `${e.value} orders`}
        </p>
      ))}
    </div>
  );
};

/* ── Revenue Chart — Fixed with ResizeObserver ── */
const RevenueChart = ({ data, theme }) => {
  const canvasRef = useRef(null);
  const tipRef    = useRef(null);
  const roRef     = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const tipEl  = tipRef.current;
    if (!canvas) return;

    const allMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const isDark    = theme === 'dark';
    const lineClr   = isDark ? '#5C7CFA' : '#2563EB';
    const dotBg     = isDark ? '#161B27' : '#FFFFFF';
    const gridClr   = isDark ? 'rgba(42,51,71,0.9)' : 'rgba(226,232,240,0.9)';
    const tickClr   = isDark ? '#4A5568' : '#94A3B8';
    // const emptyClr  = isDark ? 'rgba(92,124,250,0.15)' : 'rgba(59,91,219,0.10)';

    const realPts = data.filter(d => d.revenue != null && d.revenue > 0);

    let cleanupMove = null;

    function render(W) {
      if (!W || W <= 0) return;
      const H   = 280;
      const DPR = window.devicePixelRatio || 1;
      canvas.width        = W * DPR;
      canvas.height       = H * DPR;
      canvas.style.width  = W + 'px';
      canvas.style.height = H + 'px';

      const ctx = canvas.getContext('2d');
      ctx.scale(DPR, DPR);

      const PAD_L = 68, PAD_R = 20, PAD_T = 20, PAD_B = 40;
      const plotW = W - PAD_L - PAD_R;
      const plotH = H - PAD_T - PAD_B;

      const maxRev = realPts.length ? Math.max(...realPts.map(d => d.revenue), 1000) : 1000;
      const yMax   = Math.ceil(maxRev / 500) * 500 + 500;
      const yStep  = yMax <= 2000 ? 500 : yMax <= 5000 ? 1000 : 2000;
      const yTicks = [];
      for (let v = 0; v <= yMax; v += yStep) yTicks.push(v);

      const monthPts = allMonths.map((m, i) => {
        const d = data.find(r => r.month === m);
        return {
          x:       PAD_L + (i / (allMonths.length - 1)) * plotW,
          y:       d?.revenue != null && d.revenue > 0
                     ? PAD_T + plotH - (d.revenue / yMax) * plotH
                     : null,
          revenue: d?.revenue ?? null,
          month:   m,
        };
      });

      const drawn = monthPts.filter(p => p.y !== null);

      function draw(hovered) {
        ctx.clearRect(0, 0, W, H);

        // Grid + Y labels
        ctx.save();
        yTicks.forEach(v => {
          const y = PAD_T + plotH - (v / yMax) * plotH;
          ctx.beginPath(); ctx.moveTo(PAD_L, y); ctx.lineTo(PAD_L + plotW, y);
          ctx.strokeStyle = gridClr; ctx.lineWidth = 1;
          ctx.setLineDash([3,3]); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = tickClr;
          ctx.font = '500 11px Plus Jakarta Sans,sans-serif';
          ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
          ctx.fillText('₹' + v.toLocaleString(), PAD_L - 8, y);
        });
        // X labels
        ctx.fillStyle = tickClr; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        allMonths.forEach((m, i) => {
          ctx.fillText(m, PAD_L + (i / (allMonths.length - 1)) * plotW, H - PAD_B + 10);
        });
        ctx.restore();

        if (!drawn.length) {
          ctx.save();
          ctx.fillStyle = tickClr;
          ctx.font = '500 13px Plus Jakarta Sans,sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('No revenue data yet', PAD_L + plotW / 2, PAD_T + plotH / 2);
          ctx.restore();
          return;
        }

        // Area fill
        const grad = ctx.createLinearGradient(0, PAD_T, 0, PAD_T + plotH);
        grad.addColorStop(0,   isDark ? 'rgba(92,124,250,0.32)' : 'rgba(37,99,235,0.22)');
        grad.addColorStop(0.5, isDark ? 'rgba(92,124,250,0.10)' : 'rgba(37,99,235,0.06)');
        grad.addColorStop(1,   isDark ? 'rgba(92,124,250,0)'    : 'rgba(37,99,235,0)');

        ctx.save();
        ctx.beginPath();
        if (drawn.length === 1) {
          const p = drawn[0];
          ctx.moveTo(p.x - 20, PAD_T + plotH);
          ctx.lineTo(p.x, p.y);
          ctx.lineTo(p.x + 20, PAD_T + plotH);
          ctx.closePath();
        } else {
          ctx.moveTo(drawn[0].x, drawn[0].y);
          for (let i = 1; i < drawn.length; i++) {
            const cpx = (drawn[i-1].x + drawn[i].x) / 2;
            ctx.bezierCurveTo(cpx, drawn[i-1].y, cpx, drawn[i].y, drawn[i].x, drawn[i].y);
          }
          ctx.lineTo(drawn[drawn.length-1].x, PAD_T + plotH);
          ctx.lineTo(drawn[0].x, PAD_T + plotH);
          ctx.closePath();
        }
        ctx.fillStyle = grad; ctx.fill();
        ctx.restore();

        // Line
        ctx.save();
        ctx.beginPath();
        if (drawn.length === 1) {
          const p = drawn[0];
          ctx.moveTo(p.x - 20, PAD_T + plotH);
          ctx.lineTo(p.x, p.y);
          ctx.lineTo(p.x + 20, PAD_T + plotH);
        } else {
          ctx.moveTo(drawn[0].x, drawn[0].y);
          for (let i = 1; i < drawn.length; i++) {
            const cpx = (drawn[i-1].x + drawn[i].x) / 2;
            ctx.bezierCurveTo(cpx, drawn[i-1].y, cpx, drawn[i].y, drawn[i].x, drawn[i].y);
          }
        }
        ctx.strokeStyle = lineClr; ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round'; ctx.stroke();
        ctx.restore();

        // Dots
        drawn.forEach(p => {
          const isH = hovered && Math.abs(p.x - hovered.x) < 1;
          ctx.beginPath(); ctx.arc(p.x, p.y, isH ? 9 : 7, 0, Math.PI * 2);
          ctx.fillStyle = lineClr; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, isH ? 5.5 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = dotBg; ctx.fill();
        });
      }

      draw(null);

      // Hover
      if (cleanupMove) cleanupMove();
      const onMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        const mx   = (e.clientX ?? e.touches?.[0]?.clientX) - rect.left;
        const my   = (e.clientY ?? e.touches?.[0]?.clientY) - rect.top;
        const hit  = drawn.find(p => Math.hypot(mx - p.x, my - p.y) < 22);
        draw(hit || null);
        if (hit && tipEl) {
          tipEl.style.display = 'block';
          tipEl.innerHTML = `<span style="opacity:.6;font-size:11px">${hit.month}</span><br>₹ ${hit.revenue.toLocaleString()}`;
          let tx = hit.x + 16;
          if (tx + 140 > W) tx = hit.x - 150;
          tipEl.style.left = tx + 'px';
          tipEl.style.top  = (hit.y - 20) + 'px';
          canvas.style.cursor = 'pointer';
        } else if (tipEl) {
          tipEl.style.display = 'none';
          canvas.style.cursor = 'default';
        }
      };
      const onLeave = () => { if (tipEl) tipEl.style.display = 'none'; draw(null); };
      canvas.addEventListener('mousemove', onMove);
      canvas.addEventListener('mouseleave', onLeave);
      cleanupMove = () => {
        canvas.removeEventListener('mousemove', onMove);
        canvas.removeEventListener('mouseleave', onLeave);
      };
    }

    // ResizeObserver — fires whenever the container resizes (including first paint)
    if (roRef.current) roRef.current.disconnect();
    roRef.current = new ResizeObserver(entries => {
      const W = entries[0]?.contentRect?.width;
      if (W && W > 0) render(W);
    });
    roRef.current.observe(canvas.parentElement);

    // Also try immediately via rAF as a fallback
    requestAnimationFrame(() => {
      const W = canvas.parentElement?.offsetWidth;
      if (W && W > 0) render(W);
    });

    return () => {
      if (roRef.current) roRef.current.disconnect();
      if (cleanupMove) cleanupMove();
    };
  }, [data, theme]);

  return (
    <div style={{ width: '100%', height: 280, position: 'relative' }}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: 280, display: 'block' }}
      />
      <div
        ref={tipRef}
        style={{
          position: 'absolute', pointerEvents: 'none', display: 'none',
          background: theme === 'dark' ? '#1C2333' : '#0B1437',
          color: theme === 'dark' ? '#F0F4FF' : '#FFFFFF',
          borderRadius: 12, padding: '10px 14px', fontSize: 13,
          fontFamily: 'Plus Jakarta Sans,sans-serif', fontWeight: 600,
          boxShadow: '0 8px 28px rgba(0,0,0,.3)',
          border: '1px solid rgba(255,255,255,.08)', zIndex: 10, whiteSpace: 'nowrap',
        }}
      />
    </div>
  );
};

/* ── Review Slider ── */
const ReviewSlider = ({ reviews }) => {
  const [cur, setCur]   = useState(0);
  const timerRef        = useRef(null);
  const SPEED           = 5000;

  const perView  = 4;
  const maxSlide = Math.max(0, reviews.length - perView);
  const totalPages = Math.ceil(reviews.length / perView);

  const goTo = useCallback((n) => setCur(Math.max(0, Math.min(n, maxSlide))), [maxSlide]);

  const resetTimer = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setCur(prev => {
        const next = prev + perView;
        return next > maxSlide ? 0 : next;
      });
    }, SPEED);
  }, [maxSlide]);

  useEffect(() => { resetTimer(); return () => clearInterval(timerRef.current); }, [resetTimer]);

  const handleSlide = (dir) => { resetTimer(); goTo(cur + dir * perView); };

  return (
    <div>
      <div className="vd-slider-outer">
        <div
          className="vd-slider-track"
          style={{ transform: `translateX(calc(-${cur} * (100% / ${perView}) - ${cur} * 16px / ${perView}))` }}
        >
          {reviews.map((r, i) => (
            <div key={i} className={`vd-rcard ${RV_CLASSES[i % RV_CLASSES.length]}`}>
              <div className="vd-rinner">
                <div className="vd-stars">
                  {Array.from({length:5}).map((_,s) => (
                    <span key={s} style={{color: s < r.rating ? '#F59E0B' : 'var(--vd-border)', fontSize:15}}>★</span>
                  ))}
                  <span className="vd-rnum">{r.rating}.0</span>
                </div>
                <p className="vd-rtxt">{r.comment || 'No comment.'}</p>
                <div className="vd-ruser">
                  <span className="vd-avatar">{r.user_name?.[0]?.toUpperCase() ?? 'U'}</span>
                  <div>
                    <p className="vd-rname">{r.user_name}</p>
                    <p className="vd-rdate">Recent</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="vd-sfooter">
        <div className="vd-sdots">
          {Array.from({length: totalPages}).map((_,i) => (
            <span
              key={i}
              className={`vd-sdot ${Math.floor(cur/perView)===i ? 'on':''}`}
              onClick={() => { resetTimer(); goTo(i * perView); }}
            />
          ))}
        </div>
        <div className="vd-sarrows">
          <button className="vd-sarr" onClick={() => handleSlide(-1)}>&#8249;</button>
          <button className="vd-sarr" onClick={() => handleSlide(1)}>&#8250;</button>
        </div>
      </div>
    </div>
  );
};

/* ══════════════════════════════════════
   MAIN
══════════════════════════════════════ */
const VendorDashboardHome = () => {
  const [data, setData]   = useState(null);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState(() => localStorage.getItem("vd-theme") || "light");

  useEffect(() => {
    document.documentElement.setAttribute("data-vd-theme", theme);
    localStorage.setItem("vd-theme", theme);
  }, [theme]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    const role  = localStorage.getItem("role");
    
    if (!token || role !== "vendor") { 
      window.location.href = "/user-login"; 
      return; 
    }

    API.get("/vendor/dashboard")
      .then(res => {
        setData(res.data);
      })
      .catch((err) => {
        console.error("DASHBOARD ERROR:", err);
        if (err.response?.status === 403) {
          // If not approved, redirect to profile
          alert("Your profile is still pending approval. Redirecting to profile details.");
          window.location.href = "/vendor-dashboard/shop-profile";
        } else {
          setError(err.response?.data?.message || "Failed to load dashboard");
        }
      });
  }, []);

  if (error) return (
    <div className="vd-state">
      <div className="vd-serr">✕</div>
      <p>{error}</p>
    </div>
  );
  if (!data) return (
    <div className="vd-state">
      <div className="vd-spin" />
      <p>Loading…</p>
    </div>
  );

  const statusData = data.orderStatus
    ? Object.entries(data.orderStatus).map(([name,value]) => ({name,value})) : [];

  const timeData = data.ordersByTime
    ? Object.entries(data.ordersByTime).map(([time,orders]) => ({time,orders})) : [];

  const allMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  // Normalize any month format → short name (e.g. "January", "01", "2026-01", "jan", "Jan" → "Jan")
  const normalizeMonth = (raw) => {
    if (!raw) return null;
    const s = String(raw).trim();
    // Already short: "Jan", "Feb" etc.
    const short = allMonths.find(m => m.toLowerCase() === s.slice(0,3).toLowerCase());
    if (short) return short;
    // Full name: "January", "February" etc.
    const full = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const fi = full.findIndex(m => m.toLowerCase() === s.toLowerCase());
    if (fi !== -1) return allMonths[fi];
    // Numeric: "1","01","2026-01","2026-1" etc.
    const numMatch = s.match(/(\d{1,2})$/);
    if (numMatch) {
      const idx = parseInt(numMatch[1], 10) - 1;
      if (idx >= 0 && idx < 12) return allMonths[idx];
    }
    return null;
  };

  const revMap = {};
  (data.monthlyRevenue || []).forEach(r => {
    const key = normalizeMonth(r.month);
    if (key) revMap[key] = r.revenue;
  });
  const monthlyRevenue = allMonths.map(m => ({ month: m, revenue: revMap[m] ?? null }));

  const totalYTD = (data.monthlyRevenue||[]).reduce((s,r) => s + (r.revenue||0), 0);
  const avg = data.monthlyRevenue?.length ? Math.round(totalYTD / data.monthlyRevenue.length) : 0;

  return (
    <div className="vd-root" data-vd-theme={theme}>
      <div className="vd-page">

        {/* HEADER */}
        <header className="vd-header">
          <div>
            <h1 className="vd-title">Dashboard</h1>
            <p className="vd-sub">Business overview &amp; performance</p>
          </div>
          <div className="vd-hright">
            <span className="vd-live"><span className="vd-ldot"/>Live</span>
            <div className="vd-ttog">
              <button className={`vd-tbtn ${theme==='light'?'active':''}`} onClick={() => setTheme('light')}>☀️ Light</button>
              <button className={`vd-tbtn ${theme==='dark' ?'active':''}`} onClick={() => setTheme('dark')}>🌙 Dark</button>
            </div>
          </div>
        </header>

        {/* KPI */}
        <section className="vd-kpi-grid">
          {[
            {icon:'📦', lbl:'Total Orders', val:data.totalOrders??0, badge:'↑ 12%', bt:'up'},
            {icon:'✅', lbl:'Delivered',    val:data.delivered??0,   badge:'↑ 8%',  bt:'up'},
            {icon:'⏳', lbl:'Pending',       val:data.pending??0,     badge:'↓ 3%',  bt:'dn'},
          ].map((k,i) => (
            <div key={i} className="vd-kpi">
              <div className="vd-ktop">
                <div className="vd-kico">{k.icon}</div>
                <span className={`vd-kbadge vd-kb${k.bt}`}>{k.badge}</span>
              </div>
              <p className="vd-knum">{k.val}</p>
              <p className="vd-klbl">{k.lbl}</p>
            </div>
          ))}
          <div className="vd-kpi vd-kpi-hero">
            <div className="vd-ktop">
              <div className="vd-kico">💰</div>
              <span className="vd-kbadge vd-kbhero">↑ 21%</span>
            </div>
            <p className="vd-knum">₹ {data.revenue??0}</p>
            <p className="vd-klbl">Total Revenue</p>
          </div>
        </section>

        {/* CHART ROW */}
        <section className="vd-chart-row">
          {/* PIE */}
          <div className="vd-card">
            <div className="vd-chead">
              <span className="vd-ctitle">Order Status</span>
              <span className="vd-cpill">Breakdown</span>
            </div>
            {!statusData.length ? <p className="vd-nodata">No data</p> : (
              <>
                <div className="vd-pie-wrap">
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie
                        data={statusData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={65}
                        outerRadius={95}
                        paddingAngle={3}
                        startAngle={90}
                        endAngle={-270}
                      >
                        {statusData.map((_,i) => (
                          <Cell key={i} fill={PIE_COLORS[i%PIE_COLORS.length]} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="vd-pie-c">
                    <span className="vd-pie-n">{data.totalOrders??0}</span>
                    <span className="vd-pie-s">Total</span>
                  </div>
                </div>
                <div className="vd-legend">
                  {statusData.map((item,i) => (
                    <div key={i} className="vd-lrow">
                      <span className="vd-ldot2" style={{background: PIE_COLORS[i%PIE_COLORS.length]}} />
                      <span className="vd-lname">{item.name}</span>
                      <span className="vd-lcnt">{item.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* BAR */}
          <div className="vd-card">
            <div className="vd-chead">
              <span className="vd-ctitle">Orders by Date</span>
              <span className="vd-cpill">Daily</span>
            </div>
            {!timeData.length ? <p className="vd-nodata">No data</p> : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={timeData} barSize={26} margin={{top:10,right:10,left:-10,bottom:0}}>
                  <defs>
                    <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor={theme==='dark'?'#5C7CFA':'#4C6EF5'} stopOpacity={1}/>
                      <stop offset="100%" stopColor={theme==='dark'?'#3B5BDB':'#3B5BDB'} stopOpacity={0.85}/>
                    </linearGradient>
                    <linearGradient id="barGradHi" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#60A5FA" stopOpacity={1}/>
                      <stop offset="100%" stopColor="#2563EB" stopOpacity={1}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={theme==='dark'?'rgba(42,51,71,0.8)':'rgba(226,232,240,0.8)'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="time"
                    tick={{fill:theme==='dark'?'#4A5568':'#94A3B8', fontSize:11, fontFamily:'Plus Jakarta Sans'}}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{fill:theme==='dark'?'#4A5568':'#94A3B8', fontSize:11, fontFamily:'Plus Jakarta Sans'}}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{fill:theme==='dark'?'rgba(92,124,250,.08)':'rgba(59,91,219,.06)', radius:8}}
                  />
                  <Bar dataKey="orders" radius={[8,8,0,0]}>
                    {timeData.map((_,i) => (
                      <Cell key={i} fill={i===timeData.length-1 ? 'url(#barGradHi)' : 'url(#barGrad)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* REVENUE */}
        <div className="vd-card vd-full">
          <div className="vd-chead">
            <span className="vd-ctitle">Monthly Revenue</span>
            <span className="vd-cpill">2026 Trend</span>
          </div>
          <div className="vd-rev-stats">
            <div className="vd-rev-stat">
              <span className="vd-rv-val">₹ {data.revenue??0}</span>
              <span className="vd-rv-lbl">This Month</span>
              <span className="vd-rv-badge">↑ 21%</span>
            </div>
            <div className="vd-rv-div"/>
            <div className="vd-rev-stat">
              <span className="vd-rv-val">₹ {totalYTD.toLocaleString()}</span>
              <span className="vd-rv-lbl">Total YTD</span>
            </div>
            <div className="vd-rv-div"/>
            <div className="vd-rev-stat">
              <span className="vd-rv-val">₹ {avg.toLocaleString()}</span>
              <span className="vd-rv-lbl">Avg / Month</span>
            </div>
          </div>
          <RevenueChart data={monthlyRevenue} theme={theme} />
        </div>

        {/* REVIEWS */}
        <div className="vd-card vd-full">
          <div className="vd-chead">
            <span className="vd-ctitle">Latest Reviews</span>
            <span className="vd-cpill">{data.reviews?.length??0} reviews</span>
          </div>
          {data.reviews?.length > 0
            ? <ReviewSlider reviews={data.reviews}/>
            : <p className="vd-nodata">No reviews yet</p>}
        </div>

      </div>
    </div>
  );
};

export default VendorDashboardHome;
