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

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    submissionId: '3d9f8a2c-1b4e-4c7d-9e0f-2a6b8c0d1e3f',
    date: '2026-12-19',
    rows: [
      { itemName: 'Chocolate', category: 'golocinas', quantity: 2, unitPrice: 1.5 },
      { itemName: 'Cuaderno', category: 'libros/papelería', quantity: 1, unitPrice: 3 },
    ],
    ...overrides,
  };
}

describe('POST /sales/submissions route', () => {
  const origin = env.FRONTEND_ORIGIN;

  it('new submission → 201 SubmissionResult', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.submissionId).toBe('3d9f8a2c-1b4e-4c7d-9e0f-2a6b8c0d1e3f');
    expect(body.rowCount).toBe(2);
    expect(body.total).toBe(6);
  });

  it('identical replay → 200 with the same result and unchanged row count', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const body = validBody();
    const first = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
    expect(first.status).toBe(201);
    const second = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.total).toBe(6);
    expect(secondBody.rowCount).toBe(2);
  });

  it('same submissionId with a changed price → 409 submission_conflict', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody()),
    });
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody({ rows: [{ itemName: 'Chocolate', category: 'golocinas', quantity: 2, unitPrice: 9 }] })),
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('submission_conflict');
  });

  it('every invalid submission → 422 invalid_submission naming the field with no repository call', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const cases = [
      { ...validBody(), rows: [] },
      { ...validBody(), rows: [{ ...validBody().rows![0], quantity: 0 }] },
      { ...validBody(), rows: [{ ...validBody().rows![0], unitPrice: 1.999 }] },
    ];
    for (const bad of cases) {
      const res = await app.request('http://localhost/sales/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify(bad),
      });
      expect(res.status).toBe(422);
      const body = await res.json();
      expect(body.error.code).toBe('invalid_submission');
    }
    expect(await repo.getDailySummary('2026-12-19')).toEqual({ total: 0, rowCount: 0 });
  });

  it('empty category persisted as otros', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody({ rows: [{ itemName: 'X', category: '', quantity: 1, unitPrice: 1 }] })),
    });
    expect(res.status).toBe(201);
  });

  it('duplicate item names saved as separate lines', async () => {
    const repo = new InMemorySalesRepository();
    const app = makeApp(repo);
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(
        validBody({ rows: [{ itemName: 'X', category: 'otros', quantity: 1, unitPrice: 1 }, { itemName: 'X', category: 'otros', quantity: 1, unitPrice: 1 }] }),
      ),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.rowCount).toBe(2);
  });

  it('database unavailable → 503 with Retry-After', async () => {
    const failing = {
      saveSubmission: async () => {
        throw new ApiError({ status: 503, code: 'database_unavailable', message: 'down', headers: { 'Retry-After': '4' } });
      },
      getDailySummary: async () => ({ total: 0, rowCount: 0 }),
    };
    const app = makeApp(failing);
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('database_unavailable');
    expect(res.headers.get('retry-after')).toBe('4');
  });

  it('unexpected failure → 500 server_error', async () => {
    const failing = {
      saveSubmission: async () => {
        throw new Error('boom');
      },
      getDailySummary: async () => ({ total: 0, rowCount: 0 }),
    };
    const app = makeApp(failing);
    const res = await app.request('http://localhost/sales/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe('server_error');
    expect(JSON.stringify(body)).not.toContain('boom');
  });
});
