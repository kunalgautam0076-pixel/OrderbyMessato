import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";

/* ================= CRITICAL ENTRY PAGE ================= */
import Landing from "./pages/landing";

/* ================= LAZY USER PAGES ================= */
const UserAuth = lazy(() => import("./pages/UserAuth"));
const UserLogin = lazy(() => import("./pages/userLogin"));
const UserSignup = lazy(() => import("./pages/userSignup"));
const UserDashboard = lazy(() => import("./pages/userDashboard"));
const Profile = lazy(() => import("./pages/profile"));
const TiffinDashboard = lazy(() => import("./pages/TiffinDashboard"));
const MyOrders = lazy(() => import("./pages/MyOrder"));
const Logout = lazy(() => import("./pages/Logout"));
const CartPage = lazy(() => import("./pages/CartPage"));
const CardDetails = lazy(() => import("./pages/CardDetails"));
const Payment = lazy(() => import("./pages/Payment"));
const OrderDetails = lazy(() => import("./pages/orderDetails"));

/* ================= LAZY VENDOR PAGES ================= */
const VendorDashboard = lazy(() => import("./pages/vendorDashboard"));
const VendorDashboardHome = lazy(() => import("./pages/VendorDashboardHome"));
const VendorOrdersPage = lazy(() => import("./pages/VendorOrdersPage"));
const VendorSubscriptionsPage = lazy(() => import("./pages/VendorSubscriptionsPage"));
const VendorMenuPage = lazy(() => import("./pages/VendorMenupage"));
const VendorLiveTrackingPage = lazy(() => import("./pages/VendorLiveTrackingPage"));
const VendorPaymentsPage = lazy(() => import("./pages/VendorPaymentsPage"));
const VendorShopProfilePage = lazy(() => import("./pages/VendorShopProfilePage"));
const VendorOtpDeliveryPage = lazy(() => import("./pages/VendorOtpDeliveryPage"));
const VendorReports = lazy(() => import("./pages/VendorReports"));
const VendorEarnings = lazy(() => import("./pages/VendorEarnings"));

/* ================= ROUTES ================= */
import PublicRoute from "./routes/PublicRoute";
import ProtectedRoute from "./routes/ProtectedRoute";

const RouteFallback = () => (
  <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", color: "#64748b", fontSize: 14 }}>
    Loading…
  </div>
);

function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>

        {/* ================= USER ROUTES ================= */}
        <Route path="/" element={<Landing />} />
        <Route path="/landing" element={<Landing />} />
        <Route path="/user-auth" element={<UserAuth />} />

        <Route
          path="/user-login"
          element={
            <PublicRoute>
              <UserLogin />
            </PublicRoute>
          }
        />

        <Route path="/user-signup" element={<UserSignup />} />

        <Route
          path="/user-dashboard"
          element={
            <ProtectedRoute role="user">
              <UserDashboard />
            </ProtectedRoute>
          }
        />

        <Route path="/profile" element={<Profile />} />
        <Route path="/find-tiffin" element={<TiffinDashboard />} />
        <Route path="/my-orders" element={<ProtectedRoute role="user"><MyOrders /></ProtectedRoute>} />
        <Route path="/cart" element={<ProtectedRoute role="user"><CartPage /></ProtectedRoute>} />
        <Route path="/card-details/:id" element={<CardDetails />} />
        <Route path="/payment" element={<ProtectedRoute role="user"><Payment /></ProtectedRoute>} />
        <Route path="/payment/:orderId" element={<ProtectedRoute role="user"><Payment /></ProtectedRoute>} />
        <Route path="/orders/:orderId" element={<ProtectedRoute role="user"><OrderDetails /></ProtectedRoute>} />
        <Route path="/logout" element={<Logout />} />

        {/* ================= VENDOR ROUTES ================= */}
        <Route
          path="/vendor-dashboard"
          element={
            <ProtectedRoute role="vendor">
              <VendorDashboard />
            </ProtectedRoute>
          }
        >
          <Route index element={<VendorDashboardHome />} />
          <Route path="home" element={<VendorDashboardHome />} />
          <Route path="menu" element={<VendorMenuPage />} />
          <Route path="orders" element={<VendorOrdersPage />} />
          <Route path="subscriptions" element={<VendorSubscriptionsPage />} />
          <Route path="live-tracking" element={<VendorLiveTrackingPage />} />
          <Route path="payments" element={<VendorPaymentsPage />} />
          <Route path="shop-profile" element={<VendorShopProfilePage />} />
          <Route path="otp-delivery" element={<VendorOtpDeliveryPage />} />
          <Route path="reports" element={<VendorReports />} />
          <Route path="earnings" element={<VendorEarnings />} />
        </Route>

      </Routes>
    </Suspense>
  );
}

export default App;