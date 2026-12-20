# Phase 0 Research: Photo Sales API

**Date**: 2026-12-19 | **Plan**: [plan.md](./plan.md)

All unknowns from Technical Context are resolved below. No item remains open.

---

## R1. Hono deployment on Vercel

**Decision**: One Hono app in `src/index.ts`, exported as the default export. Vercel detects Hono
from that entry file and runs it as a single Node.js Function. `vercel.json` is used only for
function settings, not rewrites.

**Rationale**: Vercel's current Hono integration is zero-configuration: it looks for
`src/index.ts` (among a fixed list of entry paths), imports the default export, and routes every
request into the Hono app. No `hono/vercel` adapter and no rewrite rules are needed. The Node.js
runtime is the default, which the Neon HTTP driver and the Gemini SDK both support.

**Alternatives considered**:
- `handle()` from `hono/vercel` with per-method exports: the older pattern, still supported, but
  it adds a file and an adapter for no benefit when the app is detected automatically.
- Edge runtime: rejected. The Neon HTTP driver works there, but Edge imposes a 4.5 MB body limit
  with no path to more, and Node gives better diagnostics.

**Verified**: <https://vercel.com/docs/frameworks/backend/hono> (last updated 2026-12-16).

---

## R2. Request body size and the photo cap

**Decision**: Cap the photo at 4 MB in `bodyLimit` middleware and validate the `File` size again
in the handler. The API rejects larger photos with 413 `payload_too_large`.

**Rationale**: Vercel Functions accept request bodies up to 4.5 MB on the free plan; larger
bodies fail before our code runs with `FUNCTION_PAYLOAD_TOO_LARGE`. A 4 MB application cap leaves
room for multipart overhead and gives the owner a clear error instead of an opaque platform
failure. The front end already compresses to roughly 1 MB.

**Alternatives considered**:
- The 20 MiB beta limit: requires Pro-tier memory and an opt-in flag, so it violates the free-tier
  constraint.
- Direct-to-blob uploads: adds a storage service, violates Principle III and Principle I.

**Verified**: <https://vercel.com/docs/functions/limitations#request-body-size>.

---

## R3. Database access: Neon HTTP driver + Drizzle

**Decision**: `@neondatabase/serverless` with `drizzle-orm/neon-http`. Every query is one HTTP
request. No connection pool is created or kept.

**Rationale**: The HTTP driver is the recommended option for serverless functions and single
queries. It has no sockets to leak between invocations and no cold connection handshake beyond
the first query. A pooled WebSocket driver would add `ws`, connection lifecycle management, and
a class of "socket closed" failures that this app does not need.

**Alternatives considered**:
- `neon-serverless` (WebSocket) for interactive transactions: not needed, see R4.
- `node-postgres` with a pool: keeps connections open in a serverless environment and hits file
  descriptor limits under concurrency.

**Verified**: <https://orm.drizzle.team/docs/connect-neon>; Drizzle documents the HTTP driver as
the fastest option for "single queries and non-interactive transactions".

---

## R4. Atomic save without an interactive transaction

**Decision**: Save a confirmation with exactly one statement:

```sql
INSERT INTO sales (submission_id, line_no, sale_date, item_name, category, quantity, unit_price)
VALUES (...), (...), ...
ON CONFLICT (submission_id, line_no) DO NOTHING
RETURNING line_no;
```

Then read the stored summary for that `submission_id` and return it. If the stored row count does
not equal the submitted count, return 409 `submission_conflict`.

**Rationale**: A single multi-row `INSERT` is one PostgreSQL statement and therefore one implicit
transaction: it either inserts every row or none. The HTTP driver cannot hold an explicit
`BEGIN`/`COMMIT` across round trips, and it does not need to. This satisfies Principle VII
("one day's upload is either fully saved or not saved at all") with less machinery than a
session-based driver.

**Idempotency**: `UNIQUE (submission_id, line_no)` gives `ON CONFLICT` a precise target. A retry
of the same payload inserts nothing, and the read-back returns the original result. A reused
`submission_id` with a different payload is detected by the count mismatch and rejected rather
than silently mixed.

**Alternatives considered**:
- `db.transaction()` with the WebSocket driver: correct but heavier; adds a socket dependency for
  a guarantee a single statement already provides.
- `db.batch()` (non-interactive transaction): also atomic, but sends an insert plus a select in
  one round trip at the cost of a less obvious query. The two-call version is easier to read and
  the second call is only a read.

---

## R5. Cold start on the free Neon tier

**Decision**: Track a module-level `firstQueryDone` flag. The first database call races against a
15 s timer; later calls race against 5 s. A timeout or connection error maps to 503
`database_unavailable` with a retryable message.

