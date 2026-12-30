export const CART_STORAGE_KEY = 'rukayyah_cart_snapshot_v1';

export function clearCartAfterVerifiedPayment(
  paymentStatus: string,
  setCart: (items: never[]) => void
): boolean {
  if (paymentStatus.toUpperCase() !== 'PAID') {
    return false;
  }

  setCart([]);
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(CART_STORAGE_KEY);
  }
  return true;
}
