/**
 * Parses a numeric or string price safely, returning 0 when invalid.
 */
export function parsePrice(value: string | number | undefined): number {
  const price = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
  return Number.isNaN(price) || !Number.isFinite(price) ? 0 : price;
}

/**
 * Formats a numeric or string price (optionally multiplied by quantity) to 2 decimal places.
 */
export function formatPrice(value: string | number | undefined, quantity = 1): string {
  return (parsePrice(value) * quantity).toFixed(2);
}
