import { useState, useEffect } from "react";
import API from "../utils/api";
import "./VendorShopProfile.css";

/* ─────────────────────────────────────────────
   DISPLAY FIELD
───────────────────────────────────────────── */
const Field = ({ label, value, mono = false }) => (
  <div className="field-item">
    <span className="field-label">{label}</span>
    <span className={`field-value ${!value ? "empty" : ""} ${mono ? "mono" : ""}`}>
      {value || "—"}
    </span>
  </div>
);

/* ─────────────────────────────────────────────
   SECTION — render-prop pattern
   children(editing) gives view or edit UI
───────────────────────────────────────────── */
const Section = ({ icon, title, children, onSave, saving }) => {
  const [editing, setEditing] = useState(false);

  const handleSave = async () => {
    await onSave();
    setEditing(false);
  };

  return (
    <div className="section-card">
      <div className="section-header">
        <div className="section-title-wrap">
          <div className="section-icon">{icon}</div>
          <span className="section-title">{title}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {editing ? (
            saving ? (
              <div className="saving-row">
                <span className="loader-dot" /> Saving…
              </div>
            ) : (
              <>
                <button className="cancel-btn" onClick={() => setEditing(false)}>Cancel</button>
                <button className="save-btn"   onClick={handleSave}>✓ Save</button>
              </>
            )
          ) : (
            <button className="edit-btn" onClick={() => setEditing(true)}>✏ Edit</button>
          )}
        </div>
      </div>

      <div className="section-body">
        {typeof children === "function" ? children(editing) : children}
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────
   MAIN COMPONENT
───────────────────────────────────────────── */
const VendorShopProfile = () => {
  const [profile,     setProfile]     = useState(null);
  const [draft,       setDraft]       = useState({});
  const [saving,      setSaving]      = useState(false);
  const [toast,       setToast]       = useState({ msg: "", type: "ok" });
  const [ifscFetched, setIfscFetched] = useState(false);

  /* ── fetch profile ── */
  useEffect(() => {
    API.get("/vendor/profile")
      .then((res) => {
        const d = res.data || {};
        const meal_type =
          typeof d.meal_type === "string"
            ? JSON.parse(d.meal_type)
            : d.meal_type || { breakfast: false, lunch: false, dinner: false };

        const parsed = {
          ...d,
          meal_type,
          ifsc: d.ifsc || d.ifsc_code || "",
          branch: d.branch || d.branch_name || "",
          alternate_mobile: d.alternate_mobile || d.alt_mobile || "",
        };
        setProfile(parsed);
        setDraft(parsed);
        if (parsed.ifsc) setIfscFetched(true);
      })
      .catch((err) => console.log("Profile fetch error", err));
  }, []);

  /* ── toast ── */
  const showToast = (msg, type = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: "", type: "ok" }), 3000);
  };

  /* ── draft helpers ── */
  const set = (field, val) =>
    setDraft((prev) => ({ ...prev, [field]: val }));

  const toggleMeal = (meal) =>
    setDraft((prev) => ({
      ...prev,
      meal_type: { ...prev.meal_type, [meal]: !prev.meal_type?.[meal] },
    }));

  /* ── IFSC auto-lookup (fixed) ── */
  const handleIfscChange = async (raw) => {
    const v = raw.toUpperCase().replace(/\s/g, "");
    set("ifsc", v);
    setIfscFetched(false);

    if (v.length === 11) {
      try {
        const res = await fetch(`https://ifsc.razorpay.com/${v}`);
        if (!res.ok) throw new Error("Invalid IFSC");
        const data = await res.json();
        setDraft((prev) => ({
          ...prev,
          ifsc:      v,
          bank_name: data.BANK   || "",
          branch:    data.BRANCH || "",
        }));
        setIfscFetched(true);
      } catch {
        setDraft((prev) => ({ ...prev, bank_name: "", branch: "" }));
      }
    }
  };

  /* ── save handler ── */
  // Maps snake_case profile keys → camelCase backend field names
  const KEY_MAP = {
    shop_name:        "shopName",
    owner_name:       "ownerName",
    alternate_mobile: "alternateMobile",
    service_radius:   "radius",
    daily_capacity:   "dailyCapacity",
    account_holder:   "accountHolder",
    account_number:   "accountNumber",
    bank_name:        "bankName",
    pure_veg:         "pureVeg",
    non_veg:          "nonVeg",
    jain_food:        "jainFood",
    fssai_number:     "fssaiNumber",
  };

  const makeSaver = (fields) => async () => {
    setSaving(true);
    try {
      const formData = new FormData();

      fields.forEach((f) => {
        if (f === "meal_type") {
          formData.append("mealType", JSON.stringify(draft.meal_type));
          return;
        }
        const val = draft[f];
        if (val !== null && val !== undefined && val !== "") {
          formData.append(KEY_MAP[f] || f, val);
        }
      });

      await API.post("/vendor/profile", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setProfile((prev) => ({
        ...prev,
        ...draft,
        ifsc_code: draft.ifsc || prev?.ifsc_code,
        branch_name: draft.branch || prev?.branch_name,
        alt_mobile: draft.alternate_mobile || prev?.alt_mobile,
      }));
      showToast("✓ Changes saved successfully!");
    } catch (err) {
      console.log("Save error", err?.response?.data || err);
      showToast("Save failed. Please try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  /* ─────────── LOADING ─────────── */
  if (!profile) {
    return (
      <div className="loading-screen">
        <div className="loader-ring" />
        Loading your profile…
      </div>
    );
  }

  /* ─────────── DERIVED ─────────── */
  const meal_type   = profile.meal_type || {};
  const activeMeals = Object.entries(meal_type)
    .filter(([, v]) => v)
    .map(([k]) => k.charAt(0).toUpperCase() + k.slice(1));

  const FOOD_OPTIONS = [
    { key: "pure_veg",  label: "🥦 Pure Veg"  },
    { key: "non_veg",   label: "🍗 Non‑Veg"   },
    { key: "jain_food", label: "🌿 Jain"       },
    { key: "satvik",    label: "🕉 Satvik"     },
  ];

  const activeFoods = FOOD_OPTIONS.filter((f) => profile[f.key]).map((f) => f.label);
  const initials    = (profile.shop_name || "M")
    .split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const capacityPct = Math.min(((profile.daily_capacity || 0) / 200) * 100, 100);

  /* ─────────── JSX ─────────── */
  return (
    <div className="vsp-root">

      {/* HERO BANNER */}
      <div className="hero-banner">
        <div className="hero-title">Messato Vendor Partner</div>
      </div>

      <div className="vsp-container">

        {/* ── PROFILE CARD ── */}
        <div className="profile-card">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar">
              {profile.profile_image
                ? <img
                     src={profile.profile_image} 
                    alt="logo"
                  />
                : initials
              }
            </div>
            <div className="avatar-online" title="Active" />
          </div>

          <div className="profile-meta">
            <div className="profile-shop-name">{profile.shop_name || "Your Mess"}</div>

            <div className="profile-owner-row">
              <span className="profile-owner">by {profile.owner_name || "Owner"}</span>
              <span className="verified-chip">✓ Partner</span>
            </div>

            {profile.description && (
              <p className="profile-desc">{profile.description}</p>
            )}

            <div className="profile-tags">
              {activeFoods.map((f) => (
                <span key={f} className="badge badge-green">{f}</span>
              ))}
              {activeMeals.map((m) => (
                <span key={m} className="badge badge-blue">🍱 {m}</span>
              ))}
              {profile.service_radius && (
                <span className="badge badge-amber">📍 {profile.service_radius} km</span>
              )}
            </div>
          </div>
        </div>

        {/* ── STATS ROW ── */}
        <div className="stats-row">
          <div className="stat-card">
            <span className="stat-icon">🍱</span>
            <div className="stat-value">{profile.daily_capacity || "—"}</div>
            <div className="stat-label">Tiffins / Day</div>
          </div>
          <div className="stat-card">
            <span className="stat-icon">📍</span>
            <div className="stat-value">
              {profile.service_radius ? `${profile.service_radius} km` : "—"}
            </div>
            <div className="stat-label">Delivery Radius</div>
          </div>
          <div className="stat-card">
            <span className="stat-icon">🌆</span>
            <div className="stat-value" style={{ fontSize: "1rem" }}>
              {profile.town || "—"}
            </div>
            <div className="stat-label">Serving City</div>
          </div>
        </div>

        {/* ══ BASIC INFO ══ */}
        <Section
          icon="👤"
          title="Basic Information"
          onSave={makeSaver(["shop_name","owner_name","email","mobile","alternate_mobile","description"])}
          saving={saving}
        >
          {(editing) => (
            <>
              <div className="field-row">
                <div className="field-item">
                  <span className="field-label">Mess Name</span>
                  {editing
                    ? <input className="vsp-input" value={draft.shop_name || ""} onChange={(e) => set("shop_name", e.target.value)} placeholder="Mess Name" />
                    : <span className="field-value">{profile.shop_name || "—"}</span>
                  }
                </div>
                <div className="field-item">
                  <span className="field-label">Owner Name</span>
                  {editing
                    ? <input className="vsp-input" value={draft.owner_name || ""} onChange={(e) => set("owner_name", e.target.value)} placeholder="Owner Name" />
                    : <span className="field-value">{profile.owner_name || "—"}</span>
                  }
                </div>
              </div>

              <div className="field-row">
                <div className="field-item">
                  <span className="field-label">Email</span>
                  {editing
                    ? <input className="vsp-input" type="email" value={draft.email || ""} onChange={(e) => set("email", e.target.value)} placeholder="Email" />
                    : <span className="field-value">{profile.email || "—"}</span>
                  }
                </div>
                <div className="field-item">
                  <span className="field-label">Mobile</span>
                  {editing
                    ? <input className="vsp-input" value={draft.mobile || ""} onChange={(e) => set("mobile", e.target.value)} placeholder="Mobile" maxLength={10} />
                    : <span className="field-value mono">{profile.mobile || "—"}</span>
                  }
                </div>
              </div>

              <div className="field-item">
                <span className="field-label">Alternate Mobile</span>
                {editing
                  ? <input className="vsp-input" value={draft.alternate_mobile || ""} onChange={(e) => set("alternate_mobile", e.target.value)} placeholder="Alternate Mobile (optional)" maxLength={10} />
                  : <span className={`field-value mono ${!profile.alternate_mobile ? "empty" : ""}`}>{profile.alternate_mobile || "—"}</span>
                }
              </div>

              <div className="field-item">
                <span className="field-label">About Your Mess</span>
                {editing
                  ? <textarea className="vsp-textarea" value={draft.description || ""} onChange={(e) => set("description", e.target.value)} placeholder="Tell customers about your food…" />
                  : <span className={`field-value ${!profile.description ? "empty" : ""}`}>{profile.description || "—"}</span>
                }
              </div>
            </>
          )}
        </Section>

        {/* ══ SERVICE AREA ══ */}
        <Section
          icon="📍"
          title="Service Area"
          onSave={makeSaver(["location","town","pincode","service_radius"])}
          saving={saving}
        >
          {(editing) => (
            <>
              <div className="field-item">
                <span className="field-label">Full Address</span>
                {editing
                  ? <input className="vsp-input" value={draft.location || ""} onChange={(e) => set("location", e.target.value)} placeholder="Full Address" />
                  : <span className={`field-value ${!profile.location ? "empty" : ""}`}>{profile.location || "—"}</span>
                }
              </div>

              <div className="field-row">
                <div className="field-item">
                  <span className="field-label">City</span>
                  {editing ? (
                    <select className="vsp-select" value={draft.town || ""} onChange={(e) => set("town", e.target.value)}>
                      <option value="">Select City</option>
                      <option>Nagpur</option>
                      <option>Pune</option>
                      <option>Mumbai</option>
                    </select>
                  ) : (
                    <span className={`field-value ${!profile.town ? "empty" : ""}`}>{profile.town || "—"}</span>
                  )}
                </div>
                <div className="field-item">
                  <span className="field-label">Pincode</span>
                  {editing
                    ? <input className="vsp-input" value={draft.pincode || ""} onChange={(e) => set("pincode", e.target.value)} placeholder="Pincode" maxLength={6} />
                    : <span className={`field-value mono ${!profile.pincode ? "empty" : ""}`}>{profile.pincode || "—"}</span>
                  }
                </div>
              </div>

              <div className="field-item">
                <span className="field-label">Delivery Radius</span>
                {editing ? (
                  <select className="vsp-select" value={draft.service_radius || ""} onChange={(e) => set("service_radius", e.target.value)}>
                    <option value="">Select Radius</option>
                    <option value="1">1 km</option>
                    <option value="2">2 km</option>
                    <option value="3">3 km</option>
                  </select>
                ) : (
                  <span className={`field-value ${!profile.service_radius ? "empty" : ""}`}>
                    {profile.service_radius ? `${profile.service_radius} km` : "—"}
                  </span>
                )}
              </div>
            </>
          )}
        </Section>

        {/* ══ FOOD DETAILS ══ */}
        <Section
          icon="🍽️"
          title="Food Details"
          onSave={makeSaver(["pure_veg","non_veg","jain_food","satvik","meal_type","daily_capacity"])}
          saving={saving}
        >
          {(editing) => (
            <>
              <div className="field-item">
                <span className="field-label">Food Type</span>
                <div className="chip-group">
                  {FOOD_OPTIONS.map(({ key, label }) => (
                    <span
                      key={key}
                      className={`chip green ${draft[key] ? "active" : ""} ${!editing ? "readonly" : ""}`}
                      onClick={() => editing && set(key, !draft[key])}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="section-divider" />

              <div className="field-item">
                <span className="field-label">Meal Type</span>
                <div className="chip-group">
                  {[
                    { key: "breakfast", icon: "🌅" },
                    { key: "lunch",     icon: "☀️"  },
                    { key: "dinner",    icon: "🌙" },
                  ].map(({ key, icon }) => (
                    <span
                      key={key}
                      className={`chip ${draft.meal_type?.[key] ? "active" : ""} ${!editing ? "readonly" : ""}`}
                      onClick={() => editing && toggleMeal(key)}
                    >
                      {icon} {key.charAt(0).toUpperCase() + key.slice(1)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="section-divider" />

              <div className="field-item">
                <span className="field-label">Daily Capacity (tiffins)</span>
                {editing ? (
                  <input
                    className="vsp-input"
                    type="number"
                    value={draft.daily_capacity || ""}
                    onChange={(e) => set("daily_capacity", e.target.value)}
                    placeholder="e.g. 50"
                    style={{ width: 180 }}
                  />
                ) : (
                  <div className="capacity-bar-wrap">
                    <div className="capacity-bar">
                      <div className="capacity-fill" style={{ width: `${capacityPct}%` }} />
                    </div>
                    <span className="capacity-num">
                      {profile.daily_capacity || "—"} / day
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </Section>

        {/* ══ BANK DETAILS ══ */}
        <Section
          icon="🏦"
          title="Bank Details"
          onSave={makeSaver(["account_holder","account_number","ifsc","bank_name","branch"])}
          saving={saving}
        >
          {(editing) => (
            <>
              {/* View mode: mini bank card */}
              {!editing && (
                <div className="bank-card-visual">
                  <div className="bank-card-label">Account Number</div>
                  <div className="bank-card-num">
                    {profile.account_number
                      ? `•••• •••• ${profile.account_number.slice(-4)}`
                      : "•••• •••• ••••"}
                  </div>
                  <div className="bank-card-row">
                    <div>
                      <div className="bank-card-label">Account Holder</div>
                      <div className="bank-card-holder">{profile.account_holder || "—"}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="bank-card-label">Bank</div>
                      <div className="bank-card-bank">
                        {profile.bank_name || "—"}
                       {profile.branch_name ? ` · ${profile.branch_name}` : ""}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!editing && (
                <div className="field-row">
                  <Field label="IFSC Code" value={profile.ifsc_code} mono />
<Field label="Branch" value={profile.branch_name} />
                </div>
              )}

              {/* Edit mode */}
              {editing && (
                <>
                  <div className="field-row">
                    <div className="field-item">
                      <span className="field-label">Account Holder Name</span>
                      <input
                        className="vsp-input"
                        value={draft.account_holder || ""}
                        onChange={(e) => set("account_holder", e.target.value)}
                        placeholder="Account Holder Name"
                      />
                    </div>
                    <div className="field-item">
                      <span className="field-label">Account Number</span>
                      <input
                        className="vsp-input"
                        value={draft.account_number || ""}
                        onChange={(e) => set("account_number", e.target.value)}
                        placeholder="Account Number"
                      />
                    </div>
                  </div>

                  <div className="field-row">
                    <div className="field-item">
                      <span className="field-label">IFSC Code</span>
                      <input
                        className="vsp-input"
                        value={draft.ifsc || ""}
                        onChange={(e) => handleIfscChange(e.target.value)}
                        placeholder="e.g. SBIN0001234"
                        maxLength={11}
                      />
                      {ifscFetched && draft.bank_name && (
                        <div className="ifsc-fetched">
                          ✓ {draft.bank_name}
                          {draft.branch ? ` · ${draft.branch}` : ""}
                        </div>
                      )}
                    </div>
                    <div className="field-item">
                      <span className="field-label">Bank Name (auto-filled)</span>
                      <input
                        className="vsp-input"
                        value={draft.bank_name || ""}
                        readOnly
                        placeholder="Auto-filled from IFSC"
                      />
                    </div>
                  </div>

                  <div className="field-item">
                    <span className="field-label">Branch (auto-filled)</span>
                    <input
                      className="vsp-input"
                      value={draft.branch || ""}
                      readOnly
                      placeholder="Auto-filled from IFSC"
                    />
                  </div>
                </>
              )}
            </>
          )}
        </Section>

      </div>{/* end vsp-container */}

      {/* TOAST */}
      {toast.msg && (
        <div className={`toast ${toast.type === "error" ? "error" : ""}`}>
          {toast.msg}
        </div>
      )}
    </div>
  );
};

export default VendorShopProfile;
