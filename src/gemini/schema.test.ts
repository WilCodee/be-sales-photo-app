import { describe, expect, it } from 'vitest';
import { extractionSchema, parseAiOutput } from './schema.ts';
import { CATEGORIES } from '../domain/categories.ts';

describe('extractionSchema', () => {
  it('requires items array with name, quantity, unitPrice, category, uncertain per entry', () => {
    const valid = {
      items: [
        {
          name: 'Chocolate',
          quantity: 2,
          unitPrice: 1.5,
          category: 'golocinas',
          uncertain: false,
        },
      ],
    };
    const result = extractionSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('accepts an empty items array', () => {
    const result = extractionSchema.safeParse({ items: [] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.items).toEqual([]);
  });

  it('rejects malformed JSON when parsed through parseAiOutput', () => {
    expect(() => parseAiOutput('{ not valid json')).toThrow();
  });

  it('rejects missing fields', () => {
    expect(() =>
      parseAiOutput(JSON.stringify({ items: [{ name: 'Chocolate' }] })),
    ).toThrow();
  });

  it('rejects unknown categories', () => {
    expect(() =>
      parseAiOutput(
        JSON.stringify({
          items: [{ name: 'Chocolate', quantity: 1, unitPrice: 1, category: 'otra', uncertain: false }],
        }),
      ),
    ).toThrow();
  });

  it('rejects quantity below 1', () => {
    expect(() =>
      parseAiOutput(
        JSON.stringify({
          items: [{ name: 'Chocolate', quantity: 0, unitPrice: 1, category: 'otros', uncertain: false }],
        }),
      ),
    ).toThrow();
  });

  it('rejects more-than-two-decimal prices', () => {
    expect(() =>
      parseAiOutput(
        JSON.stringify({
          items: [{ name: 'Chocolate', quantity: 1, unitPrice: 1.999, category: 'otros', uncertain: false }],
        }),
      ),
    ).toThrow();
  });

  it('uses only the six fixed categories from the contract', () => {
    expect(CATEGORIES).toEqual([
      'golocinas',
      'ropa',
      'libros/papelería',
      'belleza',
      'regalos',
      'otros',
    ]);
    for (const cat of CATEGORIES) {
      const result = extractionSchema.safeParse({
        items: [{ name: 'X', quantity: 1, unitPrice: 1, category: cat, uncertain: false }],
      });
      expect(result.success).toBe(true);
    }
  });

  it('maps name to itemName in parsed output', () => {
    const rows = parseAiOutput(
      JSON.stringify({
        items: [{ name: 'Chocolate', quantity: 2, unitPrice: 1.5, category: 'golocinas', uncertain: false }],
      }),
    );
    expect(rows).toEqual([
      { itemName: 'Chocolate', category: 'golocinas', quantity: 2, unitPrice: 1.5, uncertain: false },
    ]);
  });
});
