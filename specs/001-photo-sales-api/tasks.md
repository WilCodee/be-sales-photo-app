---

description: "Task list for Photo Sales API implementation"
---

# Tasks: Photo Sales API

**Input**: Design documents from `/specs/001-photo-sales-api/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/openapi.yaml, contracts/README.md, quickstart.md, `.specify/memory/constitution.md`

**Tests**: REQUIRED. Constitution Principle XIII and the quickstart make tests mandatory for validation, the Gemini client, and every endpoint path. Tests are listed before implementation inside each user story and must fail first. Every automated test uses a fake Gemini client and an in-memory or fake repository: no network and no live database (R11).

**Organization**: Tasks are grouped by user story so each story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: Which user story this task belongs to (`[US1]`, `[US2]`, `[US3]`)
- Include exact file paths in descriptions

## Path Conventions

Single project at the repository root: `src/` and `drizzle/` as defined in `specs/001-photo-sales-api/plan.md` (Source Code section). Tests live next to the code they cover as `*.test.ts`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [ ] T001 Initialize the pnpm project in the repository root: create `package.json` with `"type": "module"`, `engines.node` `22.x`, a pinned `packageManager` field, and scripts `dev` (`node --watch src/dev.ts`), `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `db:generate` (`drizzle-kit generate`), and `db:migrate` (`drizzle-kit migrate`); add runtime dependencies `hono`, `@google/genai`, `drizzle-orm`, `@neondatabase/serverless`, `zod` and dev dependencies `@hono/node-server`, `drizzle-kit`, `typescript`, `vitest`, `yaml` (test-only contract check), `@types/node`; run `pnpm install` and commit `pnpm-lock.yaml`; never create `package-lock.json` or `yarn.lock` (R12, Constitution Technology and Platform Constraints).
- [ ] T002 [P] Configure strict TypeScript in `tsconfig.json`: `strict`, `target` ES2022, `module` and `moduleResolution` NodeNext, `allowImportingTsExtensions`, `noEmit`, `verbatimModuleSyntax`, `types: ["node"]`, include `src` and `drizzle.config.ts`; avoid TypeScript features that Node 22 type stripping cannot run (enums, namespaces, parameter properties) so `node --watch src/dev.ts` works directly.
- [ ] T003 [P] Create `vitest.config.ts`: Node test environment, include `src/**/*.test.ts`, and provide dummy test-only values for required env vars (`GEMINI_API_KEY`, `DATABASE_URL`, `FRONTEND_ORIGIN`) via `test.env` so importing `src/index.ts` never fails and tests never contact Gemini or Neon (R11).
- [ ] T004 [P] Create `.gitignore` (ignore `node_modules/`, `.env` and `.env.*` except `.env.example`, `.vercel/`, `coverage/`, `dist/`; keep `pnpm-lock.yaml` tracked) and `.env.example` listing only the variable names and defaults from `specs/001-photo-sales-api/quickstart.md` with empty secret values (Constitution II, R12).
- [ ] T005 [P] Create `vercel.json` with function configuration only (no rewrites; Vercel auto-detects the Hono default export in `src/index.ts`; set `maxDuration` only if needed within the Hobby limit) and no migration command in any build step (R1, R12).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Configuration, shared errors, categories, and app skeleton needed by every user story

**CRITICAL**: No user story work can begin until this phase is complete.

