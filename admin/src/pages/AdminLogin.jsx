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
        "http://localhost:5000/api/admin/auth/login",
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
        
        {/* LEFT FORM */}
        <div className="auth-left">
          <h2>Welcome Back</h2>
          <p className="auth-subtitle">Enter your credentials to access the admin dashboard.</p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="input-group">
              <label>Email Address</label>
              <input
                type="email"
                placeholder="admin@messato.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="input-group">
              <label>Password</label>
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Link to="/admin-forgot-password" className="forgot-password-link">
              Forgot Password?
            </Link>

            <button type="submit" className="auth-submit-btn">
              Sign In to Dashboard
            </button>
          </form>

          <div className="auth-footer">
            Don't have an account? 
            <Link to="/admin-register">Create one here</Link>
          </div>
        </div>

        {/* RIGHT BRANDING PANEL */}
        <div className="auth-right">
          <div className="brand-content">
            <div className="brand-logo">
              <div className="brand-icon">M</div>
              <div className="brand-name">Messato</div>
            </div>

            <div className="brand-showcase">
              <h1>Powerful<br/>Admin Control.</h1>
              <p>Manage vendors, monitor earnings, process payouts, and oversee all platform operations from one central hub.</p>
            </div>

            <div className="features-list">
              <div className="feature-item">
                <span>✓</span> Real-time Analytics
              </div>
              <div className="feature-item">
                <span>✓</span> Vendor Management
              </div>
              <div className="feature-item">
                <span>✓</span> Automated Payouts
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdminLogin;