import axios from "axios";

const API = axios.create({
  baseURL: "https://messatoweb-beryl.vercel.app/api",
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
      sessionStorage.removeItem("adminToken");

      if (!window.location.pathname.includes("login")) {
        window.location.href = "/login";
      }
    }

    return Promise.reject(error);
  }
);

/* =========================
   WALLET PANEL
========================= */
const getWalletPanel = async () => {
  const res = await API.get("/orders/wallet/panel");
  return res.data;
};

/* =========================
   PAYMENT METHODS
========================= */
const getPaymentMethods = async () => {
  const res = await API.get("/orders/vendor/payment-methods");
  return res.data;
};

/* =========================
   WITHDRAW REQUEST
========================= */
const requestWithdrawal = async (amount, methodId) => {
  const res = await API.post("/orders/wallet/withdraw", { amount, methodId });
  return res.data;
};

/* =========================
   COD DEPOSIT
========================= */
const depositCod = async (amount) => {
  const res = await API.post("/orders/wallet/deposit-cod", { amount });
  return res.data;
};

/* =========================
   EXPORT API
========================= */
export const vendorApi = {
  getWalletPanel,
  getPaymentMethods,
  requestWithdrawal,
  depositCod,
};

export default API;