- [ ] T006 Implement `src/env.ts`: validate all server configuration from `process.env` with Zod per the Environment table in `specs/001-photo-sales-api/quickstart.md` (required `GEMINI_API_KEY`, `DATABASE_URL`, `FRONTEND_ORIGIN`; optional `GEMINI_MODEL` default `gemini-3.8-flash`, `GEMINI_ATTEMPT_TIMEOUT_MS` default `10000`, `GEMINI_DEADLINE_MS` default `25000`, `DB_COLD_TIMEOUT_MS` default `15000`, `DB_TIMEOUT_MS` default `5000`, `PORT` default `3000`); export a pure `parseEnv(source)` plus the validated runtime config object; fail fast on missing or invalid required variables with a message naming only the variable, never its value; never log config (FR-027, R6, Constitution II).
- [ ] T007 [P] Implement `src/errors.ts`: `ApiError` carrying HTTP status, a closed error code, safe message, and optional response headers such as `Retry-After`; the closed code union matches the `ErrorResponse.error.code` enum in `specs/001-photo-sales-api/contracts/openapi.yaml` (`invalid_request`, `invalid_date`, `invalid_submission`, `unreadable_photo`, `unsupported_media_type`, `payload_too_large`, `submission_conflict`, `ai_unavailable`, `ai_invalid_response`, `database_unavailable`, `not_found`, `server_error`); `errorBody(code, message)`; Hono `onError` mapping `ApiError` to its status, headers, and `{ error: { code, message } }`, mapping unknown errors to 500 `server_error` with a fixed message, and logging only safe structured fields (no stacks, bodies, SQL, photo data, or secrets); Hono `notFound` returning 404 `not_found` (FR-024, FR-025, Constitution X).
- [ ] T008 [P] Create `src/domain/categories.ts` as the single definition of the six categories in `specs/001-photo-sales-api/data-model.md` (Categories table; `sales.category`): const tuple, `Category` union type, `isCategory`, and `normalizeCategory` (blank or missing becomes `otros`; other invalid values are returned unchanged so validation rejects them); the Gemini schema, Zod schemas, and Drizzle check constraint must import this module (FR-004, FR-013).
- [ ] T009 Implement `src/index.ts`: export `createApp(deps)` returning a Hono app with CORS restricted to the configured `frontendOrigin` (echo `Access-Control-Allow-Origin` only when the request `Origin` matches it; never `*`, never reflect unknown origins, no credentials; handle preflight), shared `onError` and `notFound` from `src/errors.ts`, and a Vercel default export built from `src/env.ts`; keep all dependencies injectable so tests pass their own config and fakes without env or network; route mounting and real Gemini/database dependencies are added in the story phases (FR-026, Constitution XI, R1).
- [ ] T010 Create `src/dev.ts`: start the local Node server with `@hono/node-server` `serve()` using the default app from `src/index.ts` and `env.PORT`, logging only the local URL and never env values or secrets (Quickstart Setup, R12).
- [ ] T011 [P] Write `src/env.test.ts`: verifies defaults for optional variables, fail-fast behavior for missing/invalid required variables, numeric parsing, and that failure messages name variables without echoing secret values (Quickstart Environment, Constitution II).
- [ ] T012 [P] Write `src/errors.test.ts`: verifies the `{ error: { code, message } }` shape, ApiError status and headers, unknown error → 500 `server_error` with no stack/SQL/upstream/secret data, and 404 `not_found` (FR-024, FR-025, Constitution X).
- [ ] T013 [P] Write `src/domain/categories.test.ts`: verifies the six values match the contract, blank/missing normalizes to `otros`, and an unknown non-blank category is not normalized to `otros` (FR-004, FR-013).
- [ ] T014 [P] Write `src/index.test.ts`: uses `createApp` with test config to verify an allowed origin gets the matching `Access-Control-Allow-Origin`, a disallowed origin gets no allow-origin header and never `*`, no credentials header, preflight works, and unknown routes return 404 `not_found` JSON (FR-026, Constitution XI).

**Checkpoint**: Configuration, error format, categories, CORS, and app skeleton are ready for all stories.

---

## Phase 3: User Story 1 - Read a photo of a sales page (Priority: P1) MVP

**Goal**: `POST /sales/extractions` accepts one JPEG in memory, sends it to Gemini as inline base64 `inlineData` with a response schema, strictly validates the output, returns the extracted rows (possibly empty), and never stores or logs the photo or writes to the database.

**Independent Test**: Send a photo to `POST /sales/extractions` with a fake Gemini `generateContent` and check the returned `ExtractionResult`; send unreadable, oversized, invalid-AI-output, and AI-unavailable cases and check the documented errors with no rows; inspect the Gemini call for inline base64 data and no Files API usage.

### Tests for User Story 1 (write first; must fail before implementation)

