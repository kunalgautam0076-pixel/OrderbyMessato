import { useState, useEffect, useCallback } from "react";
import { CartContext } from "./CartContext";
import GlobalCartPopup from "../pages/Globalcartpopup";
import CartDrawer from "./CartDrawer";

/* ── helper: strip ghost/stale items ─────────────────── */
const sanitizeCart = (raw) => {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item) =>
        item != null &&
        item.id != null &&
        typeof item.quantity === "number" &&
        item.quantity > 0 &&
        typeof item.price === "number" &&
        item.price >= 0
    );
  } catch {
    return [];
  }
};

const getCartKey = () => {
  if (typeof window === "undefined") return "cart_guest";
  try {
    const user = JSON.parse(localStorage.getItem("user"));
    return user?.id ? `cart_${user.id}` : "cart_guest";
  } catch {
    return "cart_guest";
  }
};

const CartProvider = ({ children }) => {
  const [cartKey, setCartKey] = useState(getCartKey);

  /* ── CART STATE — sanitized on every init ── */
  const [cart, setCart] = useState(() => {
    if (typeof window === "undefined") return [];
    const raw = localStorage.getItem(getCartKey());
    const clean = sanitizeCart(raw);
    localStorage.setItem(getCartKey(), JSON.stringify(clean));
    return clean;
  });

  /* ── DRAWER STATE ── */
  const [cartOpen, setCartOpen] = useState(false);

  /* ── REFRESH CART ON AUTH CHANGE ── */
  useEffect(() => {
    const handleAuthChanged = () => {
      const nextKey = getCartKey();
      setCartKey(nextKey);
      const clean = sanitizeCart(localStorage.getItem(nextKey));
      setCart(clean);
    };
    window.addEventListener("auth-changed", handleAuthChanged);
    return () => window.removeEventListener("auth-changed", handleAuthChanged);
  }, []);

  /* ── SYNC TO LOCALSTORAGE ── */
  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart, cartKey]);

  /* ── ADD TO CART ── */
  const addToCart = useCallback((item) => {
    if (!item?.id || typeof item.price !== "number" || item.price < 0) return;

    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          ...item,
          quantity: item.quantity && item.quantity > 0 ? item.quantity : 1,
          meal_time: item.meal_time ?? "",
        },
      ];
    });
  }, []);

  /* ── UPDATE QTY — filters out items that hit 0 ── */
  const updateQty = useCallback((id, type) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === id
            ? {
                ...item,
                quantity:
                  type === "inc" ? item.quantity + 1 : item.quantity - 1,
              }
            : item
        )
        .filter((item) => item.quantity > 0) // remove when qty hits 0
    );
  }, []);

  /* ── CLEAR CART ── */
  const clearCart = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(cartKey);
    }
    setCart([]);
  }, [cartKey]);

  return (
    <CartContext.Provider
      value={{
        cart,
        setCart,
        addToCart,
        updateQty,
        clearCart,
        cartOpen,
        setCartOpen,
      }}
    >
      <GlobalCartPopup onOpenCart={() => setCartOpen(true)} />
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
      {children}
    </CartContext.Provider>
  );
};

export default CartProvider;