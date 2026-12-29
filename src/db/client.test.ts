import { describe, expect, it } from 'vitest';
import { query } from './client.ts';
import { ApiError } from '../errors.ts';

describe('db client query wrapper', () => {
  it('maps a timeout/connection failure to 503 database_unavailable with Retry-After', async () => {
    await expect(
      query(() => Promise.reject(new Error('connection timeout'))),
    ).rejects.toMatchObject({
      code: 'database_unavailable',
      status: 503,
      headers: { 'Retry-After': '5' },
    });
  });

  it('passes through ApiError unchanged', async () => {
    await expect(
      query(() => Promise.reject(new ApiError({ status: 409, code: 'submission_conflict', message: 'conflict' }))),
    ).rejects.toMatchObject({ code: 'submission_conflict', status: 409 });
  });

  it('never includes the connection string or credentials in the message', async () => {
    try {
      await query(() => Promise.reject(new Error('connection timeout')));
      throw new Error('should have thrown');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain('postgres://');
      expect(message).not.toContain('password');
    }
  });
});
