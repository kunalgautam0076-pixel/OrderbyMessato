import "./navbar.css";
import { useNavigate, useLocation } from "react-router-dom";
import { useState, useRef, useEffect, useMemo } from "react";
import {
  FaBoxOpen, FaShoppingCart, FaStore, FaSignOutAlt,
  FaMotorcycle, FaEdit,
} from "react-icons/fa";
import { CiBellOn, CiLocationOn } from "react-icons/ci";
import { MdDashboard, MdClose, MdSave, MdMyLocation } from "react-icons/md";
import { IoSettingsSharp } from "react-icons/io5";
import { useCart } from "./useCart";
import CartDrawer from "./CartDrawer";

/* ─────────────────────────────────────────────────────
   ROLE DETECTION
───────────────────────────────────────────────────── */
const getRole = () => {
  try {
    const v = localStorage.getItem("vendor");
    if (v && JSON.parse(v)?.id) return "vendor";
    const u = localStorage.getItem("user");
    if (u && JSON.parse(u)?.id) return "user";
    return null;
  } catch { return null; }
};

/* ─────────────────────────────────────────────────────
   LOCATION HELPERS
───────────────────────────────────────────────────── */
const LOCATION_KEY = "USER_LOCATION";

const getStoredLocation = () => {
  try {
    const raw = localStorage.getItem(LOCATION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

const saveLocation = (data) => {
  localStorage.setItem(LOCATION_KEY, JSON.stringify({ ...data, timestamp: Date.now() }));
  window.dispatchEvent(new CustomEvent("locationChanged", { detail: data }));
};

const reverseGeocode = async (lat, lng) => {
  const res  = await fetch(`https://messatoweb-beryl.vercel.app/api/location/reverse-geocode?lat=${lat}&lng=${lng}`);
  const data = await res.json();
  const area = data.address?.suburb || data.address?.neighbourhood || data.address?.village || "";
  const city = data.address?.city   || data.address?.town          || data.address?.state_district || "";
  return { address: `${area || "Area"}, ${city}`, lat, lng };
};

/* ─────────────────────────────────────────────────────
   ROOT NAVBAR
───────────────────────────────────────────────────── */
const Navbar = () => {
  useLocation();

  // Keep role in state so any event triggers a re-render
  const role = getRole();

  // Re-check on explicit auth-changed event (same-tab login/logout)
  // and on storage changes from other tabs
  useEffect(() => {
    const refresh = () => getRole();
    const onStorage = (e) => {
      if (e.key === "vendor" || e.key === "user" || e.key === null) refresh();
    };
    window.addEventListener("auth-changed", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("auth-changed", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  if (role === "vendor") {
    const vendor = (() => { try { return JSON.parse(localStorage.getItem("vendor")); } catch { return {}; } })();
    return <VendorNavbar vendor={vendor} />;
  }

  const user = (() => { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } })();
  return <UserNavbar user={user} />;
};

/* ═══════════════════════════════════════════════════
   USER NAVBAR
═══════════════════════════════════════════════════ */
const UserNavbar = ({ user }) => {
  const navigate     = useNavigate();
  const locationPath = useLocation().pathname;
  const token        = localStorage.getItem("token");
  const isLoggedIn   = Boolean(user);

  const { cart, cartOpen, setCartOpen } = useCart();
 const cartCount = useMemo(() => {
  const allItems = Object.values(cart).flat();
  return allItems.reduce((t, i) => t + i.quantity, 0);
}, [cart]);

  const ordersKey   = user ? `orders_${user.id}` : null;
  const ordersCount = useMemo(() => {
    if (!ordersKey) return 0;
    return (JSON.parse(localStorage.getItem(ordersKey)) || []).length;
  }, [ordersKey]);

  const [notifications, setNotifications]         = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const unreadCount = useMemo(() => notifications.filter(n => !n.is_read).length, [notifications]);

  const [showLocationModal, setShowLocationModal] = useState(false);
  const [searchQuery, setSearchQuery]             = useState("");
  const [suggestions, setSuggestions]             = useState([]);
  const [showUserMenu, setShowUserMenu]           = useState(false);
  const [loggingOut, setLoggingOut]               = useState(false);

  // Location + detection state
  const [location, setLocation]         = useState(() => {
    const stored = getStoredLocation();
    if (stored?.address) return stored.address;
    return user?.location || null;
  });
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [locFetched, setLocFetched]     = useState(false);

  const userMenuRef     = useRef(null);
  const notificationRef = useRef(null);
  const userInitial     = user?.name?.charAt(0).toUpperCase() || "";

  /* AUTO-DETECT on mount if no stored location */
 useEffect(() => {
  const detectLocation = () => {
    if (getStoredLocation()?.address) return;
    if (!navigator.geolocation) return;

    setDetectingLoc(true);

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const locationData = await reverseGeocode(coords.latitude, coords.longitude);
          saveLocation(locationData);
          setLocation(locationData.address);
          setLocFetched(true);
          setTimeout(() => setDetectingLoc(false), 2200);
        } catch {
          setDetectingLoc(false);
        }
      },
      () => setDetectingLoc(false),
      { enableHighAccuracy: true }
    );
  };

  detectLocation();
}, []);

  /* Listen for manual location changes from anywhere */
  useEffect(() => {
    const handler = e => { if (e.detail?.address) setLocation(e.detail.address); };
    window.addEventListener("locationChanged", handler);
    return () => window.removeEventListener("locationChanged", handler);
  }, []);

  /* Fetch notifications */
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    let alive = true;
    (async () => {
      try {
        const res  = await fetch(`https://messatoweb-beryl.vercel.app/api/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (alive) setNotifications(Array.isArray(data) ? data : []);
      } catch { if (alive) setNotifications([]); }
    })();
    return () => { alive = false; };
  }, [locationPath, isLoggedIn, token]);

  const markAllAsRead = async () => {
    await Promise.all(
      notifications.filter(n => !n.is_read).map(n =>
        fetch(`https://messatoweb-beryl.vercel.app/api/notifications/${n.id}/read`, {
          method: "PUT", headers: { Authorization: `Bearer ${token}` },
        })
      )
    );
  };

  useEffect(() => {
    const handler = e => {
      if (notificationRef.current && !notificationRef.current.contains(e.target)) setShowNotifications(false);
      if (userMenuRef.current    && !userMenuRef.current.contains(e.target))       setShowUserMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleDetectLocation = () => {
    if (!navigator.geolocation) { alert("Geolocation not supported"); return; }
    setDetectingLoc(true);
    setLocFetched(false);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const locationData = await reverseGeocode(coords.latitude, coords.longitude);
          saveLocation(locationData);
          setLocation(locationData.address);
          setLocFetched(true);
          setShowLocationModal(false);
          setTimeout(() => setDetectingLoc(false), 2200);
        } catch { setDetectingLoc(false); alert("Location fetch failed"); }
      },
      () => { setDetectingLoc(false); alert("Permission denied"); },
      { enableHighAccuracy: true }
    );
  };

  const searchAddress = async (query) => {
    if (!query.trim()) { setSuggestions([]); return; }
    try {
      const res  = await fetch(`https://messatoweb-beryl.vercel.app/api/location/search-location?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setSuggestions(data.map(i => ({ display_name: i.display_name, lat: i.lat, lng: i.lon })));
    } catch { setSuggestions([]); }
  };

  useEffect(() => {
    const t = setTimeout(() => { if (searchQuery) searchAddress(searchQuery); }, 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const handleSelectAddress = (place) => {
    const locationData = { address: place.display_name, lat: Number(place.lat), lng: Number(place.lng) };
    setLocation(place.display_name);
    setSuggestions([]);
    saveLocation(locationData);
    setShowLocationModal(false);
  };

  const handleLogout = () => {
    if (!window.confirm("Are you sure you want to logout?")) return;
    setLoggingOut(true);
    setTimeout(() => {
      localStorage.clear();
      setLoggingOut(false);
      window.dispatchEvent(new Event("auth-changed"));
      navigate("/", { replace: true });
    }, 1200);
  };

  return (
    <>
      {/* ── LOCATION DETECTION TOAST ── */}
      {detectingLoc && (
        <div className={`loc-toast ${locFetched ? "loc-toast--done" : "loc-toast--detecting"}`}>
          {locFetched
            ? <><span className="loc-toast-icon">✅</span> Location set to <strong>{location}</strong></>
            : <><span className="loc-spinner" /> Detecting your location…</>
          }
        </div>
      )}

      <nav className="navbar navbar--user">
        {/* LEFT */}
        <div className="nav-left">
          <div className="nav-logo" onClick={() => navigate(isLoggedIn ? "/user-dashboard" : "/")}>Messato</div>
          <div className="delivery-section" onClick={() => setShowLocationModal(true)}>
            <span className="delivery-label">Delivery to</span>
            <div className="delivery-address">
              <CiLocationOn className="delivery-loc-icon" />
              <span className="location-text">{location || "Set location"}</span>
              <span className="arrow">▼</span>
            </div>
          </div>
        </div>

        {/* CENTER */}
        <div className="nav-center">
          <div className="search-bar">
            <input className="search-input-main" placeholder="Search for Tiffins" />
          </div>
        </div>

        {/* RIGHT */}
        <div className="nav-right">
          {!isLoggedIn ? (
            <button className="login-btn user-login" onClick={() => navigate("/user-login")}>Login</button>
          ) : (
            <div className="nav-icons-wrapper">
              <button className={`nav-icon ${showNotifications ? "active" : ""}`}
                onClick={() => { setShowNotifications(p => !p); markAllAsRead(); }}>
                <CiBellOn />
                {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
              </button>

              <button className="nav-icon" onClick={() => navigate("/my-orders")}>
                <FaBoxOpen />
                {ordersCount > 0 && <span className="badge">{ordersCount}</span>}
              </button>

              <button className="nav-icon" onClick={() => setCartOpen(true)}>
                <FaShoppingCart />
                {cartCount > 0 && <span className="badge">{cartCount}</span>}
              </button>
              <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

              <div className="user-menu" ref={userMenuRef}>
                <button className="user-initial-btn" onClick={() => setShowUserMenu(p => !p)}>
                  {userInitial}
                </button>
                {showUserMenu && (
                  <div className="user-dropdown">
                    <div onClick={() => navigate("/Profile")}>Profile</div>
                    <div onClick={() => navigate("/user-dashboard")}>Dashboard</div>
                    <div className="logout" onClick={handleLogout}>Logout</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* LOCATION MODAL */}
      {showLocationModal && (
        <div className="location-overlay">
          <div className="location-modal">
            <div className="modal-header">
              <h3>Change Location</h3>
              <span onClick={() => setShowLocationModal(false)}>✕</span>
            </div>
            <div className="location-top">
              <button className="detect-btn" onClick={handleDetectLocation}>
                <MdMyLocation style={{ marginRight: 6 }} />
                {detectingLoc && !locFetched ? "Detecting…" : "Detect my location"}
              </button>
              <div className="or-divider">OR</div>
              <input type="text" placeholder="Search area..." value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)} className="search-input" />
            </div>
            {suggestions.length > 0 && (
              <div className="suggestion-list">
                {suggestions.map(item => (
                  <div key={`${item.lat}-${item.lng}`} className="suggestion-item"
                    onClick={() => handleSelectAddress(item)}>
                    <div className="location-icon"><CiLocationOn /></div>
                    <div>
                      <strong>{item.display_name.split(",")[0]}</strong>
                      <p>{item.display_name}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showNotifications && (
        <div className="notification-float" ref={notificationRef}>
          <div className="notification-header">Notifications</div>
          {!notifications.length
            ? <p className="empty">No notifications</p>
            : notifications.map(n => (
              <div key={n.id} className={`notification-item ${n.is_read ? "" : "unread"}`}>
                <p>{n.message}</p>
              </div>
            ))}
        </div>
      )}

      {loggingOut && (
        <div className="logout-overlay">
          <div className="logout-box"><div className="spinner" /><p>Logging out…</p></div>
        </div>
      )}
    </>
  );
};

/* ═══════════════════════════════════════════════════
   VENDOR NAVBAR
   Light theme · Logo · Status pill · Bell · Settings · Avatar
═══════════════════════════════════════════════════ */
const VendorNavbar = ({ vendor: initialVendor }) => {
  const navigate = useNavigate();
  const token    = localStorage.getItem("token");

  const [vendor, setVendor]             = useState(initialVendor || {});
  const [isActive, setIsActive]         = useState(Boolean(initialVendor?.is_active));
  const [toggling, setToggling]         = useState(false);
  const [notifications, setNotifs]      = useState([]);
  const [showNotif, setShowNotif]       = useState(false);
  const [showMenu, setShowMenu]         = useState(false);
  const [loggingOut, setLoggingOut]     = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [mealStatus, setMealStatus]     = useState({
    breakfast: Boolean(initialVendor?.breakfast),
    lunch:     Boolean(initialVendor?.lunch),
    dinner:    Boolean(initialVendor?.dinner),
  });

  const [settings, setSettings] = useState({
    shop_name:    initialVendor?.shop_name    || "",
    owner_name:   initialVendor?.owner_name   || "",
    phone:        initialVendor?.phone        || "",
    location:     initialVendor?.location     || "",
    city:         initialVendor?.city         || "",
    area:         initialVendor?.area         || "",
    food_type:    initialVendor?.food_type    || "veg",
    service_type: (() => {
      const st = initialVendor?.service_type;
      if (Array.isArray(st)) return st;
      if (typeof st === "string") { try { return JSON.parse(st); } catch { return []; } }
      return [];
    })(),
    distance: initialVendor?.distance || "",
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved,  setSettingsSaved]  = useState(false);

  const notifRef    = useRef(null);
  const menuRef     = useRef(null);
  const shopInitial = vendor?.shop_name?.charAt(0).toUpperCase() || "V";
  const unreadCount = useMemo(() => notifications.filter(n => !n.is_read).length, [notifications]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    (async () => {
      try {
        const res  = await fetch(`https://messatoweb-beryl.vercel.app/api/vendor/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (alive) setNotifs(Array.isArray(data) ? data : []);
      } catch { if (alive) setNotifs([]); }
    })();
    return () => { alive = false; };
  }, [token]);

  useEffect(() => {
    const handler = e => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotif(false);
      if (menuRef.current  && !menuRef.current.contains(e.target))  setShowMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleAvailability = async () => {
    if (toggling) return;
    setToggling(true);
    const newVal = !isActive;
    try {
      const res = await fetch(`https://messatoweb-beryl.vercel.app/api/vendor/toggle-active`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_active: newVal ? 1 : 0 }),
      });
      if (res.ok) {
        setIsActive(newVal);
        const updated = { ...vendor, is_active: newVal ? 1 : 0 };
        setVendor(updated);
        localStorage.setItem("vendor", JSON.stringify(updated));
      }
    } catch {
      alert("Failed to update status. Please try again.");
    } finally { setToggling(false); }
  };

  const toggleMeal = async (meal) => {
    const newVal = !mealStatus[meal];
    try {
      const res = await fetch(`https://messatoweb-beryl.vercel.app/api/vendor/toggle-meal`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ meal, value: newVal ? 1 : 0 }),
      });
      if (res.ok) {
        setMealStatus(prev => ({ ...prev, [meal]: newVal }));
        const updated = { ...vendor, [meal]: newVal ? 1 : 0 };
        setVendor(updated);
        localStorage.setItem("vendor", JSON.stringify(updated));
      }
    } catch {
      alert(`Failed to update ${meal} status. Please try again.`);
    }
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch(`https://messatoweb-beryl.vercel.app/api/vendor/update-profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        const updated = { ...vendor, ...settings };
        setVendor(updated);
        localStorage.setItem("vendor", JSON.stringify(updated));
        setSettingsSaved(true);
        setTimeout(() => { setSettingsSaved(false); setShowSettings(false); }, 1500);
      }
    } catch {
      setSettingsSaved(false);
      alert("Failed to save settings. Please try again.");
    } finally { setSavingSettings(false); }
  };

  const handleLogout = () => {
    if (!window.confirm("Logout from vendor panel?")) return;
    setLoggingOut(true);
    setTimeout(() => {
      localStorage.removeItem("vendor");
      localStorage.removeItem("token");
      setLoggingOut(false);
      window.dispatchEvent(new Event("auth-changed"));
      navigate("/user-login", { replace: true });
    }, 1200);
  };

  return (
    <>
      {/* Light vendor navbar matching user navbar */}
      <nav className="navbar navbar--vendor">

        {/* LEFT */}
        <div className="nav-left">
          <div className="nav-logo" onClick={() => navigate("/vendor-dashboard")}>
            Messato
            <span className="vnd-badge">Vendor</span>
          </div>
          <div className="vnd-shop-pill">
            <FaStore className="vnd-shop-icon" />
            <div className="vnd-shop-text">
              <span className="vnd-shop-name">{vendor?.shop_name || "My Shop"}</span>
              <span className="vnd-owner-sub">{vendor?.owner_name}</span>
            </div>
          </div>
        </div>

        {/* RIGHT */}
        <div className="nav-right">
          <div className="nav-icons-wrapper">

            {/* Open / Closed pill */}
            <button
              className={`vnd-status-btn ${isActive ? "vnd-status-btn--open" : "vnd-status-btn--closed"} ${toggling ? "vnd-status-btn--busy" : ""}`}
              onClick={toggleAvailability}
              disabled={toggling}
            >
              <span className="vnd-status-dot" />
              {toggling ? "…" : isActive ? "Open" : "Closed"}
            </button>

            {/* Bell */}
            <button className={`nav-icon ${showNotif ? "active" : ""}`}
              onClick={() => setShowNotif(p => !p)}>
              <CiBellOn />
              {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
            </button>

            {/* Settings */}
            <button className={`nav-icon ${showSettings ? "active" : ""}`}
              onClick={() => setShowSettings(true)}>
              <IoSettingsSharp />
            </button>

            {/* Avatar */}
            <div className="user-menu" ref={menuRef}>
              <button className="user-initial-btn" onClick={() => setShowMenu(p => !p)}>
                {shopInitial}
              </button>
              {showMenu && (
                <div className="user-dropdown vnd-dropdown">
                  <div className="vnd-dropdown-top">
                    <span className="vnd-dropdown-name">{vendor?.shop_name}</span>
                    <span className={`vnd-status-pill-sm ${isActive ? "on" : "off"}`}>
                      {isActive ? "● Open" : "● Closed"}
                    </span>
                  </div>
                  <div onClick={() => { navigate("/vendor-profile"); setShowMenu(false); }}>
                    <FaEdit style={{ marginRight: 9 }} />Edit Profile
                  </div>
                  <div onClick={() => { navigate("/vendor-dashboard"); setShowMenu(false); }}>
                    <MdDashboard style={{ marginRight: 9 }} />Dashboard
                  </div>
                  <div className="logout" onClick={handleLogout}>
                    <FaSignOutAlt style={{ marginRight: 9 }} />Logout
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>
      </nav>

      {/* VENDOR NOTIFICATIONS */}
      {showNotif && (
        <div className="notification-float" ref={notifRef}>
          <div className="notification-header">
            🔔 Notifications
            {unreadCount > 0 && <span className="notif-count-badge">{unreadCount} new</span>}
          </div>
          {!notifications.length
            ? <p className="empty">No notifications yet</p>
            : notifications.map(n => (
              <div key={n.id} className={`notification-item ${n.is_read ? "" : "unread"}`}>
                <p>{n.message}</p>
              </div>
            ))}
        </div>
      )}

      {/* SETTINGS DRAWER */}
      {showSettings && (
        <div className="vnd-overlay" onClick={e => { if (e.target === e.currentTarget) setShowSettings(false); }}>
          <div className="vnd-drawer">
            <div className="vnd-drawer-header">
              <div>
                <h2>Outlet Settings</h2>
                <p>Manage your shop &amp; delivery details</p>
              </div>
              <button className="vnd-drawer-close" onClick={() => setShowSettings(false)}><MdClose /></button>
            </div>

            <div className="vnd-drawer-body">

              {/* Tiffin Availability — most-used, shown first */}
              <div className="vnd-section">
                <h3>🍱 Tiffin Availability</h3>
                <div className="vnd-meal-cards">
                  {[
                    { key: "breakfast", icon: "🌅", label: "Breakfast" },
                    { key: "lunch",     icon: "☀️", label: "Lunch"     },
                    { key: "dinner",    icon: "🌙", label: "Dinner"    },
                  ].map(({ key, icon, label }) => (
                    <div key={key}
                      className={`vnd-meal-card ${mealStatus[key] ? "on" : "off"}`}
                      onClick={() => toggleMeal(key)}>
                      <span className="vnd-meal-card-icon">{icon}</span>
                      <span className="vnd-meal-card-label">{label}</span>
                      <span className={`vnd-meal-card-tag ${mealStatus[key] ? "on" : "off"}`}>
                        {mealStatus[key] ? "Active" : "Off"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Shop Info */}
              <div className="vnd-section">
                <h3><FaStore style={{ marginRight: 6 }} />Shop Information</h3>
                <div className="vnd-grid">
                  <div className="vnd-field">
                    <label>Shop Name</label>
                    <input value={settings.shop_name}
                      onChange={e => setSettings(p => ({ ...p, shop_name: e.target.value }))}
                      placeholder="Your shop name" />
                  </div>
                  <div className="vnd-field">
                    <label>Owner Name</label>
                    <input value={settings.owner_name}
                      onChange={e => setSettings(p => ({ ...p, owner_name: e.target.value }))}
                      placeholder="Your full name" />
                  </div>
                  <div className="vnd-field">
                    <label>Phone</label>
                    <input value={settings.phone}
                      onChange={e => setSettings(p => ({ ...p, phone: e.target.value }))}
                      placeholder="+91 XXXXX XXXXX" />
                  </div>
                  <div className="vnd-field">
                    <label>Food Type</label>
                    <select value={settings.food_type}
                      onChange={e => setSettings(p => ({ ...p, food_type: e.target.value }))}>
                      <option value="veg">Veg Only</option>
                      <option value="nonveg">Non-Veg Only</option>
                      <option value="both">Both</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Location */}
              <div className="vnd-section">
                <h3><CiLocationOn style={{ marginRight: 6 }} />Location &amp; Area</h3>
                <div className="vnd-grid">
                  <div className="vnd-field vnd-field--full">
                    <label>Full Address</label>
                    <input value={settings.location}
                      onChange={e => setSettings(p => ({ ...p, location: e.target.value }))}
                      placeholder="Shop address" />
                  </div>
                  <div className="vnd-field">
                    <label>City</label>
                    <input value={settings.city}
                      onChange={e => setSettings(p => ({ ...p, city: e.target.value }))}
                      placeholder="City" />
                  </div>
                  <div className="vnd-field">
                    <label>Area / Locality</label>
                    <input value={settings.area}
                      onChange={e => setSettings(p => ({ ...p, area: e.target.value }))}
                      placeholder="Area" />
                  </div>
                </div>
              </div>

              {/* Delivery */}
              <div className="vnd-section">
                <h3><FaMotorcycle style={{ marginRight: 6 }} />Delivery Settings</h3>
                <div className="vnd-grid">
                  <div className="vnd-field">
                    <label>Delivery Radius (km)</label>
                    <input type="number" min="1" max="20" value={settings.distance}
                      onChange={e => setSettings(p => ({ ...p, distance: e.target.value }))}
                      placeholder="e.g. 5" />
                  </div>
                  <div className="vnd-field">
                    <label>Service Type</label>
                    <div className="vnd-checks">
                      {["delivery", "pickup", "both"].map(type => (
                        <label key={type} className="vnd-check">
                          <input type="checkbox"
                            checked={Array.isArray(settings.service_type) && settings.service_type.includes(type)}
                            onChange={e => {
                              const arr = Array.isArray(settings.service_type) ? [...settings.service_type] : [];
                              setSettings(p => ({
                                ...p,
                                service_type: e.target.checked ? [...arr, type] : arr.filter(t => t !== type),
                              }));
                            }} />
                          {type.charAt(0).toUpperCase() + type.slice(1)}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

            </div>

            <div className="vnd-drawer-footer">
              <button className="vnd-btn-cancel" onClick={() => setShowSettings(false)}>Cancel</button>
              <button className="vnd-btn-save" onClick={saveSettings} disabled={savingSettings}>
                {savingSettings ? <span className="vnd-spin" /> : <MdSave />}
                {settingsSaved ? "Saved ✓" : savingSettings ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {loggingOut && (
        <div className="logout-overlay">
          <div className="logout-box"><div className="spinner" /><p>Logging out…</p></div>
        </div>
      )}
    </>
  );
};

export default Navbar;
