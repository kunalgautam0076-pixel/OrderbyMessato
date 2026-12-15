import axios from "axios";

export const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

/* =========================
   AXIOS INSTANCE
========================= */
const API = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  headers: {
    "Content-Type": "application/json",
  },
});

API.defaults.withCredentials = false;


/* =========================
   🔐 TOKEN AUTO ATTACH
   (ADMIN + USER SAFE)
========================= */
API.interceptors.request.use(
  (config) => {

    const adminToken = sessionStorage.getItem("adminToken");

    const userToken =
      localStorage.getItem("token") ||
      localStorage.getItem("userToken");

    if (adminToken) {
      config.headers.Authorization = `Bearer ${adminToken}`;
    } else if (userToken) {
      config.headers.Authorization = `Bearer ${userToken}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);


/* =========================
   🔁 RESPONSE INTERCEPTOR
========================= */
API.interceptors.response.use(
  (response) => response,
  (error) => {

    if (error.response?.status === 401) {

      console.warn("🔒 Unauthorized – clearing tokens");

      sessionStorage.removeItem("adminToken");
      localStorage.removeItem("token");
      localStorage.removeItem("userToken");
      localStorage.removeItem("user");
      localStorage.removeItem("isLoggedIn");

      if (!window.location.pathname.startsWith("/admin-login") &&
          !window.location.pathname.startsWith("/admin-register") &&
          !window.location.pathname.startsWith("/admin-forgot-password") &&
          !window.location.pathname.startsWith("/admin-reset-password")) {
        window.location.href = "/admin-login";
      }
    }

    return Promise.reject(error);
  }
);


/* =========================
   ADMIN AUTH
========================= */
export const adminLogin = async (email, password) => {

  const res = await API.post("/admin/auth/login", {
    email,
    password,
  });

  if (res.data?.token) {
    sessionStorage.setItem("adminToken", res.data.token);
  }

  return res.data;
};


/* =========================
   USER AUTH
========================= */
export const userLogin = async (email, password) => {

  const res = await API.post("/auth/login", {
    email,
    password,
  });

  if (res.data?.token) {
    localStorage.setItem("token", res.data.token);
    localStorage.setItem("user", JSON.stringify(res.data.user));
    localStorage.setItem("isLoggedIn", "true");
  }

  return res.data;
};


/* =========================
   LOGOUT HELPERS
========================= */
export const adminLogout = () => {
  sessionStorage.removeItem("adminToken");
};

export const userLogout = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("userToken");
  localStorage.removeItem("user");
  localStorage.removeItem("isLoggedIn");
};



/* =========================================================
   ADMIN EARNINGS APIs
========================================================= */

/* Dashboard panel */
export const getPanel = async () => {
  const res = await API.get("/admin/earnings/panel");
  return res.data;
};


/* Vendor list */
export const getVendors = async (period = "all") => {
  const res = await API.get(`/admin/earnings/vendors?period=${period}`);
  return res.data;
};


/* Vendor detail */
export const getVendorDetail = async (vendorId) => {
  const res = await API.get(`/admin/earnings/vendor/${vendorId}`);
  return res.data;
};


/* Withdrawals list */
export const getWithdrawals = async (status = "") => {

  const query = status ? `?status=${status}` : "";

  const res = await API.get(`/admin/earnings/withdrawals${query}`);

  return res.data;
};


/* Approve withdrawal */
export const approveWithdrawal = async (id) => {
  const res = await API.post(`/admin/earnings/withdrawals/${id}/approve`);
  return res.data;
};


/* Complete withdrawal */
export const completeWithdrawal = async (id) => {
  const res = await API.post(`/admin/earnings/withdrawals/${id}/complete`);
  return res.data;
};


/* Reject withdrawal */
export const rejectWithdrawal = async (id, remarks) => {

  const res = await API.post(`/admin/earnings/withdrawals/${id}/reject`, {
    remarks,
  });

  return res.data;
};


/* COD Summary */
export const getCodSummary = async () => {
  const res = await API.get("/admin/earnings/cod-summary");
  return res.data;
};



/* =========================
   EXPORT ADMIN API
========================= */
export const adminEarningApi = {
  getPanel,
  getVendors,
  getVendorDetail,
  getWithdrawals,
  approveWithdrawal,
  completeWithdrawal,
  rejectWithdrawal,
  getCodSummary,
};

export default API;