
import { useState } from "react";
import axios from "axios";
import "../pages/userLogin.css";
import { useLocation, useNavigate } from "react-router-dom";
import { API_ORIGIN } from "../utils/api";
import "./userSignup.css";

function UserLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();
const location = useLocation();

const handleLogin = async (e) => {
  e.preventDefault();

  try {
    const res = await axios.post(
      `${API_ORIGIN}/api/auth/login`,
      { email, password },
      {
        headers: { "Content-Type": "application/json" },
        withCredentials: true,
      }
    );

    console.log("✅ LOGIN RESPONSE:", res.data);

  if (res.data.role === "vendor") {
  localStorage.setItem("vendor", JSON.stringify(res.data.vendor));
} else {
  localStorage.setItem("user", JSON.stringify(res.data.user));
}
    localStorage.setItem("isLoggedIn", "true");
    localStorage.setItem("token", res.data.token);
    localStorage.setItem("role", res.data.role);

    /* ⭐ ADD THIS LINE */
    window.dispatchEvent(new Event("auth-changed"));

    alert(res.data.message || "Login successful");

    if (res.data.role === "admin") {
      // If it's a separate app, you might use window.location.href
      // But if it's internal, use navigate.
      // Based on the workspace, Admin is a separate project.
      alert("Welcome Admin! Redirecting to Admin Panel...");
      window.location.href = "http://localhost:5173"; 
    } else if (res.data.role === "vendor") {
      navigate("/vendor-dashboard/home", { replace: true });
    } else {
      const destination = location.state?.from || "/user-dashboard";
      navigate(destination, { replace: true });
    }

  } catch (err) {
    console.error("❌ LOGIN ERROR:", err);
    alert(err?.response?.data?.message || "Login failed. Please try again.");
  }
};


  return (
    <div className="login-page">
      <div className="login-card">
        {/* LEFT PANEL */}
        <div className="login-left">
          <h1>Messato</h1>
          <h3>Welcome Back</h3>
          <p>
            Order fresh homemade tiffins from trusted vendors near you.
          </p>

          <button
            className="outline-btn"
            onClick={() => navigate("/user-signup")}
          >
            New Register
          </button>
        </div>

        {/* RIGHT PANEL */}
        <div className="login-right">
          <h2> Login</h2>

          <form onSubmit={handleLogin}>
            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <button type="submit" className="login-btn">
              Login
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default UserLogin;
