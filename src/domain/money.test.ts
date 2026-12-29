import { describe, expect, it } from 'vitest';
import { toCents, centsToPrice, lineTotal, submissionTotal, isValidTwoDecimals } from './money.ts';

describe('toCents', () => {
  it('converts two-decimal prices to integer cents', () => {
    expect(toCents(1.5)).toBe(150);
    expect(toCents(3)).toBe(300);
    expect(toCents(0.99)).toBe(99);
    expect(toCents(0)).toBe(0);
  });

  it('rejects prices with more than two decimals', () => {
    expect(() => toCents(1.999)).toThrow();
    expect(() => toCents(0.123)).toThrow();
  });
});

describe('centsToPrice', () => {
  it('formats cents as a two-decimal price', () => {
    expect(centsToPrice(150)).toBe(1.5);
    expect(centsToPrice(300)).toBe(3);
    expect(centsToPrice(99)).toBe(0.99);
    expect(centsToPrice(0)).toBe(0);
  });
});

describe('lineTotal', () => {
  it('computes quantity * unit price in exact integer cents', () => {
    expect(lineTotal(2, 1.5)).toBe(3);
    expect(lineTotal(1, 3)).toBe(3);
    expect(lineTotal(5, 0.99)).toBeCloseTo(4.95);
  });
});

describe('submissionTotal', () => {
  it('sums line totals exactly without floating-point drift (0.1 + 0.2)', () => {
    const rows = [
      { quantity: 1, unitPrice: 0.1 },
      { quantity: 1, unitPrice: 0.2 },
    ];
    expect(submissionTotal(rows)).toBe(0.3);
  });

  it('returns 0 for no rows', () => {
    expect(submissionTotal([])).toBe(0);
  });
});

describe('isValidTwoDecimals', () => {
  it('accepts zero, whole, and two-decimal prices', () => {
    expect(isValidTwoDecimals(0)).toBe(true);
    expect(isValidTwoDecimals(3)).toBe(true);
    expect(isValidTwoDecimals(1.5)).toBe(true);
    expect(isValidTwoDecimals(99999999.99)).toBe(true);
  });

  it('rejects more-than-two-decimal and negative prices', () => {
    expect(isValidTwoDecimals(1.999)).toBe(false);
    expect(isValidTwoDecimals(-1)).toBe(false);
    expect(isValidTwoDecimals(-0.01)).toBe(false);
  });
});