**Rationale**: Neon free-tier computes suspend when idle and resume on the next connection, so the
first query of the day can take seconds. Principle XII requires a longer first budget and a
retryable error rather than a client error. A `Promise.race` wrapper is driver-agnostic and adds
no dependency. Its one limitation is that the underlying fetch is not cancelled; for a single
user that is harmless, and the response still returns promptly.

**Alternatives considered**:
- A warm-up ping on a schedule: needs a cron job or an external pinger, which is another service
  (Principle I).
- A longer timeout on every query: makes genuine failures slow to surface for the whole day.

---

## R6. Gemini model choice

**Decision**: `GEMINI_MODEL` is required-with-default, defaulting to `gemini-3.8-flash`.

**Rationale**: Gemini 3.8 Flash is a current stable Flash model and its free tier lists input,
output, and context caching as free of charge. The model string is environment configuration, so
a deprecation is a variable change, not a code change.

**Alternatives considered**:
- `gemini-3.5-flash-lite`: cheaper and free, but a Flash-Lite model; the requirement says Flash.
- `gemini-2.5-flash`: deprecated; requests are rerouted to 3.5 Flash-Lite.
- `gemini-4-*`: no free tier for Carbon and Neon.

**Caveat to record**: on the free tier, Google states that inputs and outputs are used to improve
its products. That is the price of "free tier only". It is outside this repository's control, but
it belongs in the owner-facing notes because the photo leaves the server for Google.

**Verified**: Gemini API models and pricing pages, December 2026.

---

## R7. Structured output and validation

**Decision**: Call `generateContent` with:

- `contents`: an `inlineData` part (`image/jpeg`, base64) plus a text instruction part, in one
  request (see R13).
- `config.responseMimeType: 'application/json'`.
- `config.responseSchema`: an OpenAPI-subset schema using `Type.OBJECT`, `Type.ARRAY`,
  `Type.STRING`, `Type.INTEGER`, `Type.NUMBER`, `Type.BOOLEAN`, and a `Type.STRING` enum for the
  six categories.
- `config.temperature: 0` and a modest `maxOutputTokens`.
- `config.httpOptions.timeout`: per-attempt timeout in milliseconds.
- `config.httpOptions.retryOptions.attempts: 1` to disable SDK retries, because retries are ours.

Then `JSON.parse` the response text and validate it with a strict Zod schema. Any failure becomes
502 `ai_invalid_response`.

**Rationale**: The schema constrains decoding, so the model cannot emit an unknown category or a
missing field. Zod is still required: structured output guarantees shape, not business rules
(positive quantity, two-decimal price, non-empty trimmed name), and it protects against SDK or
API changes. `responseSchema` is used rather than `responseJsonSchema` because the schema is small
and the OpenAPI subset supports string enums directly.

**Retry policy** (our code, not the SDK):

| Attempt | Wait before | Per-attempt timeout |
|---------|-------------|---------------------|
| 1 | — | 10 s |
| 2 | 500 ms | 10 s |
| 3 | 1,500 ms | 10 s |

An overall 25 s deadline covers all attempts. Only timeouts, network errors, 429, and 5xx are
retried; a 400 or a safety block is not retried.

**Alternatives considered**:
- Letting the SDK retry: `HttpRetryOptions` exists, but it would double-retry with ours and hide
  the attempt count from tests.
- Parsing free-form text: rejected by Principle IV.

**Verified**: `GenerateContentConfig` (`responseSchema`, `responseMimeType`, `httpOptions`,
`abortSignal`, `systemInstruction`) and `HttpOptions` (`timeout`, `retryOptions`) in the
`@google/genai` v3 reference.

---

## R8. Deciding "unreadable photo"

**Decision**: Treat these as 422 `unreadable_photo`:

- a body part that is not a file, or whose declared type is not `image/jpeg`;
- a file that does not start with the JPEG magic bytes `FF D8 FF`;
- a Gemini safety block or an empty candidate;
- Gemini output that cannot be parsed.

A successful Gemini response with `items: []` is 200 with `rows: []` ("no sales found").

**Rationale**: The API cannot reliably tell "a page with nothing written on it" from "a photo of
a wall" without asking the model for a separate readability judgement, which the agreed Gemini
shape does not include. Checking the bytes catches corrupt and mislabelled files before spending
a Gemini call. Empty output is a legitimate answer the front end already handles.

**Alternatives considered**:
- Adding a `readable` boolean to the Gemini schema: more faithful, but it expands the agreed
  response shape and invites a second failure mode. Revisit if empty results prove ambiguous.

---

## R9. Money representation

**Decision**: `unit_price` is `numeric(12,2)` in PostgreSQL. Request validation allows 0 to
99,999,999.99 with at most two decimals. Line totals and the submission total are computed in
integer cents in TypeScript; daily totals are computed by PostgreSQL with `SUM(quantity *
unit_price)` and formatted to two decimals.

