export type PriceRow = { quantity: number; unitPrice: number };

const CENTS_PER_UNIT = 100;
const MAX_PRICE = 99_999_999.99;

// Integer-cent money math. All totals are computed in cents to avoid
// floating-point drift (for example 0.1 + 0.2). Daily totals are computed
// in SQL per R9; this module is used for line totals and submission totals.
export function toCents(price: number): number {
  if (!isValidTwoDecimals(price)) {
    throw new Error(`Price must have at most two decimals: ${price}`);
  }
  return Math.round(price * CENTS_PER_UNIT);
}

export function centsToPrice(cents: number): number {
  return cents / CENTS_PER_UNIT;
}

export function lineTotal(quantity: number, unitPrice: number): number {
  return centsToPrice(toCents(unitPrice) * quantity);
}

export function submissionTotal(rows: PriceRow[]): number {
  let totalCents = 0;
  for (const row of rows) {
    totalCents += toCents(row.unitPrice) * row.quantity;
  }
  return centsToPrice(totalCents);
}

export function isValidTwoDecimals(price: number): boolean {
  if (!Number.isFinite(price) || price < 0 || price > MAX_PRICE) return false;
  const cents = price * CENTS_PER_UNIT;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}
