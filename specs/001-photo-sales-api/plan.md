# Implementation Plan: Photo Sales API

**Branch**: `001-photo-sales-api` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-photo-sales-api/spec.md`

## Summary

A single-user HTTP API that turns a photo of a handwritten sales page into structured sales
lines, saves owner-confirmed lines for a date, and reports the total sold for a date. It is built
with TypeScript and Hono on Node.js, deployed as one Vercel Function on the free plan, stores
data in one PostgreSQL table on Neon, and reads photos with Gemini through the official
`@google/genai` SDK using structured JSON output.

Three endpoints, matching the existing front end contract:

- `POST /sales/extractions` — multipart photo in, validated lines out. Nothing is saved.
- `POST /sales/submissions` — confirmed lines plus date, saved atomically and idempotently.
- `GET /sales/daily-summary?date=YYYY-MM-DD` — derived total and row count.

The photo is held in a request-scoped buffer and never written anywhere. It is sent to Gemini as
inline base64 data (`inlineData` with the MIME type) in the same single request as the text
prompt; the Gemini Files API is never called, so the photo is not uploaded to or retained in any
provider file store. Gemini output is constrained by a response schema and then
re-validated with Zod; malformed output fails the request. The single multi-row insert is atomic
in PostgreSQL, which satisfies the all-or-nothing rule without holding a transaction across
serverless round trips.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), Node.js 22 LTS (Vercel default Node runtime)

**Primary Dependencies**: Hono 4, `@hono/node-server` (local dev only), `@google/genai`,
`drizzle-orm` + `drizzle-kit`, `@neondatabase/serverless`, Zod, Vitest

**Storage**: PostgreSQL on Neon free tier, one `sales` table, accessed with Drizzle ORM over the
Neon HTTP driver (`drizzle-orm/neon-http`). No files, blobs, or caches.

**Testing**: Vitest. Endpoint tests call the Hono app in-process via `app.request()` with a fake
Gemini client and a fake repository; no network and no live database.

**Target Platform**: Vercel Functions, Node.js runtime, Hobby (free) plan. Local development
through a Node server; `vercel dev` also works.

**Project Type**: Web service — one back end repository serving a separate front end.

**Performance Goals**: Extracted lines returned within 15 s for a typical page (p95); warm daily
summary under 1 s; extraction memory under 100 MB per request.

**Constraints**: Photo cap 4 MB (Vercel's function request-body limit is 4.5 MB); Gemini called
with inline base64 image data only, never the Files API; total Gemini work bounded by a 25 s
deadline; pnpm only with `pnpm-lock.yaml` committed; no paid service; no photo persistence; single
CORS origin.

**Scale/Scope**: One owner, 1–3 photos per day, up to 20 lines per photo, roughly 2,000 saved
rows per year.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Status |
|-----------|------|--------|
| I. Simplicity First | No queues, caches, workers, or extra services; one deployable function | PASS — one Hono app, one table, no background work. The only abstraction is a two-method repository seam required by Principle XIII |
| II. Secrets Stay on the Server | Key and database URL only in env; never logged or returned | PASS — `src/env.ts` parses and validates once, fails fast, and is never serialized. Error handler returns fixed messages only |
| III. Photos Are Never Stored | In-memory only, discarded at request end; no Files API | PASS — `File.arrayBuffer()` to base64 in a local variable, sent as `inlineData` in the same request; no `fs`, no blob store, no Files API, no body logging |
| IV. Validated AI Output Only | Fixed schema, timeout, backoff retries, validate before use | PASS — Gemini `responseSchema` plus a strict Zod parse; 10 s per attempt, 3 attempts, 500/1500 ms backoff, 25 s overall deadline; invalid output becomes 502 |
| V. Never Trust Client Data | Validate every body, query, and file | PASS — Zod schemas for the submission and date; MIME, magic-byte, and size checks for the photo; unknown fields stripped and enums enforced |
| VI. Extraction and Persistence Are Separate | Distinct endpoints; extraction side-effect free | PASS — `/sales/extractions` performs no writes; only `/sales/submissions` writes |
| VII. Atomic Saves | One day's submission fully saved or not at all | PASS — one multi-row `INSERT ... ON CONFLICT DO NOTHING` is a single atomic statement. See research for why an interactive transaction is unnecessary and unavailable on the HTTP driver |
| VIII. Minimal Data Model, Derived Totals | One table, one row per line, totals calculated | PASS — one `sales` table; totals come from `SUM(quantity * unit_price)` at read time |
| IX. One API Contract | One place defines shapes, synced with the front end | PASS — `contracts/openapi.yaml` is the published contract and mirrors the front end's paths and fields; Zod schemas enforce it and a contract test guards drift |
| X. Consistent, Safe Errors | One JSON error shape, correct status, no internals | PASS — `ApiError` + `app.onError` emit `{ error: { code, message } }`; unknown errors become a fixed 500 message |
| XI. Restricted CORS | Only the front end origin | PASS — `cors({ origin: env.FRONTEND_ORIGIN })`, no wildcard, no credentials |
| XII. Tolerate the Free-Tier Cold Start | Longer timeout on the first query, retryable failure | PASS — first database call gets a 15 s budget, later calls 5 s; exhaustion returns 503 `database_unavailable`, never 4xx |
| XIII. Tests for the Risky Parts | Validation, mocked Gemini, endpoints | PASS — unit tests for schemas, money, and the Gemini client; endpoint tests with fakes for all success and error paths |

**Result**: All gates pass. No principle exceptions.

**Post-design re-check (after Phase 1)**: Still passing. The design adds no service, keeps photos
in memory, keeps extraction and saving separate, derives totals, and routes every AI response
through Zod. The two columns beyond the owner's list (`submission_id`, `line_no`) exist to make
the atomic, idempotent save possible and are recorded in Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-photo-sales-api/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── openapi.yaml     # Published API contract
│   └── README.md        # Contract sync notes for the front end
└── tasks.md             # Phase 2 output (/speckit.tasks — not created here)
```

