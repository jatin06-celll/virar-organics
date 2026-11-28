import { createContext, useCallback, useEffect, useMemo, useState } from 'react';

export const CART_STORAGE_KEY = 'vo_cart';
export const SEEN_PRICES_STORAGE_KEY = 'vo_cart_seen_prices';

function clampQty(qty) {
  const parsed = Number.parseInt(qty, 10);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(99, Math.max(1, parsed));
}

function readCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.removeItem(CART_STORAGE_KEY);
      return [];
    }
    const sanitized = [];
    const seenIds = new Set();
    for (const entry of parsed) {
      if (
        entry &&
        typeof entry.productId === 'string' &&
        entry.productId.length > 0 &&
        !seenIds.has(entry.productId)
      ) {
        seenIds.add(entry.productId);
        sanitized.push({ productId: entry.productId, qty: clampQty(entry.qty) });
      }
    }
    return sanitized;
  } catch {
    localStorage.removeItem(CART_STORAGE_KEY);
    return [];
  }
}

function readSeenPricesFromStorage() {
  try {
    const raw = localStorage.getItem(SEEN_PRICES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    localStorage.removeItem(SEEN_PRICES_STORAGE_KEY);
    return {};
  }
}

export const CartContext = createContext(null);

export function CartProvider({ children }) {
  // Store only [{ productId, qty }] in localStorage; authoritative prices and stock
  // are always refreshed from GET /products?ids=... on Cart and Checkout.
  const [items, setItems] = useState(readCartFromStorage);
  const [seenPrices, setSeenPrices] = useState(readSeenPricesFromStorage);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(SEEN_PRICES_STORAGE_KEY, JSON.stringify(seenPrices));
    } catch {
      // Ignore storage quota errors
    }
  }, [seenPrices]);

  // Sync cart if another browser tab empties or updates it.
  useEffect(() => {
    function onStorage(e) {
      if (e.key === CART_STORAGE_KEY) {
        setItems(readCartFromStorage());
      } else if (e.key === SEEN_PRICES_STORAGE_KEY) {
        setSeenPrices(readSeenPricesFromStorage());
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const addItem = useCallback((productOrId, qty = 1) => {
    const productId = typeof productOrId === 'string' ? productOrId : productOrId?.id;
    if (!productId) return;

    if (typeof productOrId === 'object' && Number.isFinite(productOrId.pricePaise)) {
      setSeenPrices((prev) => ({ ...prev, [productId]: productOrId.pricePaise }));
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId ? { ...i, qty: clampQty(i.qty + qty) } : i
        );
      }
      return [...prev, { productId, qty: clampQty(qty) }];
    });
  }, []);

  const setQty = useCallback((productId, qty) => {
    setItems((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, qty: clampQty(qty) } : i))
    );
  }, []);

  const removeItem = useCallback((productId) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setSeenPrices({});
  }, []);

  const markPricesSeen = useCallback((products) => {
    setSeenPrices((prev) => {
      const next = { ...prev };
      for (const p of products) {
        next[p.id] = p.pricePaise;
      }
      return next;
    });
  }, []);

  const cartCount = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        seenPrices,
        cartCount,
        addItem,
        setQty,
        removeItem,
        clearCart,
        markPricesSeen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
