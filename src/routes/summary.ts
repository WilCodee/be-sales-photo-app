import { Hono } from 'hono';
import { dailySummaryQuerySchema } from '../domain/contract.ts';
import type { SalesRepository } from '../db/repository.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';

export function summaryRoute(repository: SalesRepository) {
  const app = new Hono();

  app.get('', async (c) => {
    const date = c.req.query('date');
    const result = dailySummaryQuerySchema.safeParse({ date });
    if (!result.success) {
      throw new ApiError({
        status: ERROR_STATUS.invalid_date,
        code: 'invalid_date',
        message: `The date '${date ?? ''}' is missing or malformed. Use YYYY-MM-DD.`,
      });
    }

    const { total, rowCount } = await repository.getDailySummary(result.data.date);
    return c.json({ date: result.data.date, total, rowCount }, 200 as any);
  });

  return app;
}
