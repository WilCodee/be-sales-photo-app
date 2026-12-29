import { Hono } from 'hono';
import { submissionSchema } from '../domain/contract.ts';
import type { SalesRepository } from '../db/repository.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';

export function submissionsRoute(repository: SalesRepository) {
  const app = new Hono();

  app.post('', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw new ApiError({
        status: ERROR_STATUS.invalid_submission,
        code: 'invalid_submission',
        message: 'Invalid submission body.',
      });
    }

    const result = submissionSchema.safeParse(body);
    if (!result.success) {
      throw new ApiError({
        status: ERROR_STATUS.invalid_submission,
        code: 'invalid_submission',
        message: 'Invalid submission data.',
      });
    }

    const { submissionId, date, rows } = result.data;
    const { submission, isReplay } = await repository.saveSubmission({
      submissionId,
      date,
      rows,
    });
    const status = isReplay ? 200 : 201;
    return c.json(submission, status as any);
  });

  return app;
}
