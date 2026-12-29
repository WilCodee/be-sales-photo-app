# Quickstart: Photo Sales API

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Contract**:
[contracts/openapi.yaml](./contracts/openapi.yaml)

A runnable validation guide. It proves the feature works end to end; it does not contain
implementation code.

## Prerequisites

- Node.js 22 LTS
- pnpm (the only supported package manager)
- A Neon PostgreSQL database (free tier) and its connection string
- A Google AI Studio API key with the chosen Gemini model enabled
- The front end running locally at `http://localhost:3000`

## Environment

Create `.env.local` (never committed). The `pnpm dev` script loads this file automatically.
All values are server-side only.

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `GEMINI_API_KEY` | Yes | — | Google AI Studio key. Secret. |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Flash model name. Change here if the model is deprecated. |
| `DATABASE_URL` | Yes | — | Neon connection string. Secret. |
| `FRONTEND_ORIGIN` | Yes | — | The only allowed CORS origin, e.g. `http://localhost:3000` |
| `GEMINI_ATTEMPT_TIMEOUT_MS` | No | `10000` | Timeout per Gemini attempt |
| `GEMINI_DEADLINE_MS` | No | `25000` | Overall budget across attempts |
| `DB_COLD_TIMEOUT_MS` | No | `15000` | First query after idle |
| `DB_TIMEOUT_MS` | No | `5000` | Later queries |
| `PORT` | No | `3000` | Local server only |

The server must refuse to start when a required variable is missing, and must never print a
variable's value.

## Setup

```bash
pnpm install
pnpm db:migrate      # applies drizzle/ migrations to Neon
pnpm dev             # local Node server on PORT
```

Other commands:

```bash
pnpm test            # Vitest: unit + endpoint, no network, no database
pnpm typecheck       # tsc --noEmit
pnpm db:generate     # generate a migration after a schema change
```

## Manual Validation Scenarios

Each scenario maps to a success criterion in the spec.

### 1. Read a sales page (SC-001, SC-002)

```bash
curl -i -X POST http://localhost:3000/sales/extractions \
  -F "photo=@samples/page-01.jpg;type=image/jpeg"
```

Expect `200` and a body shaped like `ExtractionResult`: one row per written line, quantities
present (1 when not written), every category one of the six values, and `uncertain` set on lines
the reading was unsure about. The photo must not appear in the response.

### 2. Empty page (SC-002)

Send a photo of a blank page. Expect `200` with `rows: []`, not an error.

### 3. Unreadable photo (FR-007)

Send a text file renamed to `.jpg`. Expect `422` with `code: unreadable_photo` and no rows.

### 4. Oversized photo (FR-006)

Send a 6 MB JPEG. Expect `413` with `code: payload_too_large`.

### 5. Reading service unavailable (FR-008)

Point `GEMINI_API_KEY` at an invalid key (or block the network) and restart. Expect the server to
retry briefly, then return `503` with `code: ai_unavailable` and a `Retry-After` header. The
request must not return partial rows.

### 6. Save confirmed lines (SC-003, SC-005)

```bash
curl -i -X POST http://localhost:3000/sales/submissions \
  -H "Content-Type: application/json" \
  -d '{
    "submissionId": "3d9f8a2c-1b4e-4c7d-9e0f-2a6b8c0d1e3f",
    "date": "2026-12-19",
    "rows": [
      {"itemName":"Chocolate","category":"golocinas","quantity":2,"unitPrice":1.5},
      {"itemName":"Cuaderno","category":"libros/papelería","quantity":1,"unitPrice":3}
    ]
  }'
```

Expect `201` with `rowCount: 2` and `total: 6`.

### 7. Replay is safe (SC-006)

Send the same request again. Expect `200`, the same `total` and `rowCount`, and no new rows in the
database (`SELECT count(*) FROM sales WHERE submission_id = '...'` is still 2).

### 8. Reused identifier with different rows

