
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";

/* ===== Fast Entry Auth Page ===== */
import AdminLogin from "./pages/AdminLogin";

/* ===== Lazy Layout & Pages ===== */
const AdminLayout = lazy(() => import("./layouts/AdminLayout"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const Users = lazy(() => import("./pages/Users"));
const Vendors = lazy(() => import("./pages/Vendors"));
const Orders = lazy(() => import("./pages/Orders"));
const AdminSubscriptions = lazy(() => import("./pages/AdminSubscriptions"));
const AdminAuditLogs = lazy(() => import("./pages/AdminAuditLogs"));
const AdminBills = lazy(() => import("./pages/AdminBills"));
const VendorMenus = lazy(() => import("./pages/VendorMenus"));
const VendorProfile = lazy(() => import("./pages/VendorProfile"));
const AdminEarnings = lazy(() => import("./pages/AdminEarning"));

/* ===== Lazy Auth Pages ===== */
const AdminRegister = lazy(() => import("./pages/AdminRegister"));
const AdminForgotPassword = lazy(() => import("./pages/AdminForgotPassword"));
const AdminResetPassword = lazy(() => import("./pages/AdminResetPassword"));

/* ===== Route Guards ===== */
import AdminProtectedRoute from "./routes/AdminProtectedRoute";

const RouteFallback = () => (
  <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", color: "#64748b", fontSize: 14 }}>
    Loading…
  </div>
);

/* 🔐 Block auth pages if already logged in */
const AuthRedirect = ({ children }) => {
  const token = sessionStorage.getItem("adminToken");
  return token ? <Navigate to="/admin" replace /> : children;
};

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-right" />

      <Suspense fallback={<RouteFallback />}>
        <Routes>

          {/* 🔓 PUBLIC AUTH ROUTES */}
          <Route
            path="/admin-login"
            element={
              <AuthRedirect>
                <AdminLogin />
              </AuthRedirect>
            }
          />

          <Route
            path="/admin-register"
            element={
              <AuthRedirect>
                <AdminRegister />
              </AuthRedirect>
            }
          />

          <Route
            path="/admin-forgot-password"
            element={
              <AuthRedirect>
                <AdminForgotPassword />
              </AuthRedirect>
            }
          />

          <Route
            path="/admin-reset-password/:token"
            element={
              <AuthRedirect>
                <AdminResetPassword />
              </AuthRedirect>
            }
          />

          {/* 🔒 PROTECTED ADMIN AREA */}
          <Route
            path="/admin"
            element={
              <AdminProtectedRoute>
                <AdminLayout />
              </AdminProtectedRoute>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="users" element={<Users />} />
            <Route path="vendors" element={<Vendors />} />
            <Route path="orders" element={<Orders />} />
            <Route path="subscriptions" element={<AdminSubscriptions />} />
            <Route path="audit-logs" element={<AdminAuditLogs />} />
            <Route path="audit" element={<AdminAuditLogs />} />
            <Route path="vendors/:vendorId/menus" element={<VendorMenus />} />
            <Route path="vendors/:id" element={<VendorProfile />} />
            <Route path="bills" element={<AdminBills />} />
            <Route path="earnings"  element={<AdminEarnings />} /> 
          </Route>

          {/* 🚨 FALLBACK */}
          <Route path="*" element={<Navigate to="/admin-login" replace />} />

        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;