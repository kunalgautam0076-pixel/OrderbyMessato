import { useState } from "react";
import API from "../services/api";
import "./adminAuth.css";
import { useNavigate, Link } from "react-router-dom";


const AdminRegister = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();

  const handleRegister = async (e) => {
    e.preventDefault();

    try {
      await API.post("/admin/auth/register", {
        name,
        email,
        password
      });

      alert("Admin registered successfully");
      navigate("/admin-login");
    } catch (err) {
      alert(err.response?.data?.message || "Register failed");
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        {/* LEFT FORM */}
        <div className="auth-left">
          <h2>Create Account</h2>
          <p className="auth-subtitle">Register a new administrator to manage the platform.</p>

          <form className="auth-form" onSubmit={handleRegister}>
            <div className="input-group">
              <label>Full Name</label>
              <input
                type="text"
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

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

            <button type="submit" className="auth-submit-btn">
              Create Admin Account
            </button>
          </form>

          <div className="auth-footer">
            Already have an account? 
            <Link to="/admin-login">Sign In here</Link>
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
              <h1>Join The<br/>Team.</h1>
              <p>Securely register as an administrator and help manage the Messato platform ecosystem.</p>
            </div>

            <div className="features-list">
              <div className="feature-item">
                <span>✓</span> Manage Users
              </div>
              <div className="feature-item">
                <span>✓</span> Track Deliveries
              </div>
              <div className="feature-item">
                <span>✓</span> Admin Roles
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdminRegister;
