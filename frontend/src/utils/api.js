import axios from "axios";

export const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const API = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  headers: {
    "Content-Type": "application/json",
  },
});

/* ───────── REQUEST INTERCEPTOR ───────── */
API.interceptors.request.use(
  (config) => {
    const adminToken = sessionStorage.getItem("adminToken");
    const userToken = localStorage.getItem("token");

    const token = adminToken || userToken;

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

/* ───────── RESPONSE INTERCEPTOR ───────── */
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.warn("⚠️ Session expired. Please login again.");

      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("user");
      localStorage.removeItem("vendor");
      localStorage.removeItem("isLoggedIn");
      sessionStorage.removeItem("adminToken");

      if (!window.location.pathname.includes("login")) {
        window.location.href = "/user-login";
      }
    }

    return Promise.reject(error);
  }
);

/* =========================
   VENDOR EARNING PANEL
========================= */
const getPanel = async () => {
  const res = await API.get("/vendor/earnings/panel");
  return res.data;
};

/* =========================
   ANALYTICS
========================= */
const getAnalytics = async (period = "daily") => {
  const res = await API.get(`/vendor/earnings/analytics?period=${period}`);
  return res.data;
};

/* =========================
   TRANSACTIONS
========================= */
const getTransactions = async () => {
  const res = await API.get("/vendor/earnings/transactions");
  return res.data;
};

/* =========================
   PAYMENT METHODS
========================= */
const getPaymentMethods = async () => {
  const res = await API.get("/vendor/earnings/payment-methods");
  return res.data;
};

/* =========================
   WITHDRAW REQUEST
========================= */
const requestWithdrawal = async (amount) => {
  const res = await API.post("/vendor/earnings/withdraw", { amount });
  return res.data;
};

/* =========================
   COD DEPOSIT
========================= */
const depositCod = async (amount) => {
  const res = await API.post("/vendor/earnings/deposit-cod", { amount });
  return res.data;
};

/* =========================
   EXPORT API
========================= */
export const vendorApi = {
  getPanel,
  getAnalytics,
  getTransactions,
  getPaymentMethods,
  requestWithdrawal,
  depositCod,
};

export default API;