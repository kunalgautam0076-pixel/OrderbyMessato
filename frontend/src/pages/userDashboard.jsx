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
  const [activeTab, setActiveTab] = useState("breakfast");
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);

  const navigate = useNavigate();

  const breakfastRef = useRef(null);
  const lunchRef = useRef(null);
  const dinnerRef = useRef(null);

  /* ================= ADD BODY CLASS ================= */
  useEffect(() => {
    document.body.classList.add("user-dashboard-body");

    return () => {
      document.body.classList.remove("user-dashboard-body");
    };
  }, []);

  /* ================= AUTH CHECK ================= */
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) navigate("/", { replace: true });
  }, [navigate]);

  /* ================= FETCH NEARBY VENDORS ================= */
  useEffect(() => {
    const storedLocation = localStorage.getItem("USER_LOCATION");
    const location = storedLocation ? JSON.parse(storedLocation) : null;

    if (!location?.lat || !location?.lng) {
      navigate("/select-location", { replace: true });
      return;
    }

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

  /* ================= SCROLL WITH NAVBAR OFFSET ================= */
  useEffect(() => {
    const refMap = {
      breakfast: breakfastRef,
      lunch: lunchRef,
      dinner: dinnerRef,
    };

    if (!MEAL_TABS.includes(activeTab)) return;

    const element = refMap[activeTab]?.current;
    const navbar = document.querySelector(".navbar");
    const navbarHeight = navbar?.offsetHeight || 93;

    if (element) {
      requestAnimationFrame(() => {
        window.scrollTo({
          top: element.offsetTop - navbarHeight - 10,
          behavior: "smooth",
        });
      });
    }
  }, [activeTab]);

  /* ================= FILTER VENDORS ================= */
  const breakfastVendors = vendors.filter(
    (v) => v.meal_type?.toLowerCase() === "breakfast"
  );

  const lunchVendors = vendors.filter(
    (v) => v.meal_type?.toLowerCase() === "lunch"
  );

  const dinnerVendors = vendors.filter(
    (v) => v.meal_type?.toLowerCase() === "dinner"
  );

  /* ================= LOADING ================= */
  if (loading) {
    return <p style={{ textAlign: "center" }}>Loading nearby vendors…</p>;
  }

  return (
    <>
      <Navbar />
      <GlobalCartPopup />

      <MealTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {MEAL_TABS.includes(activeTab) &&<div className="container"><InspirationCarousel /></div>}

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