import { useState } from "react";
import "./profile.css";
import { useNavigate } from "react-router-dom";

const Profile = () => {
  const navigate = useNavigate();

  const [user] = useState(() => {
    try { return JSON.parse(localStorage.getItem("user")); }
    catch { return null; }
  });

  const [showLogout, setShowLogout] = useState(false);
  const [editing,    setEditing]    = useState(false);
  const [saving,     setSaving]     = useState(false);
  const [toast,      setToast]      = useState(null);

  /* editable fields */
  const [fields, setFields] = useState(() => ({
    firstName: user?.name?.split(" ")[0] || "",
    lastName:  user?.name?.split(" ")[1] || "",
    email:     user?.email   || "",
    country:   user?.country || "India",
    state:     user?.state   || "Maharashtra",
    zip:       user?.zip     || "440001",
  }));

  if (!user) return <p style={{ padding: 20 }}>User not logged in</p>;

  const initial = user.name?.charAt(0).toUpperCase();

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        "https://messatoweb-beryl.vercel.app/api/vendor/profile",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ownerName: `${fields.firstName} ${fields.lastName}`.trim(),
            email:     fields.email,
            country:   fields.country,
            state:     fields.state,
            zip:       fields.zip,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Save failed");

      /* update localStorage name */
      const stored = JSON.parse(localStorage.getItem("user") || "{}");
      stored.name = `${fields.firstName} ${fields.lastName}`.trim();
      localStorage.setItem("user", JSON.stringify(stored));

      setEditing(false);
      showToast(
        data.requiresApproval
          ? "Profile submitted — waiting for admin approval"
          : "Profile updated successfully ✓",
        "success"
      );
    } catch (err) {
      showToast(err.message || "Something went wrong", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    /* reset fields back to original */
    setFields({
      firstName: user?.name?.split(" ")[0] || "",
      lastName:  user?.name?.split(" ")[1] || "",
      email:     user?.email   || "",
      country:   user?.country || "India",
      state:     user?.state   || "Maharashtra",
      zip:       user?.zip     || "440001",
    });
    setEditing(false);
  };

  const handleConfirmLogout = async () => {
    try {
      await fetch("https://messatoweb-beryl.vercel.app/api/auth/logout", {
        method: "POST",
        credentials: "include",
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

  return (
    <div className="upr-wrapper">

      {/* Toast */}
      {toast && (
        <div className={`upr-toast upr-toast-${toast.type}`}>
          {toast.type === "success" ? "✅" : "❌"} {toast.msg}
        </div>
      )}

      {/* TOP CARD */}
      <div className="upr-card">
        <div className="upr-header">
          <div className="upr-avatar">{initial}</div>
          <div>
            <h3 className="upr-name">{fields.firstName} {fields.lastName}</h3>
            <p className="upr-location">{fields.state}, {fields.country}</p>
          </div>

          {/* Edit / Save / Cancel buttons */}
          {!editing ? (
            <button className="upr-edit-btn" onClick={() => setEditing(true)}>
              ✏ Edit
            </button>
          ) : (
            <div className="upr-edit-actions">
              <button className="upr-cancel-btn" onClick={handleCancel} disabled={saving}>
                Cancel
              </button>
              <button className="upr-save-btn" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          )}
        </div>

        {/* DETAILS */}
        <div className="upr-grid">
          <div>
            <h4 className="upr-section-title">Personal Information</h4>

            <label className="upr-label">First Name</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.firstName}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, firstName: e.target.value }))}
            />

            <label className="upr-label">Last Name</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.lastName}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, lastName: e.target.value }))}
            />

            <label className="upr-label">Email Address</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.email}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, email: e.target.value }))}
            />
          </div>

          <div>
            <h4 className="upr-section-title">Address</h4>

            <label className="upr-label">Country</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.country}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, country: e.target.value }))}
            />

            <label className="upr-label">State</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.state}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, state: e.target.value }))}
            />

            <label className="upr-label">Zip Code</label>
            <input
              className={`upr-input${editing ? " upr-input-active" : ""}`}
              value={fields.zip}
              readOnly={!editing}
              onChange={e => setFields(f => ({ ...f, zip: e.target.value }))}
            />
          </div>
        </div>

        <button className="upr-logout-link" onClick={() => setShowLogout(true)}>
          Log Out
        </button>
      </div>

      {/* LOGOUT MODAL */}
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

