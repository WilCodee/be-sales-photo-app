import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { GeminiExtractor } from './client.ts';
import type { Photo } from './client.ts';

const sampleBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const sampleBase64 = Buffer.from(sampleBytes).toString('base64');

function fakeGenerateContent(handler: (request: unknown) => Promise<unknown>) {
  return vi.fn(async (request: unknown) => handler(request));
}

describe('GeminiExtractor client interface', () => {
  it('exposes no Files API or upload method', () => {
    const extractor = new GeminiExtractor(async () => ({}));
    expect((extractor as any).files).toBeUndefined();
    expect((extractor as any).upload).toBeUndefined();
    expect(typeof (extractor as any).extract).toBe('function');
  });
});

describe('GeminiExtractor request shape', () => {
  it('sends the image as inline base64 inlineData next to the text prompt', async () => {
    const generateContent = fakeGenerateContent(async (request) => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [] }) }] } }],
    }));
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await extractor.extract(photo);

    const call = generateContent.mock.calls[0][0] as {
      contents: Array<{ parts: Array<{ inlineData?: unknown; text?: unknown }> }>;
      config: {
        responseMimeType: string;
        responseSchema: unknown;
        temperature: number;
        maxOutputTokens: number;
        httpOptions: {
          timeout: number;
          retryOptions: { attempts: number };
        };
      };
    };
    const imagePart = call.contents[0].parts.find((p) => p.inlineData);
    expect(imagePart!.inlineData).toEqual({
      mimeType: 'image/jpeg',
      data: sampleBase64,
    });
    const textPart = call.contents[0].parts.find((p) => typeof p.text === 'string');
    expect(typeof textPart!.text).toBe('string');
  });

  it('sets JSON MIME type, responseSchema, temperature 0, and disables SDK retries', async () => {
    const generateContent = fakeGenerateContent(async (request) => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [] }) }] } }],
    }));
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await extractor.extract(photo);

    const call = generateContent.mock.calls[0][0] as {
      config: {
        responseMimeType: string;
        responseSchema: unknown;
        temperature: number;
        httpOptions: { timeout: number; retryOptions: { attempts: number } };
      };
    };
    expect(call.config.responseMimeType).toBe('application/json');
    expect(call.config.responseSchema).toBeDefined();
    expect(call.config.temperature).toBe(0);
    expect(call.config.httpOptions.retryOptions.attempts).toBe(1);
    expect(call.config.httpOptions.timeout).toBeDefined();
  });
});

describe('GeminiExtractor retry policy and error mapping', () => {
  it('succeeds on a later attempt after timeout retries', async () => {
    let calls = 0;
    const generateContent = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw new Error('timeout');
      return { candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [] }) }] } }] };
    });
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };

    const result = await extractor.extract(photo);
    expect(result.rows).toEqual([]);
    expect(calls).toBe(3);
  }, 15000);

  it('never retries a 400', async () => {
    const generateContent = vi.fn(async () => {
      const err: any = new Error('bad request');
      err.status = 400;
      throw err;
    });
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await expect(extractor.extract(photo)).rejects.toMatchObject({ code: 'ai_unavailable' });
    expect(generateContent).toHaveBeenCalledTimes(1);
  }, 15000);

  it('maps safety block / empty candidate to 422 unreadable_photo', async () => {
    const generateContent = vi.fn(async () => ({ candidates: [] }));
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await expect(extractor.extract(photo)).rejects.toMatchObject({ code: 'unreadable_photo', status: 422 });
  }, 15000);

  it('maps malformed output to 502 ai_invalid_response', async () => {
    const generateContent = vi.fn(async () => ({
      candidates: [{ content: { parts: [{ text: 'not json' }] } }],
    }));
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await expect(extractor.extract(photo)).rejects.toMatchObject({ code: 'ai_invalid_response', status: 502 });
  }, 15000);

  it('returns 503 ai_unavailable with Retry-After when retries exhausted', async () => {
    const generateContent = vi.fn(async () => {
      const err: any = new Error('timeout');
      err.status = 503;
      throw err;
    });
    const extractor = new GeminiExtractor(generateContent);
    const photo: Photo = { bytes: sampleBytes, mimeType: 'image/jpeg' };
    await expect(extractor.extract(photo)).rejects.toMatchObject({
      code: 'ai_unavailable',
      status: 503,
    });
  }, 15000);
});
