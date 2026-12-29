import { z } from 'zod';
import { Type } from '@google/genai';
import { CATEGORIES } from '../domain/categories.ts';
import { ApiError } from '../errors.ts';
import type { ExtractedRow } from '../domain/contract.ts';

// Versioned Gemini responseSchema using the @google/genai Type OpenAPI subset.
// Constrains decoding so the model cannot emit an unknown category or missing field.
export const responseSchema = {
  type: Type.OBJECT,
  required: ['items'],
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['name', 'quantity', 'unitPrice', 'category', 'uncertain'],
        properties: {
          name: { type: Type.STRING },
          quantity: { type: Type.INTEGER },
          unitPrice: { type: Type.NUMBER },
          category: { type: Type.STRING, enum: CATEGORIES },
          uncertain: { type: Type.BOOLEAN },
        },
      },
    },
  },
} as const;

// Strict Zod schema mirroring the Gemini responseSchema, used to validate parsed output.
export const extractionSchema = z.object({
  items: z.array(
    z.object({
      name: z.string().min(1).max(120),
      quantity: z.number().int().min(1),
      unitPrice: z.number().min(0).multipleOf(0.01),
      category: z.enum(CATEGORIES),
      uncertain: z.boolean(),
    }),
  ),
});

// Strict Zod parser mapping the JSON text to ExtractedRow[].
// Any parse or schema failure throws ApiError 502 ai_invalid_response.
export function parseAiOutput(text: string): ExtractedRow[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError({
      status: 502,
      code: 'ai_invalid_response',
      message: 'The photo could not be read. Try a clearer photo.',
    });
  }

  let result: { items: unknown[] };
  try {
    result = extractionSchema.parse(parsed);
  } catch {
    throw new ApiError({
      status: 502,
      code: 'ai_invalid_response',
      message: 'The photo could not be read. Try a clearer photo.',
    });
  }

  return result.items.map((item) => ({
    itemName: (item as { name: string }).name,
    category: (item as { category: string }).category as ExtractedRow['category'],
    quantity: (item as { quantity: number }).quantity,
    unitPrice: (item as { unitPrice: number }).unitPrice,
    uncertain: (item as { uncertain: boolean }).uncertain,
  }));
}
