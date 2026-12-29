import { describe, expect, it } from 'vitest';
import { submissionSchema } from './contract.ts';

type RawRow = { itemName: string; category: string; quantity: number; unitPrice: number };
type RawBody = { submissionId: string; date: string; rows: RawRow[] };

function validRow(overrides: Partial<RawRow> = {}): RawRow {
  return {
    itemName: 'Chocolate',
    category: 'golocinas',
    quantity: 2,
    unitPrice: 1.5,
    ...overrides,
  };
}

function validBody(overrides: Partial<RawBody> = {}): RawBody {
  return {
    submissionId: '3d9f8a2c-1b4e-4c7d-9e0f-2a6b8c0d1e3f',
    date: '2026-12-19',
    rows: [validRow()],
    ...overrides,
  };
}

describe('submission schema', () => {
  it('accepts a valid body', () => {
    const result = submissionSchema.safeParse(validBody());
    expect(result.success).toBe(true);
  });

  it('normalizes blank category to otros', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: [validRow({ category: '' })] }),
    );
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.rows[0].category).toBe('otros');
  });

  it('normalizes missing category to otros', () => {
    const { category: _, ...row } = validRow();
    const result = submissionSchema.safeParse(
      validBody({ rows: [row as unknown as RawRow] }),
    );
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.rows[0].category).toBe('otros');
  });

  it('rejects a non-enum category', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: [validRow({ category: 'otra' })] }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues[0];
      expect(String(issue.path)).toContain('rows');
      expect(String(issue.path)).toContain('category');
    }
  });

  it('rejects a bad UUID', () => {
    const result = submissionSchema.safeParse(validBody({ submissionId: 'not-a-uuid' }));
    expect(result.success).toBe(false);
  });

  it('rejects an impossible calendar date', () => {
    const result = submissionSchema.safeParse(validBody({ date: '2026-02-30' }));
    expect(result.success).toBe(false);
  });

  it('rejects a missing date', () => {
    const { date: _, ...rest } = validBody();
    const result = submissionSchema.safeParse(rest as any);
    expect(result.success).toBe(false);
  });

  it('rejects empty rows', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [] }));
    expect(result.success).toBe(false);
  });

  it('rejects more than 20 rows', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: Array(21).fill(validRow()) }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a blank item name', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [validRow({ itemName: '' })] }));
    expect(result.success).toBe(false);
  });

  it('rejects an item name over 120 chars after trim', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: [validRow({ itemName: 'x'.repeat(121) })] }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a non-integer quantity', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [validRow({ quantity: 1.5 })] }));
    expect(result.success).toBe(false);
  });

  it('rejects a quantity below 1', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [validRow({ quantity: 0 })] }));
    expect(result.success).toBe(false);
  });

  it('rejects a negative price', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [validRow({ unitPrice: -1 })] }));
    expect(result.success).toBe(false);
  });

  it('rejects a price over the cap', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: [validRow({ unitPrice: 100000000 })] }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a price with more than two decimals', () => {
    const result = submissionSchema.safeParse(validBody({ rows: [validRow({ unitPrice: 1.999 })] }));
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    const result = submissionSchema.safeParse({ ...validBody(), extra: 'field' as any });
    expect(result.success).toBe(false);
  });

  it('names the failing row and field in the message', () => {
    const result = submissionSchema.safeParse(
      validBody({ rows: [validRow({ quantity: 0 }), validRow()] }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) =>
        String(i.path).includes('quantity'),
      );
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('quantity');
      expect(String(issue!.path)).toContain('rows');
    }
  });
});
