import { createContext, useCallback, useMemo, useState } from 'react';

export const CartContext = createContext(null);

// Minimal in-memory cart stub for Part F2; full localStorage persistence and
// price/stock refresh are implemented in Part F3.
export function CartProvider({ children }) {
  const [items, setItems] = useState([]);

  const addItem = useCallback((product, qty = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, qty: Math.min(99, i.qty + qty) }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          pricePaise: product.pricePaise,
          imageUrl: product.imageUrl,
          qty: Math.min(99, Math.max(1, qty)),
        },
      ];
    });
  }, []);

  const cartCount = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items]
  );

  return (
    <CartContext.Provider value={{ items, cartCount, addItem }}>
      {children}
    </CartContext.Provider>
  );
}