- [ ] T015 [P] [US1] Write `src/gemini/schema.test.ts`: Gemini `responseSchema` requires `items` entries with `name`, `quantity`, `unitPrice`, `category` (enum from `src/domain/categories.ts`), and per-line `uncertain`; strict parsing maps valid output to `ExtractedRow[]` (`name` → `itemName`), accepts `{ items: [] }` as `[]`, and rejects malformed JSON, missing or extra fields, unknown categories, wrong types, quantity below 1, and prices violating `ExtractedRow` in `specs/001-photo-sales-api/contracts/openapi.yaml` (FR-002–FR-005, FR-009, R7).
- [ ] T016 [P] [US1] Write `src/gemini/client.test.ts` with a fake `generateContent` function and fake timers: one request carries the image as base64 `inlineData` with `mimeType: image/jpeg` next to the text prompt and sets JSON MIME type, `responseSchema`, temperature 0, per-attempt timeout, and SDK retries disabled; the injected client interface exposes no Files API or upload method; retries on timeout/network/429/5xx after 500 ms then 1500 ms, succeeds on a later attempt, never retries a 400, enforces the attempt timeout and overall deadline, maps safety block/empty candidate to 422 `unreadable_photo`, malformed or schema-invalid output to 502 `ai_invalid_response`, and exhausted or non-retryable upstream failure to 503 `ai_unavailable` with `Retry-After`; never logs photo bytes or base64 (FR-007–FR-010, R7, R8, R13).
- [ ] T017 [P] [US1] Write `src/http/photo.test.ts`: covers every row of the `POST /sales/extractions` validation table in `specs/001-photo-sales-api/data-model.md` (missing/not-a-file → 422 `unreadable_photo`, non-JPEG MIME → 415 `unsupported_media_type`, empty or over-limit file → 413 `payload_too_large`, missing JPEG magic bytes → 422 `unreadable_photo`), the oversized-request body guard → 413, and a valid JPEG returning bytes plus `image/jpeg` using only in-memory `arrayBuffer()` with no disk writes or logging of bytes (FR-001, FR-006, FR-007, FR-010).
- [ ] T018 [P] [US1] Write `src/routes/extractions.test.ts` using `app.request()` with a fake `Extractor`: 200 `ExtractionResult` with `extractionId` and rows; `items: []` → 200 with `rows: []`; 413/415/422 photo errors; extractor 422/502/503 errors returned as `ErrorResponse` with `Retry-After` where applicable; the extractor receives the photo bytes and MIME type; the response never contains the photo, base64, or file names; extraction requires no repository and persists nothing (FR-001–FR-010, FR-019, R11).

### Implementation for User Story 1

- [ ] T019 [P] [US1] Add extraction response schemas and inferred types (`ExtractedRow`, `ExtractionResult`) to `src/domain/contract.ts` matching `ExtractedRow` and `ExtractionResult` in `specs/001-photo-sales-api/contracts/openapi.yaml` and using the category enum from `src/domain/categories.ts` (FR-002, FR-004, R10).
- [ ] T020 [P] [US1] Create `src/gemini/prompt.ts`: the fixed system instruction and text prompt for a single handwritten notebook page — one item per written sales line with `name`, integer `quantity` defaulting to 1 when not written, `unitPrice` as a plain number per unit ignoring currency symbols and decimal commas, `category` from the six values with `otros` when unclear, per-line `uncertain` true when the reading is unsure, `items: []` for a page with no sales lines, never invent lines, output JSON only (FR-002–FR-005, R7).
- [ ] T021 [US1] Implement `src/gemini/schema.ts`: export the versioned Gemini `responseSchema` using the `@google/genai` `Type` OpenAPI subset (object with required `items` array; each item requires `name`, `quantity`, `unitPrice`, `category` string enum imported from `src/domain/categories.ts`, and `uncertain` boolean) and a strict Zod parser mapping the JSON text to `ExtractedRow[]`; any parse or schema failure throws `ApiError` 502 `ai_invalid_response`; valid `{ items: [] }` returns `[]` (FR-002–FR-005, FR-009, R7, Constitution IV).
- [ ] T022 [US1] Implement `src/gemini/client.ts`: export the one-method `Extractor` interface (`extract(photo)` with no Files API or upload method) and `GeminiExtractor` taking an injected `generateContent` function (default factory builds `@google/genai` `GoogleGenAI` from `src/env.ts`); build one `generateContent` request whose `contents` hold the inline base64 JPEG part (`inlineData` with `mimeType: image/jpeg`) and the prompt from `src/gemini/prompt.ts`, and whose `config` holds the system instruction, `responseMimeType: 'application/json'`, `responseSchema` from `src/gemini/schema.ts`, temperature 0, a modest `maxOutputTokens`, `httpOptions.timeout` from `GEMINI_ATTEMPT_TIMEOUT_MS`, and `httpOptions.retryOptions.attempts: 1`; keep the base64 string only in a local variable and never log, write, or return it; implement the retry policy and error mapping from R7/R8 using `GEMINI_DEADLINE_MS` as the overall budget; never reference `client.files` (FR-007–FR-010, R7, R8, R13, Constitution III–IV).
- [ ] T023 [P] [US1] Implement `src/http/photo.ts`: a Hono body-size guard returning 413 `payload_too_large` (sized with room for multipart overhead while staying under the Vercel 4.5 MB request cap) and a multipart reader that reads only the `photo` part and enforces the `POST /sales/extractions` validation table in `specs/001-photo-sales-api/data-model.md` (presence/file, declared JPEG MIME, size, JPEG magic bytes), mapping each failure to its documented `ApiError` status and code; return photo bytes in memory via `File.arrayBuffer()` only with no disk/temp files and no logging of bytes or bodies (FR-001, FR-006, FR-007, FR-010, R2, R8).
- [ ] T024 [US1] Implement `src/routes/extractions.ts`: handle `POST /sales/extractions` by applying the photo body guard, parsing the photo with `src/http/photo.ts`, calling the injected `Extractor.extract({ bytes, mimeType })`, generating `extractionId` with `crypto.randomUUID()`, and returning 200 `{ extractionId, rows }` with rows possibly empty; never import or call database/repository code, save nothing, and never echo the photo (FR-001–FR-010, FR-019, R8).
- [ ] T025 [US1] Update `src/index.ts`: add `extractor: Extractor` to `createApp` dependencies, mount the extraction route, and build the default `GeminiExtractor` from `src/env.ts` and `@google/genai`; keep the `frontendOrigin` CORS and shared error handling (R1, R6, R7).

