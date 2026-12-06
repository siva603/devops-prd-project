import { formatPrice, parsePrice } from './formatPrice';

describe('formatPrice utilities', () => {
  test('parsePrice parses numbers and numeric strings', () => {
    expect(parsePrice(49.5)).toBe(49.5);
    expect(parsePrice('129.99')).toBe(129.99);
  });

  test('parsePrice returns 0 for invalid or undefined values', () => {
    expect(parsePrice(undefined)).toBe(0);
    expect(parsePrice('not-a-number')).toBe(0);
    expect(parsePrice(Number.POSITIVE_INFINITY)).toBe(0);
  });

  test('formatPrice formats values and multiplies by quantity', () => {
    expect(formatPrice(10)).toBe('10.00');
    expect(formatPrice('25.5')).toBe('25.50');
    expect(formatPrice('12.50', 3)).toBe('37.50');
    expect(formatPrice(undefined)).toBe('0.00');
  });
});
