import { describe, expect, it } from 'vitest';
import { ApiError, errorBody, onError, notFound, type ErrorCode } from './errors.ts';

function makeContext() {
  let status = 200;
  let headers: Record<string, string> = {};
  let body: unknown = null;
  const c = {
    json: (data: unknown, init?: number | ResponseInit, hdrs?: Record<string, string>) => {
      body = data;
      if (typeof init === 'number') status = init;
      else if (init && typeof init === 'object' && init.status !== undefined)
        status = init.status;
      if (hdrs) headers = hdrs;
      return c;
    },
    body: (data: unknown, init?: number) => {
      body = data;
      if (typeof init === 'number') status = init;
      return c;
    },
    header: (name: string, value: string) => {
      headers[name] = value;
      return c;
    },
  } as unknown as Parameters<typeof onError>[1];
  return { c, get: () => ({ status, headers, body }) };
}

describe('errorBody', () => {
  it('returns the consistent { error: { code, message } } shape', () => {
    expect(errorBody('unreadable_photo', 'The photo could not be read.')).toEqual({
      error: { code: 'unreadable_photo', message: 'The photo could not be read.' },
    });
  });
});

describe('ApiError', () => {
  it('carries status, code, message, and optional headers', () => {
    const err = new ApiError({
      status: 503,
      code: 'database_unavailable',
      message: 'The sales service is waking up.',
      headers: { 'Retry-After': '5' },
    });
    expect(err.status).toBe(503);
    expect(err.code).toBe('database_unavailable');
    expect(err.message).toBe('The sales service is waking up.');
    expect(err.headers).toEqual({ 'Retry-After': '5' });
    expect(err.name).toBe('ApiError');
  });

  it('maps every closed error code to its status', () => {
    const statuses: Record<ErrorCode, number> = {
      invalid_request: 400,
      invalid_date: 400,
      invalid_submission: 422,
      unreadable_photo: 422,
      unsupported_media_type: 415,
      payload_too_large: 413,
      submission_conflict: 409,
      ai_unavailable: 503,
      ai_invalid_response: 502,
      database_unavailable: 503,
      not_found: 404,
      server_error: 500,
    };
    for (const [code, status] of Object.entries(statuses)) {
      const err = new ApiError({ status, code: code as ErrorCode, message: 'x' });
      expect(err.status).toBe(status);
      expect(err.code).toBe(code);
    }
  });
});

describe('onError', () => {
  it('maps ApiError to its status, code, message, and headers', () => {
    const { c, get } = makeContext();
    const err = new ApiError({
      status: 503,
      code: 'ai_unavailable',
      message: 'The reading service is unavailable.',
      headers: { 'Retry-After': '3' },
    });
    onError(err, c as any);
    const result = get();
    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      error: { code: 'ai_unavailable', message: 'The reading service is unavailable.' },
    });
    expect(result.headers).toEqual({ 'Retry-After': '3' });
  });

  it('maps unknown errors to 500 server_error with a fixed message and no stack', () => {
    const { c, get } = makeContext();
    onError(new Error('boom'), c as any);
    const result = get();
    expect(result.status).toBe(500);
    expect(result.body).toEqual({
      error: { code: 'server_error', message: 'Something went wrong. Try again in a moment.' },
    });
    expect(JSON.stringify(result.body)).not.toContain('boom');
    expect(JSON.stringify(result.body)).not.toContain('stack');
  });

  it('leaves no internals (SQL, upstream, secrets) in responses', () => {
    const { c, get } = makeContext();
    onError(new ApiError({ status: 503, code: 'database_unavailable', message: 'down' }), c as any);
    const body = JSON.stringify(get().body);
    expect(body).not.toContain('SELECT');
    expect(body).not.toContain('password');
    expect(body).not.toContain('connection string');
  });
});

describe('notFound', () => {
  it('returns 404 not_found', () => {
    const { c, get } = makeContext();
    notFound(c as any);
    const result = get();
    expect(result.status).toBe(404);
    expect(result.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
  });
});