### Source Code (repository root)

```text
src/
├── index.ts                 # createApp() wiring; default export for Vercel
├── dev.ts                   # Local server via @hono/node-server
├── env.ts                   # Env parsing with Zod; fails fast, never logged
├── errors.ts                # ApiError, error codes, onError, notFound
├── routes/
│   ├── extractions.ts       # POST /sales/extractions
│   ├── submissions.ts       # POST /sales/submissions
│   └── summary.ts           # GET /sales/daily-summary
├── gemini/
│   ├── client.ts            # GeminiExtractor: timeout, retries, inline image, JSON parse
│   ├── schema.ts            # responseSchema + Zod validation of AI output
│   └── prompt.ts            # System instruction and category rules
├── db/
│   ├── schema.ts            # Drizzle `sales` table
│   ├── client.ts            # Neon HTTP + Drizzle; first-query timeout
│   └── repository.ts        # SalesRepository interface, Drizzle impl, in-memory impl
├── domain/
│   ├── contract.ts          # Zod request/response schemas (runtime source)
│   ├── categories.ts        # The six categories and the fallback
│   └── money.ts             # Integer-cent math for line totals
└── http/
    └── photo.ts             # Multipart parsing, size, MIME and JPEG magic checks

drizzle/                     # Generated SQL migrations (committed)
drizzle.config.ts
vercel.json                  # Function config only; Hono needs no rewrites
tsconfig.json
vitest.config.ts
package.json
pnpm-lock.yaml
```

Tests sit next to the code they cover as `*.test.ts`, matching the front end's convention.

**Structure Decision**: One project, one deployable. Route handlers are thin: they validate,
delegate to the Gemini client or repository, and format the response. `createApp(deps)` takes its
Gemini client and repository as arguments so tests inject fakes without module mocking. The
repository interface is deliberately two methods (`saveSubmission`, `getDailySummary`); it exists
to satisfy the testability principle, not to anticipate a second database.

## Complexity Tracking

| Addition | Why Needed | Simpler Alternative Rejected Because |
|----------|------------|-------------------------------------|
| `submission_id` + `line_no` columns on `sales` | Idempotent retries (FR-018) and a stable conflict target for `ON CONFLICT`; `line_no` is what lets several rows share one submission | A unique constraint on `submission_id` alone would allow only one line per confirmation. A second `submissions` table would break the one-table principle |
| `SalesRepository` interface | Endpoint tests must run with no Neon connection (Principle XIII) | Mocking Drizzle internals with `vi.mock` couples tests to query builder internals and breaks on upgrade |

## Endpoint Behaviour Summary

| Endpoint | Success | Key failures |
|----------|---------|--------------|
| `POST /sales/extractions` | 200 `ExtractionResult` (rows may be empty) | 413 photo too large, 415 not a JPEG, 422 unreadable, 502 AI output invalid, 503 AI unavailable |
| `POST /sales/submissions` | 201 new, 200 replay | 422 invalid body, 409 same id with different rows, 503 database unavailable |
| `GET /sales/daily-summary` | 200 `DailySummary` | 400 missing/malformed date, 503 database unavailable |

Full shapes, status codes, and error codes are in [contracts/openapi.yaml](./contracts/openapi.yaml).
