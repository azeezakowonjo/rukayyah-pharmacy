export type CartLine = {
  medicine_id: string;
  sku: string;
  name: string;
  qty: number;
  unit_price: number;
  requires_rx?: boolean;
};

export function addToPosCart(cart: CartLine[], incoming: CartLine): CartLine[] {
  const idx = cart.findIndex((row) => row.medicine_id === incoming.medicine_id);
  if (idx === -1) return [...cart, incoming];
  const next = [...cart];
  next[idx] = { ...next[idx], qty: next[idx].qty + incoming.qty };
  return next;
}
