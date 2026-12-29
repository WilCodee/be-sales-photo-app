import { eq, sql } from 'drizzle-orm';
import { sales } from './schema.ts';
import { db, query } from './client.ts';
import { submissionTotal } from '../domain/money.ts';
import type { SubmissionRow, SubmissionResult } from '../domain/contract.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';

export interface SaveOutcome {
  submission: SubmissionResult;
  isReplay: boolean;
}

export interface SalesRepository {
  saveSubmission(args: {
    submissionId: string;
    date: string;
    rows: SubmissionRow[];
  }): Promise<SaveOutcome>;
  getDailySummary(date: string): Promise<{ total: number; rowCount: number }>;
}

function toSubmissionResult(
  submissionId: string,
  date: string,
  rows: SubmissionRow[],
): SubmissionResult {
  return {
    submissionId,
    date,
    total: submissionTotal(rows),
    rowCount: rows.length,
  };
}

function rowsMatch(stored: SubmissionRow[], submitted: SubmissionRow[]): boolean {
  if (stored.length !== submitted.length) return false;
  return stored.every(
    (s, i) =>
      s.itemName === submitted[i].itemName &&
      s.category === submitted[i].category &&
      s.quantity === submitted[i].quantity &&
      s.unitPrice === submitted[i].unitPrice,
  );
}

// ---------------------------------------------------------------------------
// In-memory implementation (used by endpoint tests, no Neon connection)
// ---------------------------------------------------------------------------

type StoredSubmission = { date: string; rows: SubmissionRow[] };

export class InMemorySalesRepository implements SalesRepository {
  private submissions = new Map<string, StoredSubmission>();

  async saveSubmission({ submissionId, date, rows }: {
    submissionId: string;
    date: string;
    rows: SubmissionRow[];
  }): Promise<SaveOutcome> {
    const existing = this.submissions.get(submissionId);
    if (existing) {
      if (rowsMatch(existing.rows, rows)) {
        return {
          submission: toSubmissionResult(submissionId, date, rows),
          isReplay: true,
        };
      }
      throw new ApiError({
        status: ERROR_STATUS.submission_conflict,
        code: 'submission_conflict',
        message: 'This confirmation was already saved with different lines.',
      });
    }
    this.submissions.set(submissionId, { date, rows: [...rows] });
    return {
      submission: toSubmissionResult(submissionId, date, rows),
      isReplay: false,
    };
  }

  async getDailySummary(date: string) {
    let totalCents = 0;
    let count = 0;
    for (const stored of this.submissions.values()) {
      if (stored.date !== date) continue;
      for (const row of stored.rows) {
        count += 1;
        totalCents += Math.round(row.unitPrice * 100) * row.quantity;
      }
    }
    return { total: totalCents / 100, rowCount: count };
  }
}

// ---------------------------------------------------------------------------
// Drizzle implementation (production, backed by Neon)
// ---------------------------------------------------------------------------

export class DrizzleSalesRepository implements SalesRepository {
  async saveSubmission({ submissionId, date, rows }: {
    submissionId: string;
    date: string;
    rows: SubmissionRow[];
  }): Promise<SaveOutcome> {
    const values = rows.map((row, i) => ({
      submission_id: submissionId,
      line_no: i + 1,
      sale_date: date,
      item_name: row.itemName,
      category: row.category,
      quantity: row.quantity,
      unit_price: row.unitPrice,
    }));

    const existed = await query(async () => {
      const found = await db
        .select({ id: sales.submission_id })
        .from(sales)
        .where(eq(sales.submission_id, submissionId))
        .limit(1);
      return found.length > 0;
    });

    await query(async () => {
      await db.insert(sales).values(values as any).onConflictDoNothing();
    });

    const stored = await query(async () => {
      return db
        .select({
          line_no: sales.line_no,
          item_name: sales.item_name,
          category: sales.category,
          quantity: sales.quantity,
          unit_price: sales.unit_price,
        })
        .from(sales)
        .where(eq(sales.submission_id, submissionId));
    });

    const storedRows: SubmissionRow[] = stored.map((s) => ({
      itemName: s.item_name,
      category: s.category as unknown as SubmissionRow['category'],
      quantity: s.quantity,
      unitPrice: Number.parseFloat(String(s.unit_price)),
    }));

    if (!rowsMatch(storedRows, rows)) {
      throw new ApiError({
        status: ERROR_STATUS.submission_conflict,
        code: 'submission_conflict',
        message: 'This confirmation was already saved with different lines.',
      });
    }

    return {
      submission: toSubmissionResult(submissionId, date, rows),
      isReplay: existed,
    };
  }

  async getDailySummary(date: string) {
    const result = await query(async () => {
      return db
        .select({
          rowCount: sql<number>`count(*)`.mapWith(Number),
          total: sql<string>`coalesce(sum(${sales.quantity} * ${sales.unit_price}), 0)`.mapWith(
            (v) => Number.parseFloat(v),
          ),
        })
        .from(sales)
        .where(eq(sales.sale_date, date));
    });
    const row = result[0];
    return { total: row?.total ?? 0, rowCount: row?.rowCount ?? 0 };
  }
}
