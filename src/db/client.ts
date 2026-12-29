import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { env } from '../env.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';

let firstQueryDone = false;

export const sql = neon(env.DATABASE_URL);
export const db = drizzle(sql);

// Wraps a database call with the free-tier cold-start timeout policy:
// the first query after idle gets the longer budget, later queries the
// normal budget. Timeouts and connection failures become 503
// database_unavailable with Retry-After. The underlying request is not
// cancelled, but the response returns promptly (R5).
export async function query<T>(fn: () => Promise<T>): Promise<T> {
  const isFirst = !firstQueryDone;
  firstQueryDone = true;
  const ms = isFirst ? env.DB_COLD_TIMEOUT_MS : env.DB_TIMEOUT_MS;

  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`database query timed out after ${ms} ms`)),
          ms,
        ),
      ),
    ]);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new ApiError({
      status: ERROR_STATUS.database_unavailable,
      code: 'database_unavailable',
      message: 'The sales service is waking up. Try again in a moment.',
      headers: { 'Retry-After': '5' },
    });
  }
}
