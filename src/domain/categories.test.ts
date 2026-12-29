import { describe, expect, it } from 'vitest';
import { CATEGORIES, isCategory, normalizeCategory } from './categories.ts';

describe('CATEGORIES', () => {
  it('contains exactly the six fixed values', () => {
    expect(CATEGORIES).toEqual([
      'golocinas',
      'ropa',
      'libros/papelería',
      'belleza',
      'regalos',
      'otros',
    ]);
  });
});

describe('isCategory', () => {
  it.each(CATEGORIES)('returns true for %s', (value) => {
    expect(isCategory(value)).toBe(true);
  });

  it('returns false for non-strings and unknown values', () => {
    expect(isCategory('')).toBe(false);
    expect(isCategory('otra cosa')).toBe(false);
    expect(isCategory('OTROS')).toBe(false);
    expect(isCategory(null)).toBe(false);
    expect(isCategory(undefined)).toBe(false);
    expect(isCategory(123)).toBe(false);
  });
});

describe('normalizeCategory', () => {
  it('passes valid categories through unchanged', () => {
    expect(normalizeCategory('golocinas')).toBe('golocinas');
    expect(normalizeCategory('otros')).toBe('otros');
  });

  it('maps blank or missing values to otros', () => {
    expect(normalizeCategory('')).toBe('otros');
    expect(normalizeCategory('   ')).toBe('otros');
    expect(normalizeCategory(null)).toBe('otros');
    expect(normalizeCategory(undefined)).toBe('otros');
  });

  it('does not normalize unknown non-blank values to otros', () => {
    expect(normalizeCategory('otra cosa')).toBe('otra cosa');
    expect(normalizeCategory('OTROS')).toBe('OTROS');
  });
});
