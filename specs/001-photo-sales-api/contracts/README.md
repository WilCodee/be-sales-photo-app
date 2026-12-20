# API Contract

`openapi.yaml` defines the HTTP API this back end publishes. It is the single source of truth for
request and response shapes (Constitution Principle IX).

**Status**: published, version 1.0.0. The front end repository currently carries a provisional
copy of these shapes under its own `specs/` folder; that copy must be replaced by this document.

## Endpoints

| Method | Path | Purpose | Saves data |
|--------|------|---------|------------|
| `POST` | `/sales/extractions` | Upload one JPEG; receive extracted lines (possibly none) | No |
| `POST` | `/sales/submissions` | Record confirmed lines for a date; idempotent on `submissionId` | Yes, atomically |
| `GET` | `/sales/daily-summary?date=YYYY-MM-DD` | Total and row count for a date | No |

## Cross-cutting rules

- **No authentication**: single user by design. Access is limited to `FRONTEND_ORIGIN` by CORS.
- **No photo retention**: `/sales/extractions` never writes the photo anywhere.
- **Idempotency**: repeating a submission with the same `submissionId` and rows returns 200 with
  the original result and adds no rows. Reusing an identifier with different rows returns 409.
- **Atomicity**: a submission is saved in one statement; a failure stores nothing.
- **Errors**: every failure returns `ErrorResponse` with a stable `code` and a safe `message`.
- **Dates**: `YYYY-MM-DD`, the shop's local calendar date.
- **Money**: numbers with at most two decimals. The API returns JSON numbers, not strings.
- **Category**: one of six values. A blank category on a submission is stored as `otros`.

## Error codes and status

| Status | Code | Meaning | Front end handling |
|--------|------|---------|--------------------|
| 400 | `invalid_date` | Missing or malformed date | Show date error |
| 409 | `submission_conflict` | Same `submissionId`, different rows | Treat as a failed send |
| 413 | `payload_too_large` | Photo over 4 MB | Ask for a smaller photo |
| 415 | `unsupported_media_type` | File is not JPEG | Ask for a JPEG |
| 422 | `unreadable_photo` | Photo cannot be read | "Try a clearer photo" |
| 422 | `invalid_submission` | Invalid confirmed data | Show field error |
| 502 | `ai_invalid_response` | Reading failed validation | "Try a clearer photo" |
| 503 | `ai_unavailable` | Reading service down after retries | Retry shortly |
| 503 | `database_unavailable` | Database timeout, including cold start | Retry shortly |
| 500 | `server_error` | Unexpected failure | Generic retry message |
| 404 | `not_found` | Unknown path | Programming error |

The front end already maps 422 to its unreadable-photo message and everything else to a server
message. The finer codes exist so failures are diagnosable without leaking internals.

## Syncing with the front end repository

When this document changes:

1. Copy `openapi.yaml` into the front end repository, replacing its provisional copy.
2. Regenerate the front end's types (`pnpm generate:api` there).
3. Update the front end's hand-written Zod schemas if a field was added or removed.
4. Re-run the front end's contract tests and Playwright suites with mocked responses.
5. Land both repositories together; a shape change in one alone is incomplete.

Current differences from the provisional front end copy:

- `category` is now a closed enum on extracted rows, and `CategoryOrBlank` on submitted rows.
- `rows` on a submission is capped at 20 items.
- The error code list is now closed and documented.
- 409, 413, 415, 502, and 503 responses are documented.

No field was removed or renamed, so the front end keeps working without changes.
