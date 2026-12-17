import { lazy, Suspense, useEffect, useRef, useState } from "react";
import "./landing.css";
import Navbar from "../components/navbar"
import foodVideo from "../assets/3578-172488167_small.mp4"
import Footer from "../components/footer";
import InspirationCarousel from "../components/InspirationCarousel";
import MealTab from "../components/MealTab";
import BreakfastTab from "../components/breakFastTab";

const LunchTab = lazy(() => import("../components/LunchTab"));
const DinnerTab = lazy(() => import("../components/DinnerTab"));

const Landing = () => {
  const heroRef = useRef(null);
  const discoveryRef = useRef(null);
  const [showHero, setShowHero] = useState(true);
  const [activeMeal, setActiveMeal] = useState("breakfast");
  const [loadVideo, setLoadVideo] = useState(false);

  useEffect(() => {
    const start = () => setLoadVideo(true);
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 250 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(start, 60);
    return () => clearTimeout(timer);
  }, []);

  const openMeals = (meal) => {
    setActiveMeal(meal);
    setShowHero(false);
    requestAnimationFrame(() =>
      discoveryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  };

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const handleScroll = () => {
      const heroHeight = hero.offsetHeight;
      if (window.scrollY >= Math.max(160, heroHeight - 180)) {
        setShowHero(false);
        window.removeEventListener("scroll", handleScroll);
        requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "auto" }));
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [showHero]);

  return (
    <div className={`landing-page ${showHero ? "" : "discovery-active"}`}>
      <Navbar />

      {showHero && (
        <section className="video-hero" ref={heroRef}>
          <video
            className="bg-video"
            src={loadVideo ? foodVideo : undefined}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
          />
          <div className="overlay"></div>
          <div className="hero-content">
            <span className="hero-kicker">Fresh meals, delivered daily</span>
            <h1>Homemade taste,<br />right to your door</h1>
            <p>Discover hygienic, affordable tiffins from trusted kitchens near you.</p>
            <div className="hero-actions">
              <button className="hero-primary" onClick={() => openMeals("breakfast")}>
                Explore tiffins <span aria-hidden="true">→</span>
              </button>
              <button className="hero-secondary" onClick={() => openMeals("breakfast")}>
                Explore meals
              </button>
            </div>
          </div>
          <button className="scroll-down" onClick={() => openMeals("breakfast")}>
            <span>Explore meals</span>
            <span className="scroll-arrow">⌄</span>
          </button>
        </section>
      )}

      <main>
        <section className="meal-discovery landing-discovery" ref={discoveryRef}>
          <MealTab activeTab={activeMeal} setActiveTab={setActiveMeal} />

          <div className="landing-inspiration">
            <InspirationCarousel />
          </div>

          <div className="landing-meal-content">
            {activeMeal === "breakfast" && <BreakfastTab />}
            <Suspense fallback={<div style={{ padding: 32, textAlign: "center", color: "#64748b" }}>Loading menu…</div>}>
              {activeMeal === "lunch" && <LunchTab />}
              {activeMeal === "dinner" && <DinnerTab />}
            </Suspense>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default Landing;
