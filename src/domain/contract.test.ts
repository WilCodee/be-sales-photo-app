import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { parse } from 'yaml';
import type { ErrorCode } from '../errors.ts';
import { CATEGORIES } from '../domain/categories.ts';
import {
  extractedRowSchema,
  extractionResultSchema,
  submissionSchema,
  dailySummarySchema,
} from '../domain/contract.ts';

const contractPath = 'specs/001-photo-sales-api/contracts/openapi.yaml';
const contract = parse(readFileSync(contractPath, 'utf8')) as any;

describe('contract drift', () => {
  it('lists exactly the served paths and methods', () => {
    const paths = contract.paths;
    expect(Object.keys(paths)).toEqual([
      '/sales/extractions',
      '/sales/submissions',
      '/sales/daily-summary',
    ]);
    expect(Object.keys(paths['/sales/extractions'])).toEqual(['post']);
    expect(Object.keys(paths['/sales/submissions'])).toEqual(['post']);
    expect(Object.keys(paths['/sales/daily-summary'])).toEqual(['get']);
  });

  it('ErrorResponse.error.code enum equals the codes in src/errors.ts', () => {
    const codes: string[] = contract.components.schemas.ErrorResponse.properties.error.properties.code.enum;
    const expected: ErrorCode[] = [
      'invalid_request',
      'invalid_date',
      'invalid_submission',
      'unreadable_photo',
      'unsupported_media_type',
      'payload_too_large',
      'submission_conflict',
      'ai_unavailable',
      'ai_invalid_response',
      'database_unavailable',
      'not_found',
      'server_error',
    ];
    expect(codes).toEqual(expected);
  });

  it('Category enum equals CATEGORIES in src/domain/categories.ts', () => {
    const categoryEnum: string[] = contract.components.schemas.Category.enum;
    expect(categoryEnum).toEqual(CATEGORIES);
  });

  it('representative success examples parse with the Zod schemas', () => {
    const extractionExample = contract.paths['/sales/extractions'].post.responses['200'].content['application/json'].examples.lines.value;
    expect(extractionResultSchema.parse(extractionExample)).toBeDefined();

    const submissionExample = contract.paths['/sales/submissions'].post.requestBody.content['application/json'].examples.confirmed.value;
    expect(submissionSchema.parse(submissionExample)).toBeDefined();

    const summaryExample = contract.paths['/sales/daily-summary'].get.responses['200'].content['application/json'].examples['with-sales'].value;
    expect(dailySummarySchema.parse(summaryExample)).toBeDefined();
  });

  it('representative error examples match the { error: { code, message } } shape', () => {
    const unreadable = contract.components.responses.UnreadablePhoto.content['application/json'].example;
    expect(unreadable).toMatchObject({
      error: { code: 'unreadable_photo', message: expect.any(String) },
    });
  });
});