**Checkpoint**: `POST /sales/extractions` works with a fake extractor and persists nothing; the photo never leaves memory except as the Gemini inline request.

---

## Phase 4: User Story 2 - Confirm and save a day's sales (Priority: P2)

**Goal**: `POST /sales/submissions` validates reviewed rows on the server, saves the whole confirmation atomically with one statement, handles idempotent replays and identifier conflicts, and returns the saved total and row count.

**Independent Test**: Submit confirmed rows for a date and check the 201 `SubmissionResult`; replay the same request and get 200 with no duplicate rows; reuse the identifier with changed rows and get 409; submit invalid bodies and get 422 with nothing saved; simulate database unavailable and get 503 with `Retry-After`.

### Tests for User Story 2 (write first; must fail before implementation)

- [ ] T026 [P] [US2] Write `src/domain/money.test.ts`: integer-cent conversion for two-decimal prices, exact addition without floating-point drift (for example 0.1 + 0.2), line totals (quantity × unit price), submission total formatting as a two-decimal JSON number, and handling of prices that fail the two-decimal check per R9 and `specs/001-photo-sales-api/data-model.md` (Derived Values: Line total, Submission total).
- [ ] T027 [P] [US2] Write `src/domain/submission-schema.test.ts`: validates `POST /sales/submissions` bodies against `specs/001-photo-sales-api/data-model.md` (`POST /sales/submissions` table; `sales.submission_id`, `sales.sale_date`, `sales.item_name`, `sales.category`, `sales.quantity`, `sales.unit_price`) and `Submission`/`SubmissionRow` in `specs/001-photo-sales-api/contracts/openapi.yaml`: valid body passes; blank/missing category normalizes to `otros`; non-enum category, bad UUID, impossible calendar date, empty or too-many rows, blank/over-long item name (checked after trim), non-integer or low quantity, negative, over-cap, or more-than-two-decimal price, and unknown fields are rejected; issue messages identify row number and field name (FR-012–FR-015, SC-007).
- [ ] T028 [P] [US2] Write `src/db/repository.test.ts` for the in-memory `SalesRepository`: saving stores every row with 1-based `line_no`; an identical replay of `submissionId` + rows returns the same result and adds no rows; reusing `submissionId` with different row values (including the same row count with a changed price) returns conflict; multiple submissions for one date all count; `getDailySummary` sums `quantity * unit_price` and counts rows across confirmations; an empty date returns `{ total: 0, rowCount: 0 }` (FR-011, FR-016–FR-022, R4, `contracts/openapi.yaml`).
- [ ] T029 [P] [US2] Write `src/db/client.test.ts` with an injected query function and fake timers: the first query uses the cold-start budget (`DB_COLD_TIMEOUT_MS`), later queries use `DB_TIMEOUT_MS`, a timeout or connection failure becomes 503 `database_unavailable` with `Retry-After`, and error messages never include the connection string, credentials, SQL, or parameters (FR-028, R3, R5, Constitution XII).
- [ ] T030 [P] [US2] Write `src/routes/submissions.test.ts` via `app.request()` with the in-memory repository and a failing fake: new submission → 201 `SubmissionResult`; identical replay → 200 with the same result and unchanged row count; same `submissionId` with a changed price → 409 `submission_conflict`; malformed JSON, unknown fields, and every invalid submission case → 422 `invalid_submission` naming the field/row with no repository call; empty category persisted as `otros`; duplicate item names saved as separate lines; a second submission for the same date is counted separately; database unavailable → 503 with `Retry-After`; unexpected failure → 500 `server_error`; error bodies match `ErrorResponse` (FR-011–FR-019, SC-003, SC-006, SC-007, R4).

