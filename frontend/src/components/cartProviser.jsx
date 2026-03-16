import { useState, useEffect, useCallback } from "react";
import { CartContext } from "./CartContext";
import GlobalCartPopup from "../pages/Globalcartpopup";

const CartProvider = ({ children }) => {

  const getCartKey = () => {
    try {
      const user = JSON.parse(localStorage.getItem("user"));
      return user?.id ? `cart_${user.id}` : "cart_guest";
    } catch {
      return "cart_guest";
    }
  };

  const cartKey = getCartKey();

  /* CART STATE (multi vendor) */

  const [cart, setCart] = useState(() => {
    const raw = localStorage.getItem(cartKey);
    return raw ? JSON.parse(raw) : {};
  });

  const [cartOpen, setCartOpen] = useState(false);

  /* SAVE TO LOCAL STORAGE */

  useEffect(() => {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart, cartKey]);

  /* ADD TO CART */

  const addToCart = useCallback((item) => {

    if (!item?.id || !item.vendor_id) return;

    setCart((prev) => {

      const vendorCart = prev[item.vendor_id] || [];

      const existing = vendorCart.find(i => i.id === item.id);

      let updatedVendorCart;

      if (existing) {
        updatedVendorCart = vendorCart.map(i =>
          i.id === item.id
            ? { ...i, quantity: i.quantity + 1 }
            : i
        );
      } else {
        updatedVendorCart = [
          ...vendorCart,
          { ...item, quantity: 1 }
        ];
      }

      return {
        ...prev,
        [item.vendor_id]: updatedVendorCart
      };

    });

  }, []);

  /* UPDATE QTY */

  const updateQty = useCallback((vendorId, itemId, type) => {

    setCart((prev) => {

      const vendorCart = prev[vendorId] || [];

      const updated = vendorCart
        .map(item =>
          item.id === itemId
            ? {
                ...item,
                quantity:
                  type === "inc"
                    ? item.quantity + 1
                    : item.quantity - 1
              }
            : item
        )
        .filter(item => item.quantity > 0);

      return {
        ...prev,
        [vendorId]: updated
      };

    });

  }, []);

  /* CLEAR ONE VENDOR CART */

  const clearVendorCart = useCallback((vendorId) => {

    setCart((prev) => {

      const newCart = { ...prev };

      delete newCart[vendorId];

      return newCart;

    });

  }, []);

  /* CLEAR ALL CART */

  const clearCart = useCallback(() => {

    localStorage.removeItem(cartKey);

    setCart({});

  }, [cartKey]);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        updateQty,
        clearCart,
        clearVendorCart,
        cartOpen,
        setCartOpen
      }}
    >
      <GlobalCartPopup />
      {children}
    </CartContext.Provider>
  );
};

export default CartProvider;