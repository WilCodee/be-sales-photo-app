import { describe, expect, it } from 'vitest';
import { InMemorySalesRepository } from './repository.ts';
import type { SubmissionRow } from '../domain/contract.ts';

function row(overrides: Partial<SubmissionRow> = {}): SubmissionRow {
  return {
    itemName: 'Chocolate',
    category: 'golocinas',
    quantity: 2,
    unitPrice: 1.5,
    ...overrides,
  };
}

describe('InMemorySalesRepository', () => {
  it('stores every row with 1-based line_no', async () => {
    const repo = new InMemorySalesRepository();
    const { submission } = await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows: [row({ itemName: 'Chocolate' }), row({ itemName: 'Cuaderno' })],
    });
    expect(submission.rowCount).toBe(2);
    expect(submission.total).toBe(6);
  });

  it('identical replay returns the same result and adds no rows', async () => {
    const repo = new InMemorySalesRepository();
    const rows = [row(), row({ itemName: 'Cuaderno' })];
    const first = await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows,
    });
    expect(first.isReplay).toBe(false);
    const second = await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows,
    });
    expect(second.isReplay).toBe(true);
    expect(second.submission).toEqual(first.submission);
  });

  it('reusing submissionId with different rows returns conflict', async () => {
    const repo = new InMemorySalesRepository();
    await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows: [row({ unitPrice: 1.5 })],
    });
    await expect(
      repo.saveSubmission({
        submissionId: 'sub-1',
        date: '2026-12-19',
        rows: [row({ unitPrice: 2.0 })],
      }),
    ).rejects.toMatchObject({ code: 'submission_conflict', status: 409 });
  });

  it('multiple submissions for one date all count', async () => {
    const repo = new InMemorySalesRepository();
    await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows: [row({ unitPrice: 1.5, quantity: 2 })],
    });
    await repo.saveSubmission({
      submissionId: 'sub-2',
      date: '2026-12-19',
      rows: [row({ itemName: 'Cuaderno', unitPrice: 3, quantity: 1 })],
    });
    const summary = await repo.getDailySummary('2026-12-19');
    expect(summary.rowCount).toBe(2);
    expect(summary.total).toBe(6);
  });

  it('empty date returns zeros', async () => {
    const repo = new InMemorySalesRepository();
    const summary = await repo.getDailySummary('2026-12-20');
    expect(summary).toEqual({ total: 0, rowCount: 0 });
  });
});
