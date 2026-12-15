import { useState, useEffect, useCallback, useRef } from "react";
import API from "../utils/api";
import "./VendorMenupage.css";

/* ══════════════════════════════════════════════════
   DATE FIX — THE ROOT CAUSE:
   new Date("2026-03-21") parses as UTC midnight,
   which in IST (UTC+5:30) becomes Mar 20 at 18:30.
   So .toISOString().split("T")[0] returns "2026-03-20".
   
   FIX: Always append "T00:00:00" (no Z) when parsing
   a plain date string so it's treated as LOCAL time.
══════════════════════════════════════════════════ */

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

// Safe parse: ALWAYS treat "YYYY-MM-DD" as local, not UTC
const normDate = (raw) => {
  if (!raw) return "";
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (typeof raw === "string") {
    const part = raw.split("T")[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return part;
  }
  // Date object — extract local parts
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

// KEY FIX: append "T00:00:00" (local) NOT "T00:00:00Z" (UTC)
const localDate = (dateStr) => new Date(dateStr + "T00:00:00");

const fmtDate = (d) => {
  const nd = normDate(d);
  if (!nd) return "—";
  return localDate(nd).toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" });
};
const fmtDateShort = (d) => {
  const nd = normDate(d);
  if (!nd) return "";
  return localDate(nd).toLocaleDateString("en-IN", { day:"2-digit", month:"short" });
};

// All comparisons use plain YYYY-MM-DD strings — no Date objects needed
const isPast   = (d) => { const nd = normDate(d); return !!nd && nd < todayStr(); };
const isToday  = (d) => normDate(d) === todayStr();
const isFuture = (d) => { const nd = normDate(d); return !!nd && nd > todayStr(); };
const isLocked = (d) => { const nd = normDate(d); return !!nd && nd <= todayStr(); };

const parseImages = (raw) => {
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : [p].filter(Boolean); }
  catch { return raw ? [raw] : []; }
};

const getWeekDates = (offset = 0) => {
  const now = new Date();
  const dow = now.getDay();
  const diff = now.getDate() - dow + (dow === 0 ? -6 : 1) + offset * 7;
  const mon = new Date(now);
  mon.setDate(diff);
  mon.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    // Use local parts — NOT toISOString which is UTC
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
};

const WEEK_DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const FULL_DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const MONTHS    = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const MEAL_META = {
  Breakfast: { icon:"🌅", color:"#d97706", bg:"#fef3c7" },
  Lunch:     { icon:"☀️", color:"#059669", bg:"#d1fae5" },
  Dinner:    { icon:"🌙", color:"#4f46e5", bg:"#e0e7ff" },
};
const SCOPE_META = {
  Daily:   { color:"#2563eb", bg:"#dbeafe" },
  Weekly:  { color:"#7c3aed", bg:"#ede9fe" },
  Monthly: { color:"#0891b2", bg:"#cffafe" },
};

/* ══════════════════════════════════════════════
   TIFFIN COMPONENTS — items within a menu
══════════════════════════════════════════════ */

// Preset tiffin items for quick add
const TIFFIN_PRESETS = {
  roti:   ["Roti","Chapati","Paratha","Puri","Bhakri","Thepla","Phulka"],
  rice:   ["Steamed Rice","Jeera Rice","Dal Khichdi","Pulao","Biryani","Curd Rice","Fried Rice"],
  dal:    ["Dal Tadka","Dal Makhani","Chana Dal","Moong Dal","Masoor Dal","Rajma","Chole"],
  sabji:  ["Aloo Sabji","Paneer Butter Masala","Bhindi Fry","Mix Veg","Palak Paneer","Gobi Aloo","Baingan Bharta","Matar Paneer","Aloo Gobi","Sev Tamatar","Methi Sabji","Karela","Tinda","Lauki","Ridgegourd"],
  extras: ["Raita","Salad","Papad","Pickle","Buttermilk","Kheer","Gulab Jamun","Halwa","Curd"],
};

const TIFFIN_CATEGORIES = [
  { key:"roti",   label:"Roti/Bread", icon:"🫓", color:"#d97706", bg:"#fef3c7" },
  { key:"rice",   label:"Rice/Grain", icon:"🍚", color:"#059669", bg:"#d1fae5" },
  { key:"dal",    label:"Dal/Curry",  icon:"🍲", color:"#dc2626", bg:"#fee2e2" },
  { key:"sabji",  label:"Sabji",      icon:"🥘", color:"#7c3aed", bg:"#ede9fe" },
  { key:"extras", label:"Extras",     icon:"🥗", color:"#0891b2", bg:"#cffafe" },
];

const EMPTY_TIFFIN_ITEM = { category: "", name: "", customName: "", qty: "1", unit: "piece" };

// Mini tiffin item editor used inside the modal
function TiffinBuilder({ items, onChange }) {
  const addItem = (cat = "") => {
    // eslint-disable-next-line react-hooks/purity
    onChange([...items, { ...EMPTY_TIFFIN_ITEM, category: cat, id: Date.now() }]);
  };
  const updateItem = (idx, patch) => {
    const upd = items.map((it, i) => i === idx ? { ...it, ...patch } : it);
    onChange(upd);
  };
  const removeItem = (idx) => onChange(items.filter((_, i) => i !== idx));

  return (
    <div className="tb-wrap">
      <div className="tb-cats">
        {TIFFIN_CATEGORIES.map(cat => (
          <button
            key={cat.key}
            className="tb-cat-btn"
            style={{ background: cat.bg, color: cat.color, borderColor: cat.color }}
            onClick={() => addItem(cat.key)}
            type="button"
          >
            {cat.icon} + {cat.label}
          </button>
        ))}
      </div>

      {items.length === 0 && (
        <div className="tb-empty">Click a category above to add tiffin items</div>
      )}

      <div className="tb-list">
        {items.map((item, idx) => {
          const catMeta = TIFFIN_CATEGORIES.find(c => c.key === item.category);
          const presets = TIFFIN_PRESETS[item.category] || [];
          return (
            <div key={item.id || idx} className="tb-item" style={{ borderLeftColor: catMeta?.color || "#ccc" }}>
              <div className="tb-item-head">
                <span className="tb-cat-badge" style={{ background: catMeta?.bg, color: catMeta?.color }}>
                  {catMeta?.icon} {catMeta?.label}
                </span>
                <button className="tb-rm" onClick={() => removeItem(idx)} type="button">✕</button>
              </div>

              {/* preset quick-select */}
              <div className="tb-presets">
                {presets.map(p => (
                  <button
                    key={p}
                    type="button"
                    className={`tb-preset${item.name === p ? " tb-preset-on" : ""}`}
                    onClick={() => updateItem(idx, { name: p, customName: "" })}
                  >{p}</button>
                ))}
              </div>

              {/* custom name */}
              <input
                className="tb-custom-input"
                placeholder="Or type custom name…"
                value={item.customName || ""}
                onChange={e => updateItem(idx, { customName: e.target.value, name: e.target.value ? "" : item.name })}
              />

              {/* qty + unit */}
              <div className="tb-qty-row">
                <input
                  className="tb-qty-input"
                  type="number" min="1" placeholder="Qty"
                  value={item.qty}
                  onChange={e => updateItem(idx, { qty: e.target.value })}
                />
                <select
                  className="tb-unit-select"
                  value={item.unit}
                  onChange={e => updateItem(idx, { unit: e.target.value })}
                >
                  {["piece","serving","bowl","plate","full","half","cup","100g"].map(u => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* serialise tiffin items to a readable string for display on card */
const tiffinSummary = (items) => {
  if (!items || items.length === 0) return null;
  const groups = {};
  items.forEach(it => {
    const nm = it.customName || it.name;
    if (!nm) return;
    const cat = it.category || "extras";
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(`${nm}${it.qty && it.qty !== "1" ? ` ×${it.qty}` : ""}`);
  });
  return groups;
};

/* ═══════════════════════════════
   MENU CARD
═══════════════════════════════ */
function MenuCard({ item, onEdit, onDelete, onReschedule, animIndex = 0 }) {
  const images  = parseImages(item.image);
  const [imgIdx,  setImgIdx]  = useState(0);
  const [imgErr,  setImgErr]  = useState(false);
  const [delConf, setDelConf] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [showResc,setShowResc]= useState(false);
  const [showTif, setShowTif] = useState(false);

  const locked   = isLocked(item.menu_date);
  const pastItem = isPast(item.menu_date);
  const todayIt  = isToday(item.menu_date);
  const meal     = MEAL_META[item.meal_type]  || MEAL_META.Breakfast;
  const scope    = SCOPE_META[item.menu_scope] || SCOPE_META.Daily;

  const minResc = (() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  })();

  // Parse tiffin items
  let tiffinItems = [];
  try { tiffinItems = item.tiffin_items ? JSON.parse(item.tiffin_items) : []; }
  catch { tiffinItems = []; }
  const tifGroups = tiffinSummary(tiffinItems);

  useEffect(() => {
    if (images.length < 2) return;
    const t = setInterval(() => setImgIdx(p => (p+1) % images.length), 3800);
    return () => clearInterval(t);
  }, [images.length]);

  return (
    <div className={`mc${locked ? " mc-locked" : ""}`} style={{ "--ad": `${animIndex * 55}ms` }}>

      {todayIt && <div className="mc-ribbon mc-ribbon-today">TODAY</div>}
      {pastItem && <div className="mc-ribbon mc-ribbon-past">PAST</div>}

      {/* image */}
      <div className="mc-img-wrap">
        {images[imgIdx] && !imgErr
          ? <img src={images[imgIdx]} alt={item.name} onError={() => setImgErr(true)} className="mc-img" />
          : <div className="mc-img-fb">{meal.icon}</div>}
        {images.length > 1 && (
          <div className="mc-dots">
            {images.map((_, i) => <span key={i} className={`mc-dot${i===imgIdx?" on":""}`} />)}
          </div>
        )}
        <div className="mc-grad" />
        <div className={`mc-veg ${item.food_type === "Veg" ? "veg" : "nveg"}`}>
          <span className="mc-veg-dot" />{item.food_type === "Veg" ? "Veg" : "Non-Veg"}
        </div>
        {locked && <div className="mc-lock-ov"><div className="mc-lock-pill">🔒 {pastItem ? "Past" : "Today"}</div></div>}
      </div>

      {/* body */}
      <div className="mc-body">
        <div className="mc-row-top">
          <div className="mc-name">{item.name}</div>
          <div className="mc-price">₹{item.price}</div>
        </div>
        {item.description && <div className="mc-desc">{item.description}</div>}

        {/* tiffin preview */}
        {tiffinItems.length > 0 && (
          <div className="mc-tiffin-strip">
            <button className="mc-tif-toggle" onClick={() => setShowTif(v => !v)}>
              🍱 Tiffin ({tiffinItems.length} items) {showTif ? "▲" : "▼"}
            </button>
            {showTif && tifGroups && (
              <div className="mc-tiffin-detail">
                {TIFFIN_CATEGORIES.map(cat => {
                  const grp = tifGroups[cat.key];
                  if (!grp || grp.length === 0) return null;
                  return (
                    <div key={cat.key} className="mc-tif-row">
                      <span className="mc-tif-cat" style={{ color: cat.color }}>{cat.icon} {cat.label}</span>
                      <span className="mc-tif-items">{grp.join(", ")}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mc-tags">
          <span className="mc-tag" style={{ color:meal.color, background:meal.bg }}>{meal.icon} {item.meal_type}</span>
          <span className="mc-tag" style={{ color:scope.color, background:scope.bg }}>{item.menu_scope}</span>
          {item.cuisine && <span className="mc-tag mc-tag-grey">🍴 {item.cuisine}</span>}
        </div>

        <div className="mc-date-row">
          <span className="mc-date-lbl">📅 {fmtDate(item.menu_date)}</span>
          {item.day_of_week && <span className="mc-day-chip">{item.day_of_week.slice(0,3)}</span>}
        </div>

        {!locked ? (
          <div className="mc-actions">
            <button className="mc-btn mc-btn-edit" onClick={() => onEdit(item)}>✏️ Edit</button>
            {delConf ? (
              <div className="mc-del-confirm">
                <span>Delete?</span>
                <button className="mc-yes" onClick={() => onDelete(item.id)}>Yes</button>
                <button className="mc-no"  onClick={() => setDelConf(false)}>No</button>
              </div>
            ) : (
              <button className="mc-btn mc-btn-del" onClick={() => setDelConf(true)}>🗑️ Delete</button>
            )}
          </div>
        ) : (
          <div className="mc-past-actions">
            <div className="mc-past-label">🔒 {pastItem ? "Past" : "Today's"} menu</div>
            {!showResc ? (
              <button className="mc-btn-resc" onClick={() => setShowResc(true)}>📅 Reschedule to future date</button>
            ) : (
              <div className="mc-resc-form">
                <input type="date" className="mc-resc-input" min={minResc} value={newDate}
                  onChange={e => setNewDate(e.target.value)} />
                <div className="mc-resc-btns">
                  <button className="mc-resc-save" disabled={!newDate}
                    onClick={() => { if (newDate) { onReschedule(item.id, newDate); setShowResc(false); setNewDate(""); } }}>
                    Save Date
                  </button>
                  <button className="mc-resc-cancel" onClick={() => { setShowResc(false); setNewDate(""); }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════
   CALENDAR STRIP
═══════════════════════════════ */
function CalendarStrip({ selected, onSelect, menuList }) {
  const [offset, setOffset] = useState(0);
  const days = getWeekDates(offset);
  const cnt  = {};
  menuList.forEach(m => { const nd = normDate(m.menu_date); if (nd) cnt[nd] = (cnt[nd]||0)+1; });

  const label = () => {
    const s = localDate(days[0]), e = localDate(days[6]);
    return s.getMonth() === e.getMonth()
      ? s.toLocaleDateString("en-IN", { month:"long", year:"numeric" })
      : `${s.toLocaleDateString("en-IN",{month:"short"})} – ${e.toLocaleDateString("en-IN",{month:"short",year:"numeric"})}`;
  };

  return (
    <div className="cal-wrap">
      <div className="cal-head">
        <button className="cal-nav" onClick={() => setOffset(o=>o-1)}>‹</button>
        <span className="cal-label">{label()}</span>
        <button className="cal-nav" onClick={() => setOffset(o=>o+1)}>›</button>
      </div>
      <div className="cal-grid">
        {days.map((d, i) => {
          const sel  = d === selected;
          const tod  = isToday(d);
          const past = isPast(d);
          return (
            <button key={d} onClick={() => onSelect(d===selected ? null : d)}
              className={["cal-day", sel?"cal-sel":"", tod&&!sel?"cal-tod":"", past?"cal-past":""].filter(Boolean).join(" ")}>
              <span className="cal-dow">{WEEK_DAYS[i]}</span>
              <span className="cal-num">{localDate(d).getDate()}</span>
              {cnt[d]>0 && <span className="cal-badge">{cnt[d]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ═══════════════════════════════
   MODAL
═══════════════════════════════ */
const EMPTY_FORM = {
  name:"", description:"", price:"", cuisine:"",
  category:"",
  foodType:"Veg", mealType:"Breakfast",
  menuScope:"Daily", menu_date:"",
  dayOfWeek:"", monthName:"", _files:[],
  tiffinItems: [],   // NEW
};

function MenuModal({ isEditing, form, setForm, onSave, onClose, saving, sharedFilesRef }) {
  const [previews, setPreviews] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [activeSection, setActiveSection] = useState("basic"); // "basic" | "tiffin" | "photos"
  const fileRef = useRef();

  // min date = tomorrow (local)
  const minDate = (() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  })();

  const handleDateChange = (e) => {
    const val = e.target.value; if (!val) return;
    // Use local date to get weekday/month — KEY FIX
    const d = localDate(val);
    setForm(f => ({
      ...f,
      menu_date:  val,
      dayOfWeek:  d.toLocaleString("en-US", { weekday: "long" }),
      monthName:  d.toLocaleString("en-US", { month:   "long" }),
    }));
  };

  const handleFiles = (files) => {
    const inc = Array.from(files); if (!inc.length) return;
    const merged = [...sharedFilesRef.current, ...inc].slice(0, 4);
    sharedFilesRef.current = merged;
    setForm(f => ({ ...f, _files: merged }));
    setPreviews(merged.map(f => URL.createObjectURL(f)));
    if (fileRef.current) fileRef.current.value = "";
  };

  const removePreview = (idx) => {
    const nf = sharedFilesRef.current.filter((_,i) => i !== idx);
    const np = previews.filter((_,i) => i !== idx);
    sharedFilesRef.current = nf;
    setForm(f => ({ ...f, _files: nf }));
    setPreviews(np);
  };

  const fileCount = previews.length;
  const ready = form.name && form.price && form.menu_date && (isEditing || fileCount >= 2);

  const SECTIONS = [
    { id: "basic",  label: "Details",  icon: "📋" },
    { id: "tiffin", label: "Tiffin",   icon: "🍱" },
    { id: "photos", label: "Photos",   icon: "📷" },
  ];

  return (
    <div className="mod-ov" onClick={e => e.target.classList.contains("mod-ov") && !saving && onClose()}>
      <div className="mod-sheet">

        {/* header */}
        <div className="mod-head">
          <div className="mod-head-left">
            <div className="mod-head-icon">
              {isEditing
                ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
            </div>
            <div>
              <div className="mod-title">{isEditing ? "Edit Menu Item" : "Add Menu Item"}</div>
              <div className="mod-sub">Fill in the details below</div>
            </div>
          </div>
          <button className="mod-close" onClick={onClose} disabled={saving}>✕</button>
        </div>

        {/* section tabs */}
        <div className="mod-sections">
          {SECTIONS.map(s => (
            <button key={s.id}
              className={`mod-sec-btn${activeSection === s.id ? " mod-sec-active" : ""}`}
              onClick={() => setActiveSection(s.id)}>
              {s.icon} {s.label}
              {s.id === "tiffin" && form.tiffinItems?.length > 0 &&
                <span className="mod-sec-badge">{form.tiffinItems.length}</span>}
              {s.id === "photos" && fileCount > 0 &&
                <span className="mod-sec-badge">{fileCount}</span>}
            </button>
          ))}
        </div>

        <div className="mod-body">

          {/* ── SECTION: BASIC DETAILS ── */}
          {activeSection === "basic" && <>
            {/* scope */}
            <div className="mf-row">
              <label className="mf-lbl">Menu Scope</label>
              <div className="mf-pills">
                {["Daily","Weekly","Monthly"].map(s => (
                  <button key={s}
                    className={`mf-pill${form.menuScope===s?" mf-pill-on":""}`}
                    style={form.menuScope===s?{background:SCOPE_META[s].bg,color:SCOPE_META[s].color,borderColor:SCOPE_META[s].color}:{}}
                    onClick={() => setForm(f=>({...f,menuScope:s}))}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* meal type */}
            <div className="mf-row">
              <label className="mf-lbl">Meal Type</label>
              <div className="mf-pills">
                {["Breakfast","Lunch","Dinner"].map(m => (
                  <button key={m}
                    className={`mf-pill${form.mealType===m?" mf-pill-on":""}`}
                    style={form.mealType===m?{background:MEAL_META[m].bg,color:MEAL_META[m].color,borderColor:MEAL_META[m].color}:{}}
                    onClick={() => setForm(f=>({...f,mealType:m}))}>
                    {MEAL_META[m].icon} {m}
                  </button>
                ))}
              </div>
            </div>

            {/* food type */}
            <div className="mf-row">
              <label className="mf-lbl">Food Type</label>
              <div className="mf-pills">
                <button className={`mf-pill${form.foodType==="Veg"?" mf-pill-on":""}`}
                  style={form.foodType==="Veg"?{background:"#dcfce7",color:"#16a34a",borderColor:"#16a34a"}:{}}
                  onClick={() => setForm(f=>({...f,foodType:"Veg"}))}>🟢 Veg</button>
                <button className={`mf-pill${form.foodType==="Non-Veg"?" mf-pill-on":""}`}
                  style={form.foodType==="Non-Veg"?{background:"#fee2e2",color:"#dc2626",borderColor:"#dc2626"}:{}}
                  onClick={() => setForm(f=>({...f,foodType:"Non-Veg"}))}>🔴 Non-Veg</button>
              </div>
            </div>

            {/* name */}
            <div className="mf-row">
              <label className="mf-lbl">Food Name / Tiffin Title <span className="mf-req">*</span></label>
              <input className="mf-input" placeholder="e.g. Lunch Tiffin, Special Dal Rice, Poha..."
                value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} />
            </div>

            {/* description */}
            <div className="mf-row">
              <label className="mf-lbl">Description <span className="mf-opt">(optional)</span></label>
              <textarea className="mf-input mf-area" rows={3}
                placeholder="Short description..."
                value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))} />
              <div className="mf-char">{form.description?.length||0}/200</div>
            </div>

            {/* price + cuisine */}
            <div className="mf-2col">
              <div className="mf-row">
                <label className="mf-lbl">Price (₹) <span className="mf-req">*</span></label>
                <div className="mf-prefix-wrap">
                  <span className="mf-prefix">₹</span>
                  <input className="mf-input mf-prefix-input" type="number" min="0" placeholder="0"
                    value={form.price} onChange={e=>setForm(f=>({...f,price:e.target.value}))} />
                </div>
              </div>
              <div className="mf-row">
                <label className="mf-lbl">Cuisine <span className="mf-opt">(optional)</span></label>
                <input className="mf-input" placeholder="e.g. Punjabi, South Indian"
                  value={form.cuisine} onChange={e=>setForm(f=>({...f,cuisine:e.target.value}))} />
              </div>
            </div>

            {/* menu category */}
            <div className="mf-row">
              <label className="mf-lbl">Food Category <span className="mf-opt">(optional)</span></label>
              <select
                className="mf-input"
                value={form.category || ""}
                onChange={e=>setForm(f=>({...f,category:e.target.value}))}
              >
                <option value="">Select category</option>
                {TIFFIN_CATEGORIES.map(cat => (
                  <option key={cat.key} value={cat.label}>{cat.icon} {cat.label}</option>
                ))}
              </select>
            </div>

            {/* date — FIX: reads selected value as local */}
            <div className="mf-row">
              <label className="mf-lbl">Menu Date <span className="mf-req">*</span> <span className="mf-opt">— tomorrow or later</span></label>
              <input type="date" className="mf-input" min={minDate}
                value={form.menu_date} onChange={handleDateChange} />
              {form.menu_date && (
                <div className="mf-date-hint">
                  <span>📆 {form.dayOfWeek}</span>
                  {form.monthName && <span>· 📖 {form.monthName}</span>}
                  <span className="mf-date-chip">{fmtDate(form.menu_date)}</span>
                </div>
              )}
            </div>
          </>}

          {/* ── SECTION: TIFFIN BUILDER ── */}
          {activeSection === "tiffin" && (
            <div className="mf-row">
              <label className="mf-lbl">Tiffin Contents <span className="mf-opt">(what's inside the tiffin)</span></label>
              <div className="mf-tiffin-hint">
                Add what's included — Roti, Rice, Dal, Sabji, Extras. 
                Click a category to add an item, pick from presets or type a custom name.
              </div>
              <TiffinBuilder
                items={form.tiffinItems || []}
                onChange={items => setForm(f => ({ ...f, tiffinItems: items }))}
              />
            </div>
          )}

          {/* ── SECTION: PHOTOS ── */}
          {activeSection === "photos" && (
            <div className="mf-row">
              <label className="mf-lbl">
                Food Photos {!isEditing && <span className="mf-req">2–4 required</span>}
                {isEditing && <span className="mf-opt"> (keep existing if blank)</span>}
              </label>

              {!isEditing && (
                <div className="mf-prog">
                  {[1,2,3,4].map(n => (
                    <div key={n} className={`mf-pd ${fileCount>=n ? (n<=2?"mf-pd-req":"mf-pd-bon") : "mf-pd-empty"}`} />
                  ))}
                  <span className="mf-prog-txt">
                    {fileCount===0&&"0 of 2 required"}
                    {fileCount===1&&"1 of 2 — add 1 more"}
                    {fileCount===2&&"✓ 2 photos — ready!"}
                    {fileCount===3&&"✓ 3 photos"}
                    {fileCount===4&&"✓ 4 photos (max)"}
                  </span>
                </div>
              )}

              <div
                className={`mf-drop${dragOver?" mf-drop-over":""}${fileCount>=4?" mf-drop-full":""}`}
                onDragOver={e=>{e.preventDefault(); if(fileCount<4) setDragOver(true);}}
                onDragLeave={()=>setDragOver(false)}
                onDrop={e=>{e.preventDefault(); setDragOver(false); if(fileCount<4) handleFiles(e.dataTransfer.files);}}
                onClick={()=>{ if(fileCount<4) fileRef.current?.click(); }}
              >
                <div className="mf-drop-icon">{fileCount>=4?"✅":"📷"}</div>
                <div className="mf-drop-txt">{fileCount>=4?"Max photos reached":"Drag & drop or click to upload"}</div>
                <div className="mf-drop-sub">{fileCount>=4?"Remove a photo to replace":"JPG, PNG, WEBP · up to 5MB each"}</div>
                <input ref={fileRef} type="file" multiple accept="image/*"
                  style={{display:"none"}} onChange={e=>handleFiles(e.target.files)} />
              </div>

              {previews.length > 0 && (
                <div className="mf-previews">
                  {previews.map((src, i) => (
                    <div key={i} className="mf-prev-wrap">
                      <img src={src} alt="" className="mf-prev-img" />
                      <button className="mf-prev-rm" onClick={() => removePreview(i)}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>{/* /mod-body */}

        {/* footer */}
        <div className="mod-foot">
          <button className="mod-cancel" onClick={onClose} disabled={saving}>Cancel</button>
          <button className={`mod-save${ready?" mod-save-on":""}`} onClick={onSave} disabled={saving||!ready}>
            {saving ? <><span className="mod-spin"/>Saving…</> : isEditing ? "Update Item" : "Add to Menu"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════
   STATS BAR
═══════════════════════════════ */
function StatsBar({ list }) {
  const t = todayStr();
  const sc = { Daily:0, Weekly:0, Monthly:0 };
  list.forEach(i => { if (sc[i.menu_scope] !== undefined) sc[i.menu_scope]++; });
  const stats = [
    { icon:"🍽️", val:list.length, lbl:"Total", color:"#2563eb" },
    { icon:"📍", val:list.filter(i=>normDate(i.menu_date)===t).length, lbl:"Today", color:"#059669" },
    { icon:"📅", val:list.filter(i=>normDate(i.menu_date)>t).length, lbl:"Upcoming", color:"#d97706" },
    { icon:"☀️", val:sc.Daily,   lbl:"Daily",   color:"#2563eb" },
    { icon:"📆", val:sc.Weekly,  lbl:"Weekly",  color:"#7c3aed" },
    { icon:"📖", val:sc.Monthly, lbl:"Monthly", color:"#0891b2" },
  ];
  return (
    <div className="stats-row">
      {stats.map(s => (
        <div key={s.lbl} className="stat-box">
          <span className="stat-icon">{s.icon}</span>
          <span className="stat-val" style={{color:s.color}}>{s.val}</span>
          <span className="stat-lbl">{s.lbl}</span>
        </div>
      ))}
    </div>
  );
}

function Empty({ icon, title, sub, onAdd }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      <div className="empty-sub">{sub}</div>
      <button className="empty-btn" onClick={onAdd}>+ Add First Item</button>
    </div>
  );
}

function Toast({ msg, type, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 3500); return () => clearTimeout(t); }, [onClose]);
  return <div className={`toast toast-${type}`}>{type==="success"?"✅":"❌"} {msg}</div>;
}

/* ════════════════════════════════════════
   MAIN PAGE
════════════════════════════════════════ */
const VendorMenuPage = () => {
  const token = localStorage.getItem("token");

  const [menuList,   setMenuList]   = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(false);
  const [viewScope,  setViewScope]  = useState("Daily");
  const [showModal,  setShowModal]  = useState(false);
  const [isEditing,  setIsEditing]  = useState(false);
  const [selItem,    setSelItem]    = useState(null);
  const [selDate,    setSelDate]    = useState(null);
  const [mealFilter, setMealFilter] = useState("All");
  const [weekOffset, setWeekOffset] = useState(0);
  const [toast,      setToast]      = useState(null);
  const [form,       setForm]       = useState({...EMPTY_FORM});
  const sharedFilesRef = useRef([]);

  const fire = (msg, type="success") => setToast({ msg, type });

  const fetchMenu = useCallback(async () => {
    setLoading(true);
    try {
      const res = await API.get("/vendor/menu", { headers: { Authorization: `Bearer ${token}` } });
      setMenuList(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      fire(err.response?.data?.message || "Failed to load menu", "error");
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { fetchMenu(); }, [fetchMenu]);

  const openAdd = (preDate = null) => {
    const f = { ...EMPTY_FORM, menuScope: viewScope, tiffinItems: [] };
    if (preDate) {
      const d = localDate(preDate);
      f.menu_date = preDate;
      f.dayOfWeek = d.toLocaleString("en-US", { weekday: "long" });
      f.monthName = d.toLocaleString("en-US", { month:   "long" });
    }
    sharedFilesRef.current = [];
    setForm(f); setIsEditing(false); setSelItem(null); setShowModal(true);
  };

  const openEdit = (item) => {
    let tiffinItems = [];
    try { tiffinItems = item.tiffin_items ? JSON.parse(item.tiffin_items) : []; }
    catch { tiffinItems = []; }

    setForm({
      name:        item.name        || "",
      description: item.description || "",
      price:       item.price       || "",
      cuisine:     item.cuisine     || "",
      category:    item.category    || "",
      foodType:    item.food_type   || "Veg",
      mealType:    item.meal_type   || "Breakfast",
      dayOfWeek:   item.day_of_week || "",
      monthName:   item.month_name  || "",
      menu_date:   normDate(item.menu_date) || "",
      menuScope:   item.menu_scope  || "Daily",
      _files:      [],
      tiffinItems,
    });
    sharedFilesRef.current = [];
    setIsEditing(true); setSelItem(item); setShowModal(true);
  };

  const handleReschedule = async (id, newDate) => {
    try {
      const d = localDate(newDate);
      await API.patch(
        `/vendor/menu/${id}/reschedule`,
        {
          menu_date:   newDate,
          day_of_week: d.toLocaleString("en-US", { weekday: "long" }),
          month_name:  d.toLocaleString("en-US", { month:   "long" }),
        },
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }
      );
      fire("Item rescheduled to " + fmtDate(newDate));
      await fetchMenu();
    } catch (err) {
      fire(err.response?.data?.message || "Reschedule failed", "error");
    }
  };

  const handleSave = async () => {
    if (!form.name.trim())  { fire("Food name is required","error"); return; }
    if (!form.price)        { fire("Price is required","error");     return; }
    if (!form.menu_date)    { fire("Date is required","error");      return; }
    const files = sharedFilesRef.current || [];
    if (!isEditing && files.length < 2) { fire(`Upload at least 2 photos (you have ${files.length})`,"error"); return; }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name",         form.name);
      fd.append("description",  form.description || "");
      fd.append("price",        form.price);
      fd.append("cuisine",      form.cuisine     || "");
      fd.append("category",     form.category    || "");
      fd.append("foodType",     form.foodType);
      fd.append("mealType",     form.mealType);
      fd.append("menuScope",    form.menuScope);
      fd.append("dayOfWeek",    form.dayOfWeek   || "");
      fd.append("monthName",    form.monthName   || "");
      fd.append("menu_date",    form.menu_date);                               // plain YYYY-MM-DD
      fd.append("tiffin_items", JSON.stringify(form.tiffinItems || []));       // NEW
      files.forEach(f => fd.append("images", f));

      if (isEditing && selItem) {
        await API.put(`/vendor/menu/${selItem.id}`, fd, { headers: { Authorization: `Bearer ${token}` } });
        fire("Menu item updated!");
      } else {
        await API.post("/vendor/menu", fd, {
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
        });
        fire("Menu item added!");
      }
      setShowModal(false);
      await fetchMenu();
    } catch (err) {
      fire(err.response?.data?.message || "Something went wrong", "error");
    } finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    try {
      await API.delete(`/vendor/menu/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      fire("Item deleted");
      await fetchMenu();
    } catch (err) { fire(err.response?.data?.message || "Failed to delete","error"); }
  };

  /* filters */
  const scopeItems = menuList.filter(i => i.menu_scope === viewScope);
  const mealItems  = mealFilter === "All" ? scopeItems : scopeItems.filter(i => i.meal_type === mealFilter);
  const dateItems  = selDate ? mealItems.filter(i => normDate(i.menu_date) === selDate) : mealItems;
  const weekDates  = getWeekDates(weekOffset);

  const weekGroups = FULL_DAYS.map((day, i) => ({
    day, date: weekDates[i],
    items: menuList.filter(item =>
      item.menu_scope === "Weekly" &&
      normDate(item.menu_date) === weekDates[i]
    ).filter(item => mealFilter === "All" || item.meal_type === mealFilter),
  }));

  const activeMonths = MONTHS.filter(m =>
    dateItems.some(i => localDate(normDate(i.menu_date)).toLocaleString("en-US",{month:"long"}) === m)
  );

  return (
    <div className="vmp">
      {toast && <Toast msg={toast.msg} type={toast.type} onClose={()=>setToast(null)} />}
      {saving && (
        <div className="save-ov">
          <div className="save-spin" />
          <span className="save-txt">Saving…</span>
        </div>
      )}

      <div className="vmp-inner">
        {/* header */}
        <div className="page-head">
          <div className="page-head-left">
            <div className="page-icon">🍽️</div>
            <div>
              <h1 className="page-title">Menu Manager</h1>
              <p className="page-sub">{new Date().toLocaleDateString("en-IN",{weekday:"long",day:"2-digit",month:"long",year:"numeric"})}</p>
            </div>
          </div>
          <button className="add-btn" onClick={() => openAdd()}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Add Menu Item
          </button>
        </div>

        <StatsBar list={menuList} />

        {/* scope tabs */}
        <div className="scope-row">
          {["Daily","Weekly","Monthly"].map(s => (
            <button key={s}
              className={`scope-btn${viewScope===s?" scope-btn-on":""}`}
              style={viewScope===s?{color:SCOPE_META[s].color,borderColor:SCOPE_META[s].color,background:SCOPE_META[s].bg}:{}}
              onClick={() => { setViewScope(s); setSelDate(null); }}>
              {s}
              <span className="scope-cnt">{menuList.filter(i=>i.menu_scope===s).length}</span>
            </button>
          ))}
        </div>

        {/* meal filter */}
        <div className="meal-row">
          {["All","Breakfast","Lunch","Dinner"].map(m => (
            <button key={m}
              className={`meal-btn${mealFilter===m?" meal-btn-on":""}`}
              style={mealFilter===m && m!=="All"
                ? {background:MEAL_META[m].bg,color:MEAL_META[m].color,borderColor:MEAL_META[m].color}
                : mealFilter===m?{background:"#1e293b",color:"#fff",borderColor:"#1e293b"}:{}}
              onClick={() => setMealFilter(m)}>
              {m!=="All" && MEAL_META[m].icon+" "}{m}
            </button>
          ))}
        </div>

        {viewScope === "Daily" && (
          <CalendarStrip selected={selDate} onSelect={setSelDate}
            menuList={menuList.filter(i => i.menu_scope==="Daily")} />
        )}

        {selDate && viewScope === "Daily" && (
          <div className={`date-banner ${isPast(selDate)?"b-past":isToday(selDate)?"b-today":"b-future"}`}>
            <span>
              {isPast(selDate)  ? "🔒 Past menu — you can reschedule items" :
               isToday(selDate) ? `📍 Today (${fmtDate(selDate)}) — locked for editing` :
               `📅 Showing menu for ${fmtDate(selDate)}`}
            </span>
            <div className="date-banner-r">
              {isFuture(selDate) && (
                <button className="banner-add" onClick={() => openAdd(selDate)}>+ Add for this day</button>
              )}
              <button className="banner-x" onClick={() => setSelDate(null)}>✕</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="loading">
            <div className="loading-spin" />
            <span className="loading-txt">Loading your menu…</span>
          </div>
        ) : (
          <>
            {viewScope === "Daily" && (
              dateItems.length === 0
                ? <Empty icon="🍱" title={selDate?`No items for ${fmtDate(selDate)}`:"No daily menu items yet"}
                    sub="Add items at least 1 day in advance" onAdd={()=>openAdd(selDate||undefined)} />
                : <div className="cards-grid">
                    {dateItems.map((item, i) => (
                      <MenuCard key={item.id} item={item} onEdit={openEdit}
                        onDelete={handleDelete} onReschedule={handleReschedule} animIndex={i} />
                    ))}
                  </div>
            )}

            {viewScope === "Weekly" && (
              <div className="week-wrap">
                <div className="week-nav">
                  <button className="week-nav-btn" onClick={() => setWeekOffset(o=>o-1)}>‹ Prev</button>
                  <div className="week-nav-center">
                    <div className="week-nav-label">{weekOffset===0?"This Week":weekOffset<0?`${Math.abs(weekOffset)}w ago`:`${weekOffset}w ahead`}</div>
                    <div className="week-nav-range">{fmtDateShort(weekDates[0])} – {fmtDateShort(weekDates[6])}</div>
                  </div>
                  <button className="week-nav-btn" onClick={() => setWeekOffset(o=>o+1)}>Next ›</button>
                </div>
                {weekGroups.map(({ day, date, items }) => {
                  const dp = isPast(date), dt = isToday(date);
                  return (
                    <div key={day} className={`week-sec${dt?" week-today":dp?" week-past":""}`}>
                      <div className="week-hd">
                        <div className={`week-av ${dt?"wa-today":dp?"wa-past":"wa-future"}`}>
                          <div className="wa-d">{day.slice(0,3)}</div>
                          <div className="wa-n">{localDate(date).getDate()}</div>
                        </div>
                        <div className="week-meta">
                          <div className="week-day">{day}</div>
                          <div className="week-date">
                            {fmtDate(date)}
                            {dt && <span className="tag-today">Today</span>}
                            {dp && <span className="tag-past">Past</span>}
                          </div>
                        </div>
                        <div className="week-cnt">{items.length} item{items.length!==1?"s":""}</div>
                        {!dp && !dt && <button className="week-add" onClick={() => openAdd(date)}>+ Add</button>}
                      </div>
                      <div className="week-body">
                        {items.length === 0
                          ? <div className="week-empty">{dp ? "🔒 No items for this day" : "No items yet"}</div>
                          : <div className="cards-grid">{items.map((item, i) => (
                              <MenuCard key={item.id} item={item} onEdit={openEdit}
                                onDelete={handleDelete} onReschedule={handleReschedule} animIndex={i} />
                            ))}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {viewScope === "Monthly" && (
              activeMonths.length === 0
                ? <Empty icon="📖" title="No monthly menu yet" sub="Add items with 'Monthly' scope" onAdd={() => openAdd()} />
                : activeMonths.map(month => {
                    const mi = dateItems.filter(i =>
                      localDate(normDate(i.menu_date)).toLocaleString("en-US",{month:"long"}) === month
                    );
                    return (
                      <div key={month} className="month-sec">
                        <div className="month-div">
                          <div className="month-line"/>
                          <div className="month-lbl">📖 {month}</div>
                          <div className="month-line"/>
                        </div>
                        <div className="cards-grid">
                          {mi.map((item, i) => (
                            <MenuCard key={item.id} item={item} onEdit={openEdit}
                              onDelete={handleDelete} onReschedule={handleReschedule} animIndex={i} />
                          ))}
                        </div>
                      </div>
                    );
                  })
            )}
          </>
        )}
      </div>

      {showModal && (
        <MenuModal isEditing={isEditing} form={form} setForm={setForm}
          onSave={handleSave} onClose={() => !saving && setShowModal(false)}
          saving={saving} sharedFilesRef={sharedFilesRef} />
      )}
    </div>
  );
};

export default VendorMenuPage;
