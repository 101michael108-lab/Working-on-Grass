import type { Product } from '@/lib/types';
import { isCourse } from '@/lib/courses';

export type ShippingProduct = Pick<Product, 'shippingFee' | 'isDigital'> &
  Partial<Pick<Product, 'category' | 'course'>>;

/**
 * Exactly the product fields shipping depends on.
 *
 * The server prices from a trimmed copy of each product rather than the whole
 * document, and that copy kept `isDigital` but dropped `category`. With the
 * flag off, a course showed "Delivery: Free" in the cart — which passes the
 * whole product — and was charged R150 at PayFast. Anything that does not hold
 * a full product builds its shipping input here, so the fields shipping reads
 * are listed in one place and a call site cannot leave one behind.
 */
export function shippingFieldsOf(product: ShippingProduct): ShippingProduct {
  return {
    shippingFee: product.shippingFee,
    isDigital: product.isDigital,
    category: product.category,
    course: product.course,
  };
}

/**
 * Nothing to post: a download, or a seat on a course.
 *
 * Courses used to rely on `isDigital` being ticked, which is both a lie in the
 * data — it surfaced as a "Digital" badge on an in-person course — and a
 * silent trap, since forgetting the tick would have charged delivery on a
 * three-day course in Modimolle.
 */
function isUnshippable(product: ShippingProduct): boolean {
  return !!product.isDigital || isCourse(product);
}

/** Effective shipping for one product (digital → free, else override or store default). */
export function getProductShippingFee(
  product: ShippingProduct,
  globalShippingFee: number
): number {
  if (isUnshippable(product)) return 0;
  if (
    product.shippingFee != null &&
    !Number.isNaN(product.shippingFee) &&
    product.shippingFee >= 0
  ) {
    return product.shippingFee;
  }
  return globalShippingFee;
}

/** Order shipping = highest applicable rate among cart lines (per-product override or global). */
export function calculateOrderShipping(
  cartItems: { product: ShippingProduct }[],
  globalShippingFee: number
): number {
  if (cartItems.length === 0) return globalShippingFee;

  return cartItems.reduce(
    (max, item) => Math.max(max, getProductShippingFee(item.product, globalShippingFee)),
    0
  );
}

export function cartUsesProductShippingOverride(
  cartItems: { product: ShippingProduct }[],
  globalShippingFee: number
): boolean {
  // Digital items are free by category, not a custom rate the admin set —
  // don't let them flip the "product rate" label on.
  return cartItems.some(
    (item) =>
      !isUnshippable(item.product) &&
      getProductShippingFee(item.product, globalShippingFee) !== globalShippingFee
  );
}
