import { useEffect, useState } from "react";
import { FaMoon, FaSun, FaBell, FaUserCircle } from "react-icons/fa";
import "./adminLayout.css";

const Navbar = ({ setOpen }) => {
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark");

  /* 🌙 SYNC THEME */
  useEffect(() => {
    document.body.classList.toggle("dark", dark);
  }, [dark]);

  /* 🌙 TOGGLE */
  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      localStorage.setItem("theme", next ? "dark" : "light");
      return next;
    });
  };

  return (
    <header className="navbar">
      <button className="hamburger" onClick={() => setOpen(true)}>☰</button>

      <div className="nav-search">
        <input placeholder="Search vendors, users, orders..." />
      </div>

      <div className="nav-right">
        <button className="theme-toggle" onClick={toggleTheme}>
          {dark ? <FaSun /> : <FaMoon />}
        </button>

        <FaBell />
        <FaUserCircle />
      </div>
    </header>
  );
};

export default Navbar;
