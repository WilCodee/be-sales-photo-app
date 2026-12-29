import { GoogleGenAI, type GenerateContentParameters } from '@google/genai'
import { env } from '../env.ts'
import { ApiError, ERROR_STATUS } from '../errors.ts'
import { parseAiOutput, responseSchema } from './schema.ts'
import { SYSTEM_INSTRUCTION, extractionPrompt } from './prompt.ts'
import type { ExtractedRow } from '../domain/contract.ts'
import type { Photo } from '../http/photo.ts'

export type { Photo }

const MAX_ATTEMPTS = 3
const RETRY_DELAYS_MS = [0, 500, 1500]

export interface ExtractionResultOut {
  rows: ExtractedRow[]
}

export interface Extractor {
  extract(photo: Photo): Promise<ExtractionResultOut>
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (err.status >= 500) return true
    if (err.code === 'ai_unavailable') return true
    return false
  }
  const message = err instanceof Error ? err.message : String(err)
  return /timeout|network|fetch|429|5\d\d/.test(message)
}

function mapError(err: unknown): ApiError {
  if (err instanceof ApiError) return err
  const message = err instanceof Error ? err.message : String(err)
  if (/400|invalid argument|safety/.test(message)) {
    return new ApiError({
      status: ERROR_STATUS.unreadable_photo,
      code: 'unreadable_photo',
      message: 'The photo could not be read as a sales page.',
    })
  }
  return new ApiError({
    status: ERROR_STATUS.ai_unavailable,
    code: 'ai_unavailable',
    message: 'The reading service is unavailable. Try again in a moment.',
    headers: { 'Retry-After': '5' },
  })
}

function extractText(response: unknown): string {
  const candidates = (response as { candidates?: unknown[] })?.candidates
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new ApiError({
      status: ERROR_STATUS.unreadable_photo,
      code: 'unreadable_photo',
      message: 'The photo could not be read as a sales page.',
    })
  }
  const first = candidates[0] as { content?: { parts?: unknown[] } }
  const parts = first?.content?.parts
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new ApiError({
      status: ERROR_STATUS.unreadable_photo,
      code: 'unreadable_photo',
      message: 'The photo could not be read as a sales page.',
    })
  }
  const text = (parts[0] as { text?: string })?.text
  if (typeof text !== 'string') {
    throw new ApiError({
      status: ERROR_STATUS.unreadable_photo,
      code: 'unreadable_photo',
      message: 'The photo could not be read as a sales page.',
    })
  }
  return text
}

export class GeminiExtractor implements Extractor {
  private generateContent: (
    request: GenerateContentParameters,
  ) => Promise<unknown>

  constructor(
    generateContent: (request: GenerateContentParameters) => Promise<unknown>,
  ) {
    this.generateContent = generateContent
  }

  static fromEnv(): GeminiExtractor {
    const genAI = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
    return new GeminiExtractor((request) =>
      genAI.models.generateContent(request),
    )
  }

  async extract(photo: Photo): Promise<ExtractionResultOut> {
    const request = this.buildRequest(photo)
    const deadline = Date.now() + env.GEMINI_DEADLINE_MS
    let lastError: unknown

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        const response = await this.generateContent(request)
        const text = extractText(response)
        const rows = parseAiOutput(text)
        return { rows }
      } catch (err) {
        lastError = err
        if (!isRetryableError(err)) throw mapError(err)
        if (attempt === MAX_ATTEMPTS - 1) throw mapError(err)
        if (Date.now() >= deadline) throw mapError(lastError)
        await sleep(RETRY_DELAYS_MS[attempt])
      }
    }
    throw mapError(lastError)
  }

  private buildRequest(photo: Photo): GenerateContentParameters {
    const base64 = Buffer.from(photo.bytes).toString('base64')
    return {
      model: env.GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: photo.mimeType, data: base64 } },
            { text: extractionPrompt() },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema,
        temperature: 0,
        maxOutputTokens: 2048,
        httpOptions: {
          timeout: env.GEMINI_ATTEMPT_TIMEOUT_MS,
          retryOptions: { attempts: 1 },
        },
      },
    } as GenerateContentParameters
  }
}
