import { useCart } from "../components/useCart";
import { useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import "./Globalcartpopup.css";

const Globalcartpopup = ({ onOpenCart }) => {

  const { cart } = useCart();
  const location = useLocation();

  /* CONVERT MULTI-VENDOR CART → ARRAY */
  const allItems = Object.values(cart).flat();

  const totalItems = allItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const totalPrice = allItems.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0
  );

  const prevCountRef = useRef(totalItems);
  const [bump, setBump] = useState(false);

  /* ROUTE AUTO HIDE */
  const hideOnRoutes = [
    "/cart",
    "/my-orders",
    "/checkout",
    "/payment",
    "/order-success",
    "/landing",
  ];

  const isHiddenRoute = hideOnRoutes.some((route) =>
    location.pathname.startsWith(route)
  );

  /* BUMP ANIMATION */
  useEffect(() => {

    if (totalItems > prevCountRef.current) {

      requestAnimationFrame(() => {
        setBump(true);
      });

      const t = setTimeout(() => {
        setBump(false);
      }, 500);

      prevCountRef.current = totalItems;

      return () => clearTimeout(t);
    }

    prevCountRef.current = totalItems;

  }, [totalItems]);

  /* HIDE IF EMPTY OR ROUTE */
  if (totalItems === 0 || isHiddenRoute) return null;

  return (
    <div
      className={[
        "gcp-bar",
        "gcp-bar--in",
        bump ? "gcp-bar--bump" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-live="polite"
      aria-label={`Cart: ${totalItems} items, ₹${totalPrice}`}
    >

      {/* LEFT */}
      <div className="gcp-left">

        <span className="gcp-badge">{totalItems}</span>

        <div className="gcp-text">

          <span className="gcp-label">
            {totalItems} item{totalItems !== 1 && "s"} in cart
          </span>

          <span className="gcp-price">
            ₹{totalPrice.toFixed(2)}
          </span>

        </div>
      </div>

      {/* RIGHT */}
      <button
        className="gcp-btn"
        onClick={onOpenCart}
      >
        View Cart

        <svg
          className="gcp-arrow"
          viewBox="0 0 20 20"
          fill="none"
        >
          <path
            d="M4 10h12M11 5l5 5-5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

      </button>

    </div>
  );
};

export default Globalcartpopup;