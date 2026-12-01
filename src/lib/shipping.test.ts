import { describe, it, expect } from 'vitest';
import {
  calculateOrderShipping,
  cartUsesProductShippingOverride,
  getProductShippingFee,
} from './shipping';

describe('shipping', () => {
  it('uses global fee when product has no override', () => {
    expect(getProductShippingFee({ shippingFee: undefined }, 150)).toBe(150);
  });

  it('uses product override when set', () => {
    expect(getProductShippingFee({ shippingFee: 80 }, 150)).toBe(80);
  });

  it('allows free shipping override', () => {
    expect(getProductShippingFee({ shippingFee: 0 }, 150)).toBe(0);
  });

  it('uses highest rate in mixed cart', () => {
    const fee = calculateOrderShipping(
      [
        { product: { shippingFee: 50 } },
        { product: {} },
        { product: { shippingFee: 200 } },
      ],
      150
    );
    expect(fee).toBe(200);
  });

  it('detects when cart uses a product override', () => {
    expect(
      cartUsesProductShippingOverride([{ product: { shippingFee: 99 } }], 150)
    ).toBe(true);
    expect(cartUsesProductShippingOverride([{ product: {} }], 150)).toBe(false);
  });

  it('charges no shipping for a digital product, ignoring any override', () => {
    expect(getProductShippingFee({ isDigital: true }, 150)).toBe(0);
    expect(getProductShippingFee({ isDigital: true, shippingFee: 200 }, 150)).toBe(0);
  });

  it('an all-digital cart ships free', () => {
    expect(
      calculateOrderShipping(
        [{ product: { isDigital: true } }, { product: { isDigital: true } }],
        150
      )
    ).toBe(0);
  });

  it('a mixed cart still charges shipping for the physical items', () => {
    expect(
      calculateOrderShipping(
        [{ product: { isDigital: true } }, { product: {} }],
        150
      )
    ).toBe(150);
  });

  it('does not treat a digital item as a custom product rate', () => {
    expect(
      cartUsesProductShippingOverride(
        [{ product: { isDigital: true } }, { product: {} }],
        150
      )
    ).toBe(false);
  });
});

describe('courses are never shipped', () => {
  // The course product carried isDigital=true purely to suppress delivery,
  // which surfaced as a "Digital" badge on a three-day in-person course.
  // Being a course is now enough on its own.
  const course = { category: 'Training', isDigital: false } as const;

  it('charges no delivery on a course even with isDigital off', () => {
    expect(getProductShippingFee(course, 150)).toBe(0);
  });

  it('ignores a shipping override set on a course', () => {
    expect(getProductShippingFee({ ...course, shippingFee: 300 }, 150)).toBe(0);
  });

  it('charges nothing for a cart holding only a course', () => {
    expect(calculateOrderShipping([{ product: course }], 150)).toBe(0);
  });

  it('still charges the physical item when a course shares the cart', () => {
    expect(
      calculateOrderShipping([{ product: course }, { product: { isDigital: false } }], 150)
    ).toBe(150);
  });

  it('does not count a course as a custom shipping rate', () => {
    expect(cartUsesProductShippingOverride([{ product: course }], 150)).toBe(false);
  });
});