**Rationale**: `numeric` is exact in PostgreSQL. Computing in cents in JavaScript avoids
`0.1 + 0.2` drift when the API returns a submission total. The API exposes numbers, matching the
front end's `number` type, because values are always two-decimal.

**Alternatives considered**:
- Storing integer cents: also exact, but forces conversion at every boundary and reads worse in
  SQL for a shop owner inspecting data. `numeric(12,2)` is idiomatic PostgreSQL.
- Exposing strings for money: would break the front end contract.

---

## R10. Contract source of truth

**Decision**: `specs/001-photo-sales-api/contracts/openapi.yaml` is the published contract. Zod
schemas in `src/domain/contract.ts` are the runtime enforcement. A contract test asserts that
representative success and error bodies parse under the Zod schemas, and that the OpenAPI file
lists every path the app serves.

**Rationale**: Hand-maintaining one document and one schema set is the smallest approach that
still gives the front end a language-neutral artifact. Generating OpenAPI from Zod (or the
reverse) needs another dependency and build step, which Principle I rejects for a three-endpoint
API.

**Alternatives considered**:
- Zod-first with `zod-to-openapi`: one extra dependency plus a generation script for three paths.
- Sharing a package between repositories: two repos, one published package, and a release process
  for a single user.

---

## R11. Testing approach

**Decision**: Vitest with two seams:

1. `createApp({ extractor, repository })` — endpoint tests pass fakes and use `app.request()`.
2. `GeminiExtractor` wraps the SDK behind a one-method interface (`extract(photo)`) — unit tests
   exercise retry, timeout, and parsing with a fake `generateContent` function and fake timers.

**Rationale**: No network, no database, no module mocking of Drizzle internals. `app.request()`
exercises the real Hono routing, middleware, validation, and error handler, which is where the
risky behaviour lives. A live Gemini smoke test is gated behind `RUN_LIVE_GEMINI=1` and skipped by
default.

**Alternatives considered**:
- `vi.mock` on the SDK module: brittle, and it cannot test our timeout wrapper cleanly.
- PGlite for repository tests: a large extra dependency and slower runs; the SQL is one insert and
  one aggregate, covered by a migration review plus endpoint tests against the fake.

---

## R12. Package manager and deployment settings

**Decision**: pnpm only, with `"packageManager": "pnpm@<major>.<minor>.<patch>"` in
`package.json` and `pnpm-lock.yaml` committed. Vercel detects pnpm from the lockfile. Node 22 LTS
via `"engines": { "node": "22.x" }`. Migrations run manually with `pnpm db:migrate`, never during
the Vercel build.

**Rationale**: The constitution forbids npm and yarn. Running migrations in the build step would
apply schema changes on every preview deployment and could race; a deliberate command is safer
for one owner. `vercel.json` only raises `maxDuration` if the default proves too short (the Hobby
maximum is 300 s, far above our 25 s budget).

**Verified**: Vercel Hono guide; Vercel function limits.

---

## R13. Inline image data, never the Files API

**Decision**: Every extraction sends the photo as a base64 `inlineData` part with
`mimeType: 'image/jpeg'` inside a single `generateContent` call, next to the text prompt. The
Gemini Files API (`client.files.upload`, file URIs) MUST NOT be used anywhere in the codebase.

**Rationale**: The Files API is a storage service: uploaded files are kept for 48 hours before
automatic deletion, and the response returns a file URI. Using it would mean a copy of the
owner's notebook page exists outside this server for two days, which contradicts Principle III
("photos are never stored"). Inline data has no upload step and no handle to persist: the bytes
exist only in the request body for the duration of the call.

**Size check**: Google recommends the Files API only when the total request exceeds 100 MB. A
4 MB photo becomes roughly 5.4 MB once base64-encoded, plus a short prompt, so inline data is far
inside the supported range. The 4 MB application cap keeps it that way.

**Alternatives considered**:
- Files API upload then reference: explicitly forbidden by the requirement and by Principle III.
- Sending a signed URL or an object-store reference: needs a storage service and leaves the photo
  at rest; rejected.
- Splitting the image across multiple requests: no benefit, more failure modes, and the API reads
  the page as one image.

**Implementation note**: the base64 string is a local variable in the request handler. It is
never logged, never written to a database column, and never returned. Tests assert that the
Gemini client is called with an `inlineData` part and that no upload method exists on the
injected client interface.

**Verified**: <https://ai.google.dev/gemini-api/docs/files> — "Files are stored for 48 hours";
the Files API is recommended only when the total request size exceeds 100 MB.

---

## Open items carried into implementation

- Confirm the chosen Gemini model is enabled for the project in AI Studio before the first deploy
  (free-tier availability is per project, not guaranteed by the model list).
- After the back end is deployed, copy `contracts/openapi.yaml` into the front end repository,
  regenerate its types, and re-run its contract tests. The front end's copy is still marked
  provisional.
