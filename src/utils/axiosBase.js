import axios from "axios";

// ✅ Create a base Axios instance
const axiosBase = axios.create({
  baseURL: import.meta.env.VITE_SERVER || "http://localhost:5000/",
  withCredentials: true,
  // ❌ Remove "Content-Type": "application/json"
  headers: {
    Accept: "application/json",
  },
});

// ✅ Optional: Automatically attach token (if you’re using auth)
axiosBase.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // ✅ Only set JSON type for requests *without* FormData
    if (!(config.data instanceof FormData)) {
      config.headers["Content-Type"] = "application/json";
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ✅ Handle global errors (like expired token)
axiosBase.interceptors.response.use(
  (response) => response,
  (error) => {
     const status = error.response?.status;
     const code = error.response?.data?.code;
     // 403 FORBIDDEN_ROLE just means "not allowed to do this" — never a logout.
     // ADMIN_OTP_REQUIRED (admin console step-up) is handled by AdminGate, not a logout.
     const authFailed = status === 401 || (status === 403 && (code === "SUSPENDED" || code === "LOCATION_BLOCKED"));
     if (authFailed && localStorage.getItem("token")) {
       console.warn("⚠️ Unauthorized — logging out...");
       // Soft logout: AuthContext clears state and the router shows the
       // landing page. No full-page reload.
       localStorage.removeItem("token"); // so parallel 401s only fire once
       window.dispatchEvent(new Event("sessionExpired"));
     }
    return Promise.reject(error);
  }
);

export default axiosBase;
