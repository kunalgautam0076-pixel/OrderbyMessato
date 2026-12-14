import { Routes, Route } from "react-router-dom";
import "leaflet/dist/leaflet.css";

/* ================= USER PAGES ================= */
import Landing from "./pages/landing";
import UserAuth from "./pages/UserAuth";
import UserLogin from "./pages/userLogin";
import UserSignup from "./pages/userSignup";
import UserDashboard from "./pages/userDashboard";
import Profile from "./pages/profile";
import TiffinDashboard from "./pages/TiffinDashboard";
import MyOrders from "./pages/MyOrder";
import Logout from "./pages/Logout";
import CartPage from "./pages/CartPage";
import CardDetails from "./pages/CardDetails";
import Payment from "./pages/Payment";
import OrderDetails from "./pages/orderDetails";

/* ================= VENDOR PAGES ================= */
import VendorDashboard from "./pages/vendorDashboard";
import VendorDashboardHome from "./pages/VendorDashboardHome";
import VendorOrdersPage from "./pages/VendorOrdersPage";
import VendorSubscriptionsPage from "./pages/VendorSubscriptionsPage";
import VendorMenuPage from "./pages/VendorMenupage";
import VendorLiveTrackingPage from "./pages/VendorLiveTrackingPage";
import VendorPaymentsPage from "./pages/VendorPaymentsPage";
import VendorShopProfilePage from "./pages/VendorShopProfilePage";
import VendorOtpDeliveryPage from "./pages/VendorOtpDeliveryPage";
import VendorReports from "./pages/VendorReports";
import VendorEarnings from "./pages/VendorEarnings";

/* ================= COMPONENTS ================= */
import CartProvider from "./components/cartProviser";

/* ================= ROUTES ================= */
import PublicRoute from "./routes/PublicRoute";
import ProtectedRoute from "./routes/ProtectedRoute";

function App() {
  return (
    <CartProvider>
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
    </CartProvider>
  );
}

export default App;