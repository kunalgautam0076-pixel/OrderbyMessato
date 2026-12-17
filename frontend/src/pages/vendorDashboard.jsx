import { lazy, Suspense, useState, useEffect } from "react";
import { useNavigate, useLocation, Outlet } from "react-router-dom";
import Navbar from "../components/navbar";
import VendorSideMenu from "./VendorSideMenu";
import API from "../utils/api";

const VendorShopProfilePage = lazy(() => import("./VendorShopProfilePage"));
const UnderReviewPage = lazy(() => import("./UnderReviewPage"));
const RejectedPage = lazy(() => import("./RejectedPage"));

const VendorDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    const role  = localStorage.getItem("role");

    if (!token) {
      navigate("/user-login");
      return;
    }

    // 🔥 SMART REDIRECT: If an Admin lands here, send them home
    if (role === "admin") {
      alert("Welcome Admin! Redirecting to your dashboard...");
      window.location.href = "http://localhost:5173";
      return;
    }

    const fetchVendorStatus = async () => {
      try {
        const res = await API.get("/vendor/status"); 
        setVendor(res.data);
      } catch (err) {
        console.error("Status fetch failed:", err);
        if (err.response?.status === 403) {
          alert(err.response.data?.message || "Access Denied");
          // If they have an Admin token but role was 'vendor' in localStorage,
          // logout and take them to login
          localStorage.clear();
          window.location.href = "/user-login";
        } else {
          navigate("/user-login");
        }
      } finally {
        setLoading(false);
      }
    };

    fetchVendorStatus();

  }, [navigate]);

  if (loading) {
    return <div style={{ padding: 50 }}>Loading...</div>;
  }

  if (!vendor) {
    return <div>No vendor data</div>;
  }

  /* ================= CORE LOGIC ================= */
  const status = vendor?.status?.toLowerCase();

  if (status === "incomplete") {
    return (
      <Suspense fallback={<div style={{ padding: 50 }}>Loading...</div>}>
        <VendorShopProfilePage />
      </Suspense>
    );
  }

  if (status === "pending") {
    return (
      <Suspense fallback={<div style={{ padding: 50 }}>Loading...</div>}>
        <UnderReviewPage />
      </Suspense>
    );
  }

  if (status === "rejected") {
    if (location.pathname.includes("shop-profile")) {
      return (
        <Suspense fallback={<div style={{ padding: 50 }}>Loading...</div>}>
          <VendorShopProfilePage />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<div style={{ padding: 50 }}>Loading...</div>}>
        <RejectedPage reason={vendor.reject_reason} />
      </Suspense>
    );
  }

  if (status === "approved") {
    return (
      <>
        <Navbar hasSidebar={true} />
        <div className="vendor-dashboard-layout">
          <VendorSideMenu />
          <div className="vendor-dashboard-content">
            <Outlet />
          </div>
        </div>
      </>
    );
  }

  return (
    <div style={{ padding: 50 }}>
      <h3>Account Status Issue</h3>
      <p>ID: {vendor.vendor_id || vendor.id || 'N/A'}</p>
      <p>Status: {vendor.status || 'Missing'}</p>
      <button onClick={() => { localStorage.clear(); window.location.href='/user-login'; }}>
        Logout & Try Again
      </button>
    </div>
  );
};

export default VendorDashboard;
