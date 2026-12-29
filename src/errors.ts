import type { Context } from 'hono';

export type ErrorCode =
  | 'invalid_request'
  | 'invalid_date'
  | 'invalid_submission'
  | 'unreadable_photo'
  | 'unsupported_media_type'
  | 'payload_too_large'
  | 'submission_conflict'
  | 'ai_unavailable'
  | 'ai_invalid_response'
  | 'database_unavailable'
  | 'not_found'
  | 'server_error';

export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = {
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
} as const;

export interface ApiErrorProps {
  status: number;
  code: ErrorCode;
  message: string;
  headers?: Record<string, string>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly headers: Record<string, string>;

  constructor({ status, code, message, headers = {} }: ApiErrorProps) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function errorBody(code: ErrorCode, message: string) {
  return { error: { code, message } };
}

function safeLog(fields: Record<string, unknown>) {
  console.error(fields);
}

export function onError(err: unknown, c: Context) {
  if (err instanceof ApiError) {
    safeLog({ status: err.status, code: err.code, message: err.message });
    return c.json(
      errorBody(err.code, err.message),
      err.status as any,
      err.headers,
    );
  }
  safeLog({ status: 500, code: 'server_error' });
  return c.json(
    errorBody('server_error', 'Something went wrong. Try again in a moment.'),
    500 as any,
  );
}

export function notFound(c: Context) {
  return c.json(errorBody('not_found', 'Not found.'), 404);
}
