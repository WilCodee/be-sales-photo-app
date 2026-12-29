import { z } from 'zod';
import { CATEGORIES, type Category } from './categories.ts';
import { isValidTwoDecimals } from './money.ts';

export interface ExtractedRow {
  itemName: string;
  category: Category;
  quantity: number;
  unitPrice: number;
  uncertain: boolean;
}

export interface ExtractionResult {
  extractionId: string;
  rows: ExtractedRow[];
}

export interface SubmissionRow {
  itemName: string;
  category: Category;
  quantity: number;
  unitPrice: number;
}

export interface Submission {
  submissionId: string;
  date: string;
  rows: SubmissionRow[];
}

export interface SubmissionResult {
  submissionId: string;
  date: string;
  total: number;
  rowCount: number;
}

export interface DailySummary {
  date: string;
  total: number;
  rowCount: number;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isRealCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day
  );
}

export const dateSchema = z.string().refine(isRealCalendarDate, {
  message: 'Use a real calendar date in YYYY-MM-DD format.',
});

export const extractedRowSchema = z.object({
  itemName: z.string().min(1).max(120),
  category: z.enum(CATEGORIES),
  quantity: z.number().int().min(1),
  unitPrice: z.number().min(0).multipleOf(0.01).refine(isValidTwoDecimals),
  uncertain: z.boolean(),
});

export const extractionResultSchema = z.object({
  extractionId: z.string().min(1),
  rows: z.array(extractedRowSchema),
});

const submissionRowSchema = z
  .object({
    itemName: z
      .string()
      .min(1, { message: 'item name must not be blank' })
      .max(120, { message: 'item name must not exceed 120 characters' }),
    category: z
      .preprocess(
        (val) => (val === '' || val == null ? 'otros' : val),
        z.enum(CATEGORIES),
      )
      .default('otros'),
    quantity: z
      .number()
      .int({ message: 'quantity must be a whole number' })
      .min(1, { message: 'quantity must be a whole number of 1 or more' }),
    unitPrice: z
      .number()
      .min(0, { message: 'price must be zero or more' })
      .max(99_999_999.99, { message: 'price exceeds the allowed maximum' })
      .refine(isValidTwoDecimals, {
        message: 'price must have at most two decimals',
      }),
  })
  .strict();

export const submissionSchema = z
  .object({
    submissionId: z.string().uuid(),
    date: dateSchema,
    rows: z.array(submissionRowSchema).min(1).max(20),
  })
  .strict();

export const submissionResultSchema = z.object({
  submissionId: z.string().uuid(),
  date: z.string(),
  total: z.number().min(0),
  rowCount: z.number().int().min(1),
});

export const dailySummarySchema = z.object({
  date: z.string(),
  total: z.number().min(0),
  rowCount: z.number().int().min(0),
});

export const dailySummaryQuerySchema = z.object({
  date: dateSchema,
});

export type { Category };

