import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index.ts';
import type { Extractor } from './gemini/client.ts';

const fakeExtractor = { extract: vi.fn(async () => ({ rows: [] })) } as unknown as Extractor;
const fakeRepository = {
  saveSubmission: async () => ({
    submission: { submissionId: 'x', date: '2026-12-19', total: 0, rowCount: 0 },
    isReplay: false,
  }),
  getDailySummary: async () => ({ total: 0, rowCount: 0 }),
} as unknown as {
  saveSubmission: (_: unknown) => Promise<any>;
  getDailySummary: (_: unknown) => Promise<any>;
};

function allowedOrigin() {
  return 'http://localhost:3000';
}

describe('createApp CORS', () => {
  it('echoes the matching Access-Control-Allow-Origin for an allowed origin', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/sales/extractions', {
      headers: { Origin: allowedOrigin() },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe(allowedOrigin());
  });

  it('never returns * for a disallowed origin', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/sales/extractions', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('never reflects unknown origins', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/sales/extractions', {
      headers: { Origin: 'http://localhost:9999' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('never sets credentials', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/sales/extractions', {
      headers: { Origin: allowedOrigin() },
    });
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('handles OPTIONS preflight for an allowed origin', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/sales/extractions', {
      method: 'OPTIONS',
      headers: {
        Origin: allowedOrigin(),
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(allowedOrigin());
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
    expect(res.headers.get('access-control-allow-headers')).toContain('Content-Type');
  });

  it('returns 404 not_found JSON for unknown routes', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/unknown');
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
  });

  it('does not allow unknown origins on unknown routes either', async () => {
    const app = createApp({ frontendOrigin: allowedOrigin(), extractor: fakeExtractor, repository: fakeRepository });
    const res = await app.request('http://localhost/unknown', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
