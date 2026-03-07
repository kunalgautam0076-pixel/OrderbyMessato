import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";

import Navbar from "../components/navbar";
import MealTab from "../components/MealTab";
import InspirationCarousel from "../components/InspirationCarousel";
import LunchTab from "../components/LunchTab";
import BreakfastTab from "../components/breakFastTab";
import DinnerTab from "../components/DinnerTab";
import Footer from "../components/footer";
import GlobalCartPopup from "./Globalcartpopup";

import "./userDashboard.css";

const MEAL_TABS = ["breakfast", "lunch", "dinner"];

const UserDashboard = () => {
  const [activeTab, setActiveTab]   = useState("breakfast");
  const [vendors, setVendors]       = useState([]);
  const [loading, setLoading]       = useState(true);
  const [noLocation, setNoLocation] = useState(false);

  const navigate = useNavigate();

  const breakfastRef = useRef(null);
  const lunchRef     = useRef(null);
  const dinnerRef    = useRef(null);

  /* ── Add body class ── */
  useEffect(() => {
    document.body.classList.add("user-dashboard-body");
    return () => document.body.classList.remove("user-dashboard-body");
  }, []);

  /* ── Auth guard ── */
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) navigate("/", { replace: true });
  }, [navigate]);

  /* ── Fetch nearby vendors ── */
  useEffect(() => {
    const storedLocation = localStorage.getItem("USER_LOCATION");
    const location = storedLocation ? JSON.parse(storedLocation) : null;

    if (!location?.lat || !location?.lng) {
      setNoLocation(true);
      setLoading(false);
      return;
    }

    setNoLocation(false);

    const fetchVendors = async () => {
      try {
        const res = await fetch(
          `https://messatoweb-beryl.vercel.app/api/map/nearby?lat=${location.lat}&lng=${location.lng}&radius=1`
        );
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        const data = await res.json();
        setVendors(data.services || []);
      } catch (err) {
        console.error("Error fetching vendors:", err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchVendors();
  }, [navigate]);

  /* ── Re-fetch when user sets location ── */
  useEffect(() => {
    const onLocationChange = () => {
      setLoading(true);
      const storedLocation = localStorage.getItem("USER_LOCATION");
      const location = storedLocation ? JSON.parse(storedLocation) : null;
      if (!location?.lat || !location?.lng) { setLoading(false); return; }
      setNoLocation(false);

      fetch(
        `https://messatoweb-beryl.vercel.app/api/map/nearby?lat=${location.lat}&lng=${location.lng}&radius=1`
      )
        .then(r => r.json())
        .then(data => setVendors(data.services || []))
        .catch(() => {})
        .finally(() => setLoading(false));
    };

    window.addEventListener("locationChanged", onLocationChange);
    return () => window.removeEventListener("locationChanged", onLocationChange);
  }, []);

  /* ── Scroll to section on tab change ── */
  useEffect(() => {
    const refMap = { breakfast: breakfastRef, lunch: lunchRef, dinner: dinnerRef };
    if (!MEAL_TABS.includes(activeTab)) return;
    const element = refMap[activeTab]?.current;
    const navbar  = document.querySelector(".navbar");
    const tabBar  = document.querySelector(".meal-tab");
    const offset  = (navbar?.offsetHeight || 68) + (tabBar?.offsetHeight || 56) + 12;
    if (element) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: element.offsetTop - offset, behavior: "smooth" });
      });
    }
  }, [activeTab]);

  /* ── Filter vendors by meal ── */
  const breakfastVendors = vendors.filter(v => v.meal_type?.toLowerCase() === "breakfast");
  const lunchVendors     = vendors.filter(v => v.meal_type?.toLowerCase() === "lunch");
  const dinnerVendors    = vendors.filter(v => v.meal_type?.toLowerCase() === "dinner");

  /* ── Loading state ── */
  if (loading) {
    return (
      <>
        <Navbar />
        <div className="dashboard-loading">
          <div className="dashboard-loading-spinner" />
          <p>Finding tiffins near you…</p>
        </div>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <GlobalCartPopup />

      <MealTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {MEAL_TABS.includes(activeTab) && (
        <div className="container">
          {/* Location not set banner */}
          {noLocation && (
            <div className="ud-location-banner">
              <span className="ud-location-banner-icon">📍</span>
              <p>Set your delivery location to see tiffin services near you.</p>
              <button onClick={() => window.dispatchEvent(new CustomEvent("openLocationModal"))}>
                Set Location
              </button>
            </div>
          )}

          <InspirationCarousel />
        </div>
      )}

      <div className="container userdashboard-content">
        {activeTab === "breakfast" && (
          <section ref={breakfastRef}>
            <div className="user-fade-in">
              <BreakfastTab vendors={breakfastVendors} />
            </div>
          </section>
        )}

        {activeTab === "lunch" && (
          <section ref={lunchRef}>
            <div className="user-fade-in">
              <LunchTab vendors={lunchVendors} />
            </div>
          </section>
        )}

        {activeTab === "dinner" && (
          <section ref={dinnerRef}>
            <div className="user-fade-in">
              <DinnerTab vendors={dinnerVendors} />
            </div>
          </section>
        )}
      </div>

      <Footer />
    </>
  );
};

export default UserDashboard;
