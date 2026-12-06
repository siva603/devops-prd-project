import { formatPrice } from './utils/formatPrice';

test('formats currency values cleanly', () => {
  expect(formatPrice(199.9)).toBe('199.90');
  expect(formatPrice('42.5', 2)).toBe('85.00');
});