### Implementation for User Story 2

- [ ] T031 [P] [US2] Implement `src/domain/money.ts`: integer-cent helpers for line totals and submission totals plus the two-decimal price check used by the submission schema; daily totals stay in SQL per R9; no floating-point accumulation (R9, `specs/001-photo-sales-api/data-model.md` Derived Values: Line total, Submission total).
- [ ] T032 [US2] Add submission request and response Zod schemas and types (`SubmissionRow`, `Submission`, `SubmissionResult`) to `src/domain/contract.ts` per `Submission`, `SubmissionRow`, and `SubmissionResult` in `specs/001-photo-sales-api/contracts/openapi.yaml` and per `specs/001-photo-sales-api/data-model.md` (`sales.submission_id` ← request `submissionId`; `sales.sale_date` ← request `date`; `sales.item_name` ← trimmed `itemName`; `sales.category` ← normalized through `src/domain/categories.ts`; `sales.quantity`; `sales.unit_price`; `sales.line_no` is assigned 1-based from array order and is not accepted from the client); reject unknown fields explicitly, use the money helper for price decimal checks, and format validation errors so messages name the failing row and field for 422 `invalid_submission` (FR-013–FR-015, SC-007, Constitution V).
- [ ] T033 [P] [US2] Implement `src/db/schema.ts`: Drizzle `sales` table with every column, type, default, primary key `(submission_id, line_no)`, index `sales_sale_date_idx` on `sale_date`, and check constraints from the Table `sales` section of `specs/001-photo-sales-api/data-model.md` — `sales.submission_id`, `sales.line_no`, `sales.sale_date` (calendar string, no timezone shifting), `sales.item_name`, `sales.category` (check built from `src/domain/categories.ts`), `sales.quantity`, `sales.unit_price` (`numeric(12,2)`), `sales.created_at` (`timestamptz` default now); no other tables or columns and no stored totals (FR-021, Constitution VIII, R3, R9).
- [ ] T034 [US2] Create `drizzle.config.ts` (schema `src/db/schema.ts`, output `drizzle/`, PostgreSQL dialect, `DATABASE_URL` from env, never logged) and generate the single migration with `pnpm db:generate` into `drizzle/`; review the SQL for the `sales` table, primary key, `sales_sale_date_idx` index, and all check constraints; commit `drizzle/` with its meta journal; migrations run only via `pnpm db:migrate`, never during a Vercel build (R12, `specs/001-photo-sales-api/data-model.md` Migration Plan).
- [ ] T035 [P] [US2] Implement `src/db/client.ts`: create the Neon HTTP + Drizzle client (`@neondatabase/serverless` `neon` with `drizzle-orm/neon-http`) from `DATABASE_URL`; export a query timeout wrapper with module-level first-query tracking using `DB_COLD_TIMEOUT_MS` for the first query and `DB_TIMEOUT_MS` afterwards, mapping timeouts and connection errors to `ApiError` 503 `database_unavailable` with `Retry-After` and a safe message; never log or expose the URL, credentials, SQL, or parameters (R3, R5, FR-028, Constitution II, XII).
- [ ] T036 [US2] Implement `src/db/repository.ts`: the two-method `SalesRepository` interface (`saveSubmission`, `getDailySummary`), its Drizzle implementation, and an in-memory implementation with identical semantics. `saveSubmission` assigns 1-based `line_no`, executes exactly one multi-row `INSERT ... ON CONFLICT (submission_id, line_no) DO NOTHING RETURNING line_no` (single atomic statement per R4), reads back the stored rows for that `submission_id` and compares them with the submitted normalized rows so any mismatch returns 409 `submission_conflict` (this narrows the count-only check in the `specs/001-photo-sales-api/data-model.md` Write Flow to also catch changed values with the same row count, as required by `contracts/openapi.yaml` and quickstart scenario 8), returns 201 when all rows were inserted and 200 on an identical replay, and returns `SubmissionResult` with the total computed in integer cents (R9) and `rowCount`; `getDailySummary` computes `COUNT(*)` and `COALESCE(SUM(quantity * unit_price), 0)` for `sale_date`, returning zero total and zero row count for an empty day; wrap queries with the timeout wrapper; follow the Write Flow, Read Flow, and Derived Values in `specs/001-photo-sales-api/data-model.md` (`sales.submission_id`, `sales.line_no`, `sales.sale_date`, `sales.quantity`, `sales.unit_price`, `sales.created_at` default) (FR-011, FR-016–FR-022, R4, R9).
- [ ] T037 [US2] Implement `src/routes/submissions.ts`: parse the JSON body (malformed JSON → 422 `invalid_submission`), validate and normalize with the submission schema from `src/domain/contract.ts` (failures name the row and field and write nothing), assign 1-based `line_no` (`sales.line_no` in `specs/001-photo-sales-api/data-model.md`) from array order, call `repository.saveSubmission` once with all rows for a single atomic save, return 201 when newly saved or 200 on identical replay with `SubmissionResult`, map conflict to 409 `submission_conflict`, and let 503/500 flow through the shared error handler; the route never calls Gemini or extraction code (FR-011–FR-019, `specs/001-photo-sales-api/data-model.md` Write Flow).
- [ ] T038 [US2] Update `src/index.ts`: add `repository: SalesRepository` to `createApp` dependencies, mount the submissions route, and build the default Drizzle repository from `src/db/client.ts` and `src/db/schema.ts` using `src/env.ts`; update `src/routes/extractions.test.ts` to pass a fake repository and assert extraction never calls it (FR-019, R3, R4).

