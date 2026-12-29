import { describe, expect, it } from 'vitest';
import { parseEnv, type Env } from './env.ts';

function baseEnv(): Record<string, string | undefined> {
  return {
    GEMINI_API_KEY: 'test-key',
    DATABASE_URL: 'postgres://user:pass@localhost/db',
    FRONTEND_ORIGIN: 'http://localhost:3000',
  };
}

describe('parseEnv', () => {
  it('uses defaults for optional variables', () => {
    const env = parseEnv(baseEnv());
    expect(env.GEMINI_MODEL).toBe('gemini-3.8-flash');
    expect(env.GEMINI_ATTEMPT_TIMEOUT_MS).toBe(10000);
    expect(env.GEMINI_DEADLINE_MS).toBe(25000);
    expect(env.DB_COLD_TIMEOUT_MS).toBe(15000);
    expect(env.DB_TIMEOUT_MS).toBe(5000);
    expect(env.PORT).toBe(3000);
  });

  it('parses numeric values', () => {
    const env = parseEnv({
      ...baseEnv(),
      GEMINI_MODEL: 'gemini-3.8-flash',
      GEMINI_ATTEMPT_TIMEOUT_MS: '5000',
      GEMINI_DEADLINE_MS: '20000',
      DB_COLD_TIMEOUT_MS: '10000',
      DB_TIMEOUT_MS: '3000',
      PORT: '8080',
    });
    expect(env.GEMINI_ATTEMPT_TIMEOUT_MS).toBe(5000);
    expect(env.GEMINI_DEADLINE_MS).toBe(20000);
    expect(env.DB_COLD_TIMEOUT_MS).toBe(10000);
    expect(env.DB_TIMEOUT_MS).toBe(3000);
    expect(env.PORT).toBe(8080);
  });

  it.each(['GEMINI_API_KEY', 'DATABASE_URL', 'FRONTEND_ORIGIN'])(
    'fails fast when %s is missing and names only the variable',
    (key) => {
      const source = baseEnv();
      delete source[key];
      try {
        parseEnv(source);
        throw new Error('should have thrown');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        expect(message).toContain(key);
        expect(message).not.toContain('secret');
        expect(message).not.toContain('key');
        expect(message).not.toContain(source[key as keyof typeof source]);
      }
    },
  );

  it('fails fast when a required variable is empty', () => {
    try {
      parseEnv({ ...baseEnv(), GEMINI_API_KEY: '' });
      throw new Error('should have thrown');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).toContain('GEMINI_API_KEY');
    }
  });

  it('never echoes secret values in failure messages', () => {
    try {
      parseEnv({ ...baseEnv(), DATABASE_URL: undefined });
      throw new Error('should have thrown');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain('postgres://');
      expect(message).not.toContain('user:pass');
    }
  });

  it('keeps provided optional values when set', () => {
    const env = parseEnv({
      ...baseEnv(),
      GEMINI_MODEL: 'gemini-4-flash',
      PORT: '9000',
    });
    expect(env.GEMINI_MODEL).toBe('gemini-4-flash');
    expect(env.PORT).toBe(9000);
  });
});

describe('env export', () => {
  it('is a valid Env shape', () => {
    const env: Env = {
      GEMINI_API_KEY: 'x',
      DATABASE_URL: 'y',
      FRONTEND_ORIGIN: 'z',
      GEMINI_MODEL: 'm',
      GEMINI_ATTEMPT_TIMEOUT_MS: 1,
      GEMINI_DEADLINE_MS: 1,
      DB_COLD_TIMEOUT_MS: 1,
      DB_TIMEOUT_MS: 1,
      PORT: 1,
    };
    expect(env.GEMINI_API_KEY).toBe('x');
  });
});
