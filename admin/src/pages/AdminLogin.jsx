import { useState } from "react";
import axios from "axios";
import "./adminAuth.css";
import { useNavigate, Link } from "react-router-dom";

const AdminLogin = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    console.log("Login clicked");

    try {
      const res = await axios.post(
        "https://messatoweb-beryl.vercel.app/api/admin/auth/login",
        {
          email: email.trim(),
          password: password.trim(),
        }
      );

      console.log("LOGIN RESPONSE 👉", res.data);

      const token = res?.data?.token;

      if (!token) {
        alert("Login failed. Token not received.");
        return;
      }

      // Save token
      sessionStorage.setItem("adminToken", token);

      // Redirect to dashboard
      navigate("/admin");

    } catch (err) {
      console.error("LOGIN ERROR 👉", err);

      if (err.response) {
        console.log("SERVER ERROR 👉", err.response.data);
        alert(err.response.data?.message || "Server error");
      } else if (err.request) {
        alert("Backend server not responding");
      } else {
        alert("Login error occurred");
      }
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">

        {/* LEFT */}
        <div className="auth-left">
          <h2>Admin Login</h2>

          <form onSubmit={handleSubmit}>
            <input
              type="email"
              placeholder="Email"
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

            <button type="submit">Login</button>
          </form>

          <p className="auth-link">
            New Admin? <Link to="/admin-register">Create Account</Link>
          </p>

          <p>
            <Link to="/admin-forgot-password">Forgot Password?</Link>
          </p>
        </div>

        {/* RIGHT */}
        <div className="auth-right">
          <h1>Messato</h1>
          <p>Admin Control Panel</p>
        </div>

      </div>
    </div>
  );
};

export default AdminLogin;