**Checkpoint**: A submission is saved atomically or not at all, replay and conflict behavior matches the contract, and extraction remains read-only.

---

## Phase 5: User Story 3 - See the total sold for a date (Priority: P3)

**Goal**: `GET /sales/daily-summary?date=YYYY-MM-DD` returns the derived total and row count across all confirmations for that date, zero for an empty day, and a clear date error for missing or malformed dates.

**Independent Test**: With sales saved for a date through the in-memory repository, request that date's summary and check total and row count; request an empty date and check zeros; send invalid dates and check 400 `invalid_date`.

### Tests for User Story 3 (write first; must fail before implementation)

- [ ] T039 [P] [US3] Write `src/routes/summary.test.ts` via `app.request()` with the in-memory repository seeded through `saveSubmission` (two confirmations on one date and one on another date): 200 `{ date, total, rowCount }` where total equals the sum of `quantity * unit_price` for all lines of that date and `rowCount` counts only those lines; empty date → 200 `{ date, total: 0, rowCount: 0 }`; missing, malformed, or impossible calendar date → 400 `invalid_date` naming the date without calling the repository; repository unavailable → 503 `database_unavailable` with `Retry-After`; unexpected error → 500 `server_error`; error bodies match `ErrorResponse` (FR-020–FR-023, SC-005, R9).

### Implementation for User Story 3

