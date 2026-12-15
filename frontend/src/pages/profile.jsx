import { useState, useEffect } from "react";
import "./profile.css";
import { useNavigate } from "react-router-dom";
import { API_ORIGIN } from "../utils/api";

/* ── tiny helpers ── */
const BASE = API_ORIGIN;
const docUrl = (path) => {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${BASE}/${path.replace(/^\//, "")}`;
};

const SECTION = ({ title, icon, children }) => (
  <div className="upr-section">
    <h4 className="upr-section-title">
      <span className="upr-section-icon">{icon}</span> {title}
    </h4>
    {children}
  </div>
);

const Field = ({ label, value, editing, onChange, type = "text", readOnly = false }) => (
  <div className="upr-field">
    <label className="upr-label">{label}</label>
    <input
      className={`upr-input${editing && !readOnly ? " upr-input-active" : ""}`}
      type={type}
      value={value || ""}
      readOnly={!editing || readOnly}
      onChange={(e) => onChange && onChange(e.target.value)}
    />
  </div>
);

const DocCard = ({ label, url, filename }) => {
  const isImage = url && /\.(jpe?g|png|webp|gif)$/i.test(url);
  const isPDF   = url && /\.pdf$/i.test(url);

  return (
    <div className="upr-doc-card">
      <div className="upr-doc-preview">
        {url ? (
          isImage ? (
            <img src={url} alt={label} className="upr-doc-img" />
          ) : isPDF ? (
            <div className="upr-doc-pdf-icon">
              <span className="upr-pdf-badge">PDF</span>
              <p className="upr-doc-name">{filename || label}</p>
            </div>
          ) : (
            <div className="upr-doc-file-icon">
              <span>📄</span>
              <p className="upr-doc-name">{filename || label}</p>
            </div>
          )
        ) : (
          <div className="upr-doc-empty">
            <span className="upr-doc-empty-icon">📋</span>
            <p className="upr-doc-empty-text">Not uploaded</p>
          </div>
        )}
      </div>
      <div className="upr-doc-footer">
        <span className="upr-doc-label">{label}</span>
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="upr-doc-view-btn">
            View ↗
          </a>
        )}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════
   MAIN COMPONENT
═══════════════════════════════════════════════════ */
const Profile = () => {
  const navigate = useNavigate();

  const [user] = useState(() => {
    try { return JSON.parse(localStorage.getItem("user")); }
    catch { return null; }
  });
  const role = localStorage.getItem("role") || "user";
  const isVendor = role === "vendor";

  const [profile,     setProfile]     = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [showLogout,  setShowLogout]  = useState(false);
  const [editing,     setEditing]     = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [toast,       setToast]       = useState(null);

  /* editable fields */
  const [fields, setFields] = useState({
    firstName: "",
    lastName:  "",
    email:     "",
    mobile:    "",
    altMobile: "",
    country:   "India",
    state:     "Maharashtra",
    zip:       "",
    town:      "",
    shopName:  "",
    description: "",
  });

  /* ── fetch full profile from API ── */
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const token = localStorage.getItem("token");
        if (!token) { setLoading(false); return; }

        if (isVendor) {
          const res = await fetch(`${BASE}/api/vendor/profile`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = await res.json();
          if (res.ok && data) {
            setProfile(data);
            const nameParts = (data.owner_name || "").split(" ");
            setFields({
              firstName:   nameParts[0] || "",
              lastName:    nameParts.slice(1).join(" ") || "",
              email:       data.email        || "",
              mobile:      data.mobile       || "",
              altMobile:   data.alt_mobile   || "",
              country:     data.country      || "India",
              state:       data.state        || data.town || "Maharashtra",
              zip:         data.pincode      || "",
              town:        data.town         || "",
              shopName:    data.shop_name    || "",
              description: data.description || "",
            });
          }
        } else {
          const res = await fetch(`${BASE}/api/user/profile`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = await res.json();
          if (res.ok && data) {
            setProfile(data);
            const nameParts = (data.name || "").split(" ");
            setFields({
              firstName:   nameParts[0] || "",
              lastName:    nameParts.slice(1).join(" ") || "",
              email:       data.email       || "",
              mobile:      data.user_number || "",
              altMobile:   "",
              country:     "India",
              state:       "Maharashtra",
              zip:         "",
              town:        data.location    || "",
              shopName:    "",
              description: data.food_type   || "Veg",
            });
          }
        }
      } catch (err) {
        console.error("Profile fetch error", err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [isVendor]);

  if (!user && !isVendor) return <p style={{ padding: 20 }}>User not logged in</p>;
  if (loading) return (
    <div className="upr-loader-wrapper">
      <div className="upr-spinner" />
      <p>Loading profile…</p>
    </div>
  );

  const initial = (fields.firstName || user?.name || "?").charAt(0).toUpperCase();

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem("token");
      if (isVendor) {
        const res = await fetch(`${BASE}/api/vendor/profile`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ownerName:   `${fields.firstName} ${fields.lastName}`.trim(),
            email:       fields.email,
            mobile:      fields.mobile,
            alt_mobile:  fields.altMobile,
            country:     fields.country,
            state:       fields.state,
            zip:         fields.zip,
            town:        fields.town,
            shopName:    fields.shopName,
            description: fields.description,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Save failed");

        setEditing(false);
        showToast(
          data.requiresApproval
            ? "Profile submitted — waiting for admin approval"
            : "Profile updated successfully ✓",
          "success"
        );
      } else {
        const fullName = `${fields.firstName} ${fields.lastName}`.trim();
        const res = await fetch(`${BASE}/api/user/profile`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: fullName,
            user_number: fields.mobile,
            location: fields.town,
            food_type: fields.description || "Veg",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Save failed");

        const stored = JSON.parse(localStorage.getItem("user") || "{}");
        stored.name = fullName;
        localStorage.setItem("user", JSON.stringify(stored));
        setEditing(false);
        showToast("Profile updated successfully ✓", "success");
      }
    } catch (err) {
      showToast(err.message || "Something went wrong", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (profile) {
      const nameParts = (profile.owner_name || "").split(" ");
      setFields({
        firstName:   nameParts[0] || "",
        lastName:    nameParts.slice(1).join(" ") || "",
        email:       profile.email        || "",
        mobile:      profile.mobile       || "",
        altMobile:   profile.alt_mobile   || "",
        country:     profile.country      || "India",
        state:       profile.state        || profile.town || "Maharashtra",
        zip:         profile.pincode      || "",
        town:        profile.town         || "",
        shopName:    profile.shop_name    || "",
        description: profile.description  || "",
      });
    }
    setEditing(false);
  };

  const handleConfirmLogout = async () => {
    try {
      await fetch(`${BASE}/api/auth/logout`, {
        method: "POST", credentials: "include",
      });
    } catch (err) {
      console.error("Logout API failed", err);
    } finally {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      setShowLogout(false);
      navigate("/user-login", { replace: true });
    }
  };

  /* ── document URLs ── */
  const docs = {
    aadhaar:  docUrl(profile?.aadhaar_doc),
    pan:      docUrl(profile?.pan_doc),
    fssai:    docUrl(profile?.fssai_certificate),
    gst:      docUrl(profile?.gst_certificate),
    shopAct:  docUrl(profile?.shop_act_license),
    profileImage: docUrl(profile?.profile_image),
  };

  return (
    <div className="upr-wrapper">

      {/* Toast */}
      {toast && (
        <div className={`upr-toast upr-toast-${toast.type}`}>
          {toast.type === "success" ? "✅" : "❌"} {toast.msg}
        </div>
      )}

      <div className="upr-card">

        {/* ── TOP HEADER ── */}
        <div className="upr-header">
          <div className="upr-avatar">
            {docs.profileImage
              ? <img src={docs.profileImage} alt="avatar" className="upr-avatar-img" />
              : initial}
          </div>
          <div className="upr-header-info">
            <h3 className="upr-name">{fields.firstName} {fields.lastName}</h3>
            {fields.shopName && <p className="upr-shop-name">🏪 {fields.shopName}</p>}
            <p className="upr-location">📍 {fields.town || fields.state}, India</p>
          </div>

          {!editing ? (
            <button className="upr-edit-btn" onClick={() => setEditing(true)}>✏ Edit</button>
          ) : (
            <div className="upr-edit-actions">
              <button className="upr-cancel-btn" onClick={handleCancel} disabled={saving}>Cancel</button>
              <button className="upr-save-btn"   onClick={handleSave}   disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          )}
        </div>

        {/* ── BODY GRID ── */}
        <div className="upr-body">

          {/* ── PERSONAL INFO ── */}
          <SECTION title="Personal Information" icon="👤">
            <div className="upr-row">
              <Field label="First Name"  value={fields.firstName}  editing={editing} onChange={v => setFields(f => ({ ...f, firstName: v }))} />
              <Field label="Last Name"   value={fields.lastName}   editing={editing} onChange={v => setFields(f => ({ ...f, lastName: v }))} />
            </div>
            <div className="upr-row">
              <Field label="Email Address" value={fields.email} editing={editing} onChange={v => setFields(f => ({ ...f, email: v }))} />
              <Field label="Mobile Number" value={fields.mobile} editing={editing} onChange={v => setFields(f => ({ ...f, mobile: v }))} />
            </div>
            <div className="upr-row">
              <Field label="Alternate Mobile Number" value={fields.altMobile} editing={editing} onChange={v => setFields(f => ({ ...f, altMobile: v }))} />
              <Field label="Shop / Business Name" value={fields.shopName} editing={editing} onChange={v => setFields(f => ({ ...f, shopName: v }))} />
            </div>
            <div className="upr-field">
              <label className="upr-label">Description</label>
              <textarea
                className={`upr-input upr-textarea${editing ? " upr-input-active" : ""}`}
                value={fields.description}
                readOnly={!editing}
                onChange={e => setFields(f => ({ ...f, description: e.target.value }))}
                rows={3}
              />
            </div>
          </SECTION>

          {/* ── ADDRESS ── */}
          <SECTION title="Address" icon="📍">
            <div className="upr-row">
              <Field label="Town / City"  value={fields.town}    editing={editing} onChange={v => setFields(f => ({ ...f, town: v }))} />
              <Field label="State"        value={fields.state}   editing={editing} onChange={v => setFields(f => ({ ...f, state: v }))} />
            </div>
            <div className="upr-row">
              {/* <Field label="Pincode"      value={fields.zip}     editing={editing} onChange={v => setFields(f => ({ ...f, zip: v }))} /> */}
              <Field label="Country"      value={fields.country} editing={editing} onChange={v => setFields(f => ({ ...f, country: v }))} />
            </div>
          </SECTION>

          {/* ── BANK DETAILS (read-only) ── */}
          <SECTION title="Bank Details" icon="🏦">
            <div className="upr-info-note">ℹ Bank details can only be updated via the onboarding form or by contacting support.</div>
            <div className="upr-row">
              <Field label="Account Holder"  value={profile?.account_holder} editing={false} />
              <Field label="Bank Name"        value={profile?.bank_name}      editing={false} />
            </div>
            <div className="upr-row">
              <Field label="Account Number"  value={profile?.account_number} editing={false} />
              <Field label="IFSC Code"        value={profile?.ifsc_code}      editing={false} />
            </div>
            <div className="upr-row">
              <Field label="Branch Name"     value={profile?.branch_name}    editing={false} />
            </div>
          </SECTION>

          {/* ── IDENTITY NUMBERS (read-only) ── */}
          <SECTION title="Identity & Compliance" icon="🪪">
            <div className="upr-info-note">ℹ Aadhaar and PAN numbers are masked for security and cannot be edited here.</div>
            <div className="upr-row">
              <Field label="Aadhaar Number" value={profile?.aadhaar_number ? "XXXX-XXXX-" + String(profile.aadhaar_number).slice(-4) : "Not provided"} editing={false} />
              <Field label="PAN Number"     value={profile?.pan_number     ? String(profile.pan_number).slice(0,2) + "XXXXX" + String(profile.pan_number).slice(-2) : "Not provided"} editing={false} />
            </div>
            <div className="upr-row">
              <Field label="FSSAI Number"   value={profile?.fssai_number || "Not provided"} editing={false} />
            </div>
          </SECTION>

          {/* ── UPLOADED DOCUMENTS ── */}
          <SECTION title="Uploaded Documents" icon="📄">
            <div className="upr-docs-grid">
              <DocCard label="Aadhaar Card"      url={docs.aadhaar}  filename="aadhaar_doc" />
              <DocCard label="PAN Card"           url={docs.pan}      filename="pan_doc" />
              <DocCard label="FSSAI Certificate"  url={docs.fssai}    filename="fssai_certificate" />
              <DocCard label="GST Certificate"    url={docs.gst}      filename="gst_certificate" />
              <DocCard label="Shop Act License"   url={docs.shopAct}  filename="shop_act_license" />
            </div>
          </SECTION>

        </div>{/* end upr-body */}

        <button className="upr-logout-link" onClick={() => setShowLogout(true)}>
          Log Out
        </button>
      </div>

      {/* ── LOGOUT MODAL ── */}
      {showLogout && (
        <div className="upr-backdrop">
          <div className="upr-modal">
            <button className="upr-modal-close" onClick={() => setShowLogout(false)}>✕</button>
            <h3 className="upr-modal-title">Log Out?</h3>
            <p className="upr-modal-text">Are you sure you want to log out?</p>
            <button className="upr-confirm-logout" onClick={handleConfirmLogout}>LOG OUT</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Profile;
