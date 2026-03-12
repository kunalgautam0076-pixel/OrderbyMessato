import { useState, useEffect } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  FiHome, FiBook, FiShoppingBag, FiRepeat,
  FiMap, FiCreditCard, FiUser, FiLogOut,
  FiDollarSign, FiMenu, FiX, FiChevronRight,
} from "react-icons/fi";
import "./VendorDashboard.css";

const NAV = [
  { group: "MENU", items: [
    { to: "/vendor-dashboard/home",          icon: FiHome,        label: "Dashboard"     },
    { to: "/vendor-dashboard/menu",          icon: FiBook,        label: "Menu"          },
    { to: "/vendor-dashboard/orders",        icon: FiShoppingBag, label: "Orders"        },
    { to: "/vendor-dashboard/subscriptions", icon: FiRepeat,      label: "Subscriptions" },
    { to: "/vendor-dashboard/live-tracking", icon: FiMap,         label: "Live Tracking" },
  ]},
  { group: "FINANCE", items: [
    { to: "/vendor-dashboard/reports",  icon: FiCreditCard, label: "Reports"  },
    { to: "/vendor-dashboard/earnings", icon: FiDollarSign, label: "Earnings" },
  ]},
  { group: "GENERAL", items: [
    { to: "/vendor-dashboard/shop-profile", icon: FiUser, label: "Shop Profile" },
  ]},
];

const VendorSideMenu = () => {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 900);

  const vendor = (() => { try { return JSON.parse(localStorage.getItem("vendor")); } catch { return {}; } })();
  const initial = vendor?.shop_name?.charAt(0).toUpperCase() || "V";

  useEffect(() => {
    const fn = () => {
      const m = window.innerWidth < 900;
      setIsMobile(m);
      if (!m) setMobileOpen(false);
    };
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);

  useEffect(() => {
    // tell layout how wide sidebar is
    document.documentElement.style.setProperty(
      "--sidebar-w",
      isMobile ? "0px" : collapsed ? "72px" : "240px"
    );
  }, [collapsed, isMobile]);

  const handleLogout = () => {
    localStorage.clear();
    navigate("/user-login", { replace: true });
  };

  // const isOpen = isMobile ? mobileOpen : true;
  const isCollapsed = isMobile ? false : collapsed;

  return (
    <>
      {/* ── Mobile hamburger (shows in vendor navbar) ── */}
      {isMobile && (
        <button className="vsm-hamburger" onClick={() => setMobileOpen(p => !p)}>
          {mobileOpen ? <FiX size={20}/> : <FiMenu size={20}/>}
        </button>
      )}

      {/* ── Overlay ── */}
      {isMobile && mobileOpen && (
        <div className="vsm-overlay" onClick={() => setMobileOpen(false)} />
      )}

      {/* ══ SIDEBAR ══ */}
      <aside className={[
        "vsm-sidebar",
        isCollapsed ? "vsm--collapsed" : "",
        isMobile && mobileOpen ? "vsm--mobile-open" : "",
        isMobile && !mobileOpen ? "vsm--mobile-hidden" : "",
      ].join(" ")}>

        {/* Logo row */}
        <div
  className="vsm-logo"
  onClick={() => !isMobile && setCollapsed(p => !p)}
  style={{ cursor: "pointer" }}
>
          <div className="vsm-logo-mark">M</div>
          {!isCollapsed && (
            <div className="vsm-logo-text">
              <span className="vsm-logo-name">Messato</span>
              <span className="vsm-logo-sub">Vendor Panel</span>
            </div>
          )}
          {/* Collapse toggle (desktop only) */}
          {/* {!isMobile && (
            <button
              className="vsm-collapse-btn"
              onClick={() => setCollapsed(p => !p)}
              title={collapsed ? "Expand" : "Collapse"}
            >
              <FiChevronRight
                size={14}
                style={{ transform: collapsed ? "rotate(0deg)" : "rotate(180deg)", transition: "0.2s" }}
              />
            </button>
          )} */}
        </div>

        {/* Nav groups */}
        <nav className="vsm-nav">
  {NAV.map((group) => (
    <div key={group.group} className="vsm-group">
      {!isCollapsed && (
        <div className="vsm-group-label">{group.group}</div>
      )}

      {group.items.map((item) => {
        const Icon = item.icon;

        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => isMobile && setMobileOpen(false)}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              ["vsm-link", isActive ? "vsm-link--active" : ""].join(" ")
            }
          >
            <span className="vsm-link-icon">
              <Icon size={16} />
            </span>

            {!isCollapsed && (
              <span className="vsm-link-label">{item.label}</span>
            )}
          </NavLink>
        );
      })}
    </div>
  ))}
</nav>

        {/* Vendor info + logout */}
        <div className="vsm-footer">
          {!isCollapsed && (
            <div className="vsm-vendor-row">
              <div className="vsm-vendor-avatar">{initial}</div>
              <div className="vsm-vendor-info">
                <span className="vsm-vendor-name">{vendor?.shop_name || "My Shop"}</span>
                <span className="vsm-vendor-role">Vendor</span>
              </div>
            </div>
          )}
          <button
            className="vsm-logout"
            onClick={handleLogout}
            title="Logout"
          >
            <FiLogOut size={16} />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>

      </aside>
    </>
  );
};

export default VendorSideMenu;