- [ ] T040 [US3] Add `GET /sales/daily-summary` query and response schemas and types to `src/domain/contract.ts` per `DailySummary` and the `date` query parameter in `specs/001-photo-sales-api/contracts/openapi.yaml` and the `GET /sales/daily-summary` row in `specs/001-photo-sales-api/data-model.md`, reusing the real-calendar-date validator from the submission schemas (FR-020–FR-023).
- [ ] T041 [US3] Implement `src/routes/summary.ts`: handle `GET /sales/daily-summary`, read the `date` query parameter, validate it with the schema before any database call, return 400 `invalid_date` with a message naming the date for missing/malformed values, call `repository.getDailySummary(date)`, and return 200 `{ date, total, rowCount }` with zeros for an empty date; let 503/500 flow through the shared error handler; the total is always derived at read time from `specs/001-photo-sales-api/data-model.md` (`sales.sale_date`, `sales.quantity`, `sales.unit_price`; Derived Values: Daily total, Daily row count) (FR-020–FR-023, `specs/001-photo-sales-api/data-model.md` Read Flow).
- [ ] T042 [US3] Update `src/index.ts`: mount the summary route in `createApp` using the injected repository; extraction and submissions behavior stay unchanged (R1).

**Checkpoint**: The daily summary is computed from saved lines at request time, never stored, returns zeros for an empty day, and rejects bad dates before touching the database.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Contract drift protection, security audit, live opt-in smoke test, front-end hand-off, and full verification

- [ ] T043 [P] Write `src/domain/contract.test.ts` using the `yaml` dev dependency to load `specs/001-photo-sales-api/contracts/openapi.yaml`: assert the document lists exactly the served paths and methods (`POST /sales/extractions`, `POST /sales/submissions`, `GET /sales/daily-summary`); `ErrorResponse.error.code` enum equals the codes in `src/errors.ts`; `Category` enum equals `CATEGORIES` in `src/domain/categories.ts`; representative success examples parse with the `src/domain/contract.ts` Zod schemas; representative error examples parse as `ErrorResponse` (R10, Constitution IX).
- [ ] T044 [P] Audit `src/` and the repository root for constitution and security violations: no `client.files`, Files API upload, file URIs, `fs` writes, temp files, or persisted photo bytes; no logging of env values, secrets, request bodies, or base64 photo data; no stack traces, SQL, or upstream payloads in responses; `.gitignore` excludes `.env*` except `.env.example`; `pnpm-lock.yaml` is tracked and no `package-lock.json` or `yarn.lock` exists; fix any findings (FR-010, FR-025, FR-027, SC-004, SC-008, Constitution II, III, X, R13).
- [ ] T045 [P] Add an opt-in live Gemini smoke test in `src/gemini/client.live.test.ts`, skipped unless `RUN_LIVE_GEMINI=1` plus a sample photo path and real `GEMINI_API_KEY` are set, exercising the real extractor with `inlineData` and asserting a valid `ExtractedRow[]`; it must be skipped during normal `pnpm test` so no automated test calls Gemini or a live database (R11, Quickstart Automated Tests).
- [ ] T046 Sync the published contract to the front end: copy `specs/001-photo-sales-api/contracts/openapi.yaml` over `../fe-sales-photo-app/specs/001-photo-sales-capture/contracts/openapi.yaml`, run `pnpm generate:api` in `../fe-sales-photo-app` to regenerate `src/lib/api/openapi.d.ts`, update `../fe-sales-photo-app/src/lib/api/contract.ts` only if the contract diff requires it, and re-run the front end's `pnpm test` and `pnpm test:e2e` suites; land both repositories together (Quickstart Front End Hand-off, `contracts/README.md`, R10, Constitution IX).
- [ ] T047 Run full verification: `pnpm typecheck`, `pnpm test` (all unit and endpoint tests pass with no network or database), `pnpm db:generate` produces no schema diff, `pnpm db:migrate` applies the migration once to a Neon development database, and execute manual validation scenarios 1–17 in `specs/001-photo-sales-api/quickstart.md` against `pnpm dev` with real credentials where available, including cold start, CORS, no-secrets, and no-photo-at-rest checks (Quickstart, SC-001–SC-009, `drizzle/`).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; can start immediately.
- **Foundational (Phase 2)**: Depends on Setup completion; blocks all user stories.
- **User Story 1 (Phase 3, P1)**: Depends on Foundational only.
- **User Story 2 (Phase 4, P2)**: Depends on Foundational. Its domain, database, and route work can be prepared after Phase 2, but T038 edits the app created in T025 and `src/routes/extractions.test.ts` from US1, so complete T025 before T038.
- **User Story 3 (Phase 5, P3)**: Depends on Foundational and on the repository created in US2 (T035–T036) because its endpoint and tests read saved sales; T042 edits `src/index.ts` from T038.
- **Polish (Phase 6)**: Depends on all desired user stories being complete.

