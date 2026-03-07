import { useCart } from "../components/useCart";
import { useLocation } from "react-router-dom";
import { useState } from "react";
import "./Globalcartpopup.css";

const Globalcartpopup = () => {
  const { cart, setCartOpen } = useCart();
  const location = useLocation();

  const [hidden, setHidden] = useState(false);

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const totalPrice = cart.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0
  );

  /* hide on specific pages */
  const hideOnRoutes = ["/cart", "/payment","/landing"];

  const shouldHide =
    totalItems === 0 ||
    hidden ||
    hideOnRoutes.some((route) =>
      location.pathname.startsWith(route)
    );

  if (shouldHide) return null;

  return (
    <div className="global-cart-popup">
      <div className="cart-popup-left">
        <h4>
          {totalItems} item{totalItems > 1 && "s"} added
        </h4>
        <p>₹{totalPrice}</p>
      </div>

      <button
        className="view-cart-btn"
        onClick={() => {
          setCartOpen(true); // open drawer
          setHidden(true);   // hide popup
        }}
      >
        View Cart 🛒
      </button>
    </div>
  );
};

export default Globalcartpopup;