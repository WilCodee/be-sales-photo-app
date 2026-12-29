import { z } from 'zod';

type EnvSource = Record<string, string | undefined>;

const required = (key: string) =>
  z
    .string({
      required_error: `Missing required environment variable: ${key}`,
      invalid_type_error: `Missing required environment variable: ${key}`,
    })
    .min(1, `Missing required environment variable: ${key}`);

const EnvSchema = z.object({
  GEMINI_API_KEY: required('GEMINI_API_KEY'),
  DATABASE_URL: required('DATABASE_URL'),
  FRONTEND_ORIGIN: required('FRONTEND_ORIGIN'),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.8-flash'),
  GEMINI_ATTEMPT_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  GEMINI_DEADLINE_MS: z.coerce.number().int().positive().default(25000),
  DB_COLD_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  DB_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  PORT: z.coerce.number().int().positive().default(3000),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(source: EnvSource): Env {
  try {
    return EnvSchema.parse(source);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const messages = error.issues.map((issue) => {
        const field = issue.path.length ? String(issue.path[0]) : 'unknown';
        return `Invalid environment variable: ${field}`;
      });
      throw new Error(messages.join('; '));
    }
    throw error;
  }
}

export const env = parseEnv(process.env as EnvSource);
