

import axios from "axios";

/* =========================
   AXIOS INSTANCE
========================= */
const API = axios.create({
  baseURL: "https://messatoweb-beryl.vercel.app/api",
  headers: {
    "Content-Type": "application/json",
  },
});

/* =========================
   CREDENTIALS
   (JWT based → false)
========================= */
API.defaults.withCredentials = false;


/* =========================
   🔐 TOKEN AUTO ATTACH (ADMIN + USER)
========================= */
API.interceptors.request.use(
  (config) => {
    // ✅ SAFE TOKEN RESOLUTION (ADMIN FIRST)
    // const adminToken =
    //   localStorage.getItem("adminToken") ||
    //   localStorage.getItem("admin_token");
    const adminToken = sessionStorage.getItem("adminToken");

    const userToken =
      localStorage.getItem("token") ||
      localStorage.getItem("userToken");

    // ✅ ATTACH CORRECT TOKEN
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
   (AUTO LOGOUT ON 401)
========================= */
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.warn("🔒 Unauthorized – clearing tokens");

      // ❗ admin + user safe cleanup
      localStorage.removeItem("adminToken");
      localStorage.removeItem("admin_token");
      localStorage.removeItem("token");
      localStorage.removeItem("userToken");
      localStorage.removeItem("user");
      localStorage.removeItem("isLoggedIn");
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
    // ✅ SINGLE SOURCE OF TRUTH
    // localStorage.setItem("adminToken", res.data.token);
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
  localStorage.removeItem("adminToken");
  localStorage.removeItem("admin_token");
};

export const userLogout = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("userToken");
  localStorage.removeItem("user");
  localStorage.removeItem("isLoggedIn");
};
export const getAdminPanel = async () => {
  const res = await API.get("/admin/earnings/panel");
  return res.data;
};


/* =========================
   VENDOR LIST
========================= */
export const getVendors = async (period = "all") => {
  const res = await API.get(`/admin/earnings/vendors?period=${period}`);
  return res.data;
};


/* =========================
   VENDOR DETAIL
========================= */
export const getVendorDetail = async (vendorId) => {
  const res = await API.get(`/admin/earnings/vendor/${vendorId}`);
  return res.data;
};


/* =========================
   WITHDRAWALS
========================= */
export const getWithdrawals = async (status = "") => {
  const query = status ? `?status=${status}` : "";
  const res = await API.get(`/admin/earnings/withdrawals${query}`);
  return res.data;
};


/* =========================
   APPROVE WITHDRAWAL
========================= */
export const approveWithdrawal = async (id) => {
  const res = await API.post(`/admin/earnings/withdrawals/${id}/approve`);
  return res.data;
};


/* =========================
   COMPLETE WITHDRAWAL
========================= */
export const completeWithdrawal = async (id) => {
  const res = await API.post(`/admin/earnings/withdrawals/${id}/complete`);
  return res.data;
};


/* =========================
   REJECT WITHDRAWAL
========================= */
export const rejectWithdrawal = async (id, remarks) => {
  const res = await API.post(`/admin/earnings/withdrawals/${id}/reject`, {
    remarks,
  });

  return res.data;
};


/* =========================
   COD SUMMARY
========================= */
export const getCodSummary = async () => {
  const res = await API.get("/admin/earnings/cod-summary");
  return res.data;
};
export const adminEarningApi = {
  getAdminPanel,
  getVendors,
  getVendorDetail,
  getWithdrawals,
  approveWithdrawal,
  completeWithdrawal,
  rejectWithdrawal,
  getCodSummary,
};

export default API;
