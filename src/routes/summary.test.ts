import { describe, expect, it } from 'vitest';
import { createApp } from '../index.ts';
import { env } from '../env.ts';
import { InMemorySalesRepository } from '../db/repository.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';
import type { Extractor } from '../gemini/client.ts';

const fakeExtractor = { extract: async () => ({ rows: [] }) } as unknown as Extractor;

function makeApp(repository: unknown) {
  return createApp({
    frontendOrigin: env.FRONTEND_ORIGIN,
    extractor: fakeExtractor,
    repository: repository as unknown as Parameters<typeof createApp>[0]['repository'],
  });
}

describe('GET /sales/daily-summary route', () => {
  const origin = env.FRONTEND_ORIGIN;

  it('returns total and rowCount across all confirmations for a date', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    await repo.saveSubmission({
      submissionId: 'sub-1',
      date: '2026-12-19',
      rows: [{ itemName: 'Chocolate', category: 'golocinas', quantity: 2, unitPrice: 1.5 }],
    });
    await repo.saveSubmission({
      submissionId: 'sub-2',
      date: '2026-12-19',
      rows: [{ itemName: 'Cuaderno', category: 'libros/papelería', quantity: 1, unitPrice: 3 }],
    });
    await repo.saveSubmission({
      submissionId: 'sub-3',
      date: '2026-12-18',
      rows: [{ itemName: 'X', category: 'otros', quantity: 1, unitPrice: 1 }],
    });

    const res = await app.request(`http://localhost/sales/daily-summary?date=2026-12-19`, {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ date: '2026-12-19', total: 6, rowCount: 2 });
  });

  it('empty date → 200 with zeros', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request(`http://localhost/sales/daily-summary?date=2026-12-20`, {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ date: '2026-12-20', total: 0, rowCount: 0 });
  });

  it('missing date → 400 invalid_date without calling the repository', async () => {
    let called = false;
    const repo = {
      getDailySummary: async () => { called = true; return { total: 0, rowCount: 0 }; },
    } as unknown;
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/daily-summary', {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('invalid_date');
    expect(called).toBe(false);
  });

  it('malformed date → 400 invalid_date', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/daily-summary?date=19-12-2026', {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('invalid_date');
  });

  it('impossible calendar date → 400 invalid_date', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/daily-summary?date=2026-02-30', {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('invalid_date');
  });

  it('repository unavailable → 503 database_unavailable with Retry-After', async () => {
    const failing = {
      getDailySummary: async () => {
        throw new ApiError({ status: 503, code: 'database_unavailable', message: 'down', headers: { 'Retry-After': '4' } });
      },
    };
    const app = makeApp(failing);
    const res = await app.request('http://localhost/sales/daily-summary?date=2026-12-19', {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('database_unavailable');
    expect(res.headers.get('retry-after')).toBe('4');
  });

  it('unexpected failure → 500 server_error', async () => {
    const failing = {
      getDailySummary: async () => { throw new Error('boom'); },
    };
    const app = makeApp(failing);
    const res = await app.request('http://localhost/sales/daily-summary?date=2026-12-19', {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe('server_error');
    expect(JSON.stringify(body)).not.toContain('boom');
  });
});
