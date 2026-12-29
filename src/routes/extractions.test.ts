import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../index.ts';
import { env } from '../env.ts';
import { ApiError, ERROR_STATUS } from '../errors.ts';
import type { SalesRepository } from '../db/repository.ts';

function makeFakeExtractor(handler: (photo: { bytes: Uint8Array; mimeType: string }) => Promise<{ rows: unknown[] }>) {
  return { extract: vi.fn(handler) };
}

const fakeRepository = {
  saveSubmission: async () => {
    throw new Error('extraction must not call the repository');
  },
  getDailySummary: async () => ({ total: 0, rowCount: 0 }),
} as unknown as SalesRepository;

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function formWithPhoto() {
  const form = new FormData();
  form.append('photo', new Blob([jpegBytes], { type: 'image/jpeg' }), 'photo.jpg');
  return form;
}

describe('POST /sales/extractions route', () => {
  const origin = env.FRONTEND_ORIGIN;

  it('returns 200 ExtractionResult with extractionId and rows', async () => {
    const extractor = makeFakeExtractor(async () => ({
      rows: [{ itemName: 'Chocolate', category: 'golocinas', quantity: 2, unitPrice: 1.5, uncertain: false }],
    }));
    const app = createApp({ frontendOrigin: origin, extractor, repository: fakeRepository } as any);
    const res = await app.request('http://localhost/sales/extractions', {
      method: 'POST',
      headers: { Origin: origin },
      body: formWithPhoto(),
    } as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.extractionId).toBeDefined();
    expect(Array.isArray(body.rows)).toBe(true);
    expect(res.headers.get('access-control-allow-origin')).toBe(origin);
    const text = JSON.stringify(body);
    expect(text).not.toContain('base64');
  });

  it('items: [] → 200 with rows: []', async () => {
    const extractor = makeFakeExtractor(async () => ({ rows: [] }));
    const app = createApp({ frontendOrigin: origin, extractor, repository: fakeRepository } as any);
    const res = await app.request('http://localhost/sales/extractions', {
      method: 'POST',
      headers: { Origin: origin },
      body: formWithPhoto(),
    } as any);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.rows).toEqual([]);
  });

  it('extractor errors are returned as ErrorResponse with Retry-After where applicable', async () => {
    const extractor = makeFakeExtractor(async () => {
      throw new ApiError({
        status: ERROR_STATUS.ai_unavailable,
        code: 'ai_unavailable',
        message: 'The reading service is unavailable.',
        headers: { 'Retry-After': '3' },
      });
    });
    const app = createApp({ frontendOrigin: origin, extractor, repository: fakeRepository } as any);
    const res = await app.request('http://localhost/sales/extractions', {
      method: 'POST',
      headers: { Origin: origin },
      body: formWithPhoto(),
    } as any);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('ai_unavailable');
    expect(res.headers.get('retry-after')).toBe('3');
  });

  it('extractor receives the photo bytes and MIME type', async () => {
    let received: { bytes: Uint8Array; mimeType: string } | null = null;
    const extractor = makeFakeExtractor(async (photo) => {
      received = photo;
      return { rows: [] };
    });
    const app = createApp({ frontendOrigin: origin, extractor, repository: fakeRepository } as any);
    await app.request('http://localhost/sales/extractions', {
      method: 'POST',
      headers: { Origin: origin },
      body: formWithPhoto(),
    } as any);
    expect(received).not.toBeNull();
    expect(received!.mimeType).toBe('image/jpeg');
    expect(Array.from(received!.bytes)).toEqual(Array.from(jpegBytes));
  });
});