Send the same `submissionId` with a changed price. Expect `409` with `code: submission_conflict`.

### 9. Invalid submission (SC-007)

Send `quantity: 0`, a blank `itemName`, or `unitPrice: 1.999`. Expect `422` with
`code: invalid_submission`, a message naming the field, and no rows saved for that identifier.

### 10. Several confirmations on one date (FR-017)

Send a second, different submission for the same date. Then call the summary and confirm both
submissions are included.

### 11. Daily summary (SC-005)

```bash
curl -i "http://localhost:3000/sales/daily-summary?date=2026-12-19"
```

Expect `200` with `total` equal to the sum of every saved line's `quantity * unitPrice` and
`rowCount` equal to the number of saved lines.

### 12. Empty day (FR-022)

Request a date with no sales. Expect `200` with `total: 0, rowCount: 0`.

### 13. Malformed date (FR-023)

Request `?date=19-12-2026` or omit the parameter. Expect `400` with `code: invalid_date`.

### 14. Cold start (SC-003, FR-028)

Wait for the Neon free-tier database to suspend (about five minutes idle), then request the
summary. Expect either a normal `200` after a slower response or `503` with
`code: database_unavailable`; never a 4xx. Retrying immediately must succeed.

### 15. CORS

Send a request with `Origin: https://evil.example`. Expect no `Access-Control-Allow-Origin` for
that origin. With `Origin: http://localhost:3000`, expect the matching header.

### 16. No secrets in responses (SC-008)

Trigger each error path and inspect the bodies and logs. No API key, database URL, stack trace, or
SQL text may appear.

### 17. No photo at rest at the provider (FR-010, SC-004)

Watch the network calls made during a reading (SDK debug logging or a proxy) and inspect the
codebase. The request to Gemini carries the image as `inlineData` with `mimeType: image/jpeg`;
no call is made to a Files upload endpoint, and no file URI is created. After the response,
nothing on the server holds the photo bytes.

## Automated Tests

```bash
pnpm test
```

Expected coverage:

- Validation: submission, date, category, decimals, quantity, row cap.
- Gemini client: valid output, malformed JSON, schema violation, timeout, retry then success,
  retries exhausted, no retry on 400, and the image sent as inline base64 data with no Files API
  method on the client interface.
- Endpoints: every success and error path above, with Gemini and the repository faked.
- Money: cent arithmetic for submission totals and two-decimal formatting.

No test may call Gemini or a live database. A live smoke test is opt-in with
`RUN_LIVE_GEMINI=1 pnpm test` and skipped by default.

## Deploy

1. Push the repository to Git and import it in Vercel. Vercel detects pnpm from
   `pnpm-lock.yaml` and Hono from `src/index.ts`.
2. Set `GEMINI_API_KEY`, `DATABASE_URL`, `FRONTEND_ORIGIN`, and optionally `GEMINI_MODEL` in the
   Vercel project's environment variables for Production and Preview.
3. Run `pnpm db:migrate` against the production database once, from a local machine.
4. Deploy, then re-run scenarios 1, 6, 7, and 11 against the deployment URL with the real front
   end origin.

## Front End Hand-off

After the back end is live:

1. Replace the front end's provisional `specs/001-photo-sales-capture/contracts/openapi.yaml` with
   this feature's `contracts/openapi.yaml`.
2. Run `pnpm generate:api` in the front end repository.
3. Re-run the front end's contract tests and Playwright suites.
4. Confirm the front end's API base URL points at the deployed back end.

## Known Limits

- Photos are capped at 4 MB because Vercel Functions accept 4.5 MB per request on the free plan.
- The photo travels inline as base64, roughly a third larger than the JPEG. At the 4 MB cap that
  is about 5.4 MB, far below Gemini's inline request limit, so the Files API is never needed.
- Gemini free-tier usage is used by Google to improve its products. The photo leaves the server
  for that call; it is not retained by this API.
- Free-tier rate limits are per project and visible in AI Studio, not fixed in the docs.
