import axios from "axios";

const API = axios.create({
  baseURL: "https://messatoweb-beryl.vercel.app/api",
});

/* ───────── REQUEST INTERCEPTOR ───────── */
API.interceptors.request.use(
  (config) => {

    const adminToken = sessionStorage.getItem("adminToken");
    const userToken = localStorage.getItem("token");

    // Priority → Admin token first
    const token = adminToken || userToken;

    if (token) {
      if (!config.headers) {
        config.headers = {};
      }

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

      // prevent redirect loop
      if (!window.location.pathname.includes("login")) {
        window.location.href = "/login";
      }
    }

    return Promise.reject(error);
  }
);

export default API;