### User Story Dependencies

- **User Story 1 (P1)**: After Phase 2, no dependencies on other stories.
- **User Story 2 (P2)**: After Phase 2, independently testable with the in-memory repository; shares `src/index.ts` wiring with US1 (T025 → T038).
- **User Story 3 (P3)**: After US2's repository exists, independently testable with seeded in-memory data; shares `src/index.ts` wiring (T038 → T042).

### Within Each User Story

- Tests are written first and must fail before implementation.
- Schemas and helpers before services; services before routes; routes before app wiring.
- Core implementation before integration.
- Story complete before moving to the next priority.

### Parallel Opportunities

- Setup tasks T002–T005 can run in parallel after T001 creates `package.json`.
- Foundational tasks T007 and T008 can run in parallel; tests T011–T014 can run in parallel once their modules exist.
- US1 tests T015–T018 can run in parallel; implementation T019, T020, and T023 touch different files and can run in parallel before T021 → T022 → T024 → T025.
- US2 tests T026–T030 can run in parallel; implementation T031, T033, and T035 touch different files and can run in parallel before T032, T034, T036, T037, T038.
- Polish T043, T044, and T045 touch different files and can run in parallel after the stories.

---

## Parallel Example: User Story 1

```bash
# Write all US1 tests first and confirm they fail:
Task: "Write src/gemini/schema.test.ts"
Task: "Write src/gemini/client.test.ts"
Task: "Write src/http/photo.test.ts"
Task: "Write src/routes/extractions.test.ts"

# Then run independent US1 implementation tasks together:
Task: "Add extraction schemas in src/domain/contract.ts"
Task: "Create prompt in src/gemini/prompt.ts"
Task: "Implement photo handling in src/http/photo.ts"
```

---

## Parallel Example: User Story 2

```bash
# Write all US2 tests first and confirm they fail:
Task: "Write src/domain/money.test.ts"
Task: "Write src/domain/submission-schema.test.ts"
Task: "Write src/db/repository.test.ts"
Task: "Write src/db/client.test.ts"
Task: "Write src/routes/submissions.test.ts"

# Then run independent US2 implementation tasks together:
Task: "Implement src/domain/money.ts"
Task: "Implement src/db/schema.ts"
Task: "Implement src/db/client.ts"
```

---

## Parallel Example: User Story 3

```bash
# US3 is one schema-to-route chain; only its test is independent to start:
Task: "Write src/routes/summary.test.ts"
# Then sequentially:
# T040 contract.ts -> T041 routes/summary.ts -> T042 index.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational (blocks all stories).
3. Complete Phase 3: User Story 1.
4. **STOP and VALIDATE**: Test US1 independently with the fake extractor; the endpoint reads a photo and saves nothing.
5. Deploy or demo if ready.

### Incremental Delivery

1. Complete Setup + Foundational → foundation ready.
2. Add US1 → test independently → deploy/demo (MVP).
3. Add US2 → test independently (atomic save, replay, conflict) → deploy/demo.
4. Add US3 → test independently (derived daily total) → deploy/demo.
5. Complete Polish (contract test, audit, live opt-in, front-end sync, quickstart validation).

### Parallel Team Strategy

1. One developer completes Setup + Foundational.
2. After Foundational:
   - Developer A: US1 (`POST /sales/extractions`).
   - Developer B: US2 domain, database, and unit tests; coordinate on `src/index.ts` and complete T038 after T025.
   - Developer C: prepares US3 tests and contract schemas after US2's repository exists, then T041–T042.
3. Polish tasks T043–T045 can then run in parallel.

---

## Notes

- `[P]` tasks touch different files and have no dependency on incomplete tasks.
- `[Story]` labels map tasks to spec.md user stories; Setup, Foundational, and Polish tasks carry no story label.
- Automated tests never call Gemini or a live Neon database; the live test is opt-in only (`RUN_LIVE_GEMINI=1`).
- Any contract shape change must be applied to both repositories together (Constitution IX, `contracts/README.md`).
- Use pnpm only; commit `pnpm-lock.yaml`; never create npm or yarn lockfiles.
