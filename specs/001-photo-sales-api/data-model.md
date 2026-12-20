# Phase 1 Data Model: Photo Sales API

**Date**: 2026-12-19 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

## Storage Model

One PostgreSQL table. Nothing else is persisted: no photos, no extraction records, no stored
totals, no submission metadata table. Photos are not uploaded to any file store either: the
image is sent to Gemini as inline base64 data inside the reading request, never through the
Gemini Files API, so no uploaded copy exists at rest in any provider file store.

### Table `sales`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `submission_id` | `uuid` | NOT NULL, part of primary key | The idempotency key supplied by the front end |
| `line_no` | `integer` | NOT NULL, part of primary key, `>= 1` | Position of the line within its submission (1-based) |
| `sale_date` | `date` | NOT NULL | Calendar date chosen by the owner |
| `item_name` | `text` | NOT NULL, length 1–120 after trim | As written on the page, after owner review |
| `category` | `text` | NOT NULL, one of the six values | `otros` when blank or uncertain |
| `quantity` | `integer` | NOT NULL, `>= 1` | Defaults to 1 at extraction time, never null |
| `unit_price` | `numeric(12,2)` | NOT NULL, `>= 0` | Price per unit; at most two decimals |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | When the row was written |

**Primary key**: `(submission_id, line_no)`.

**Indexes**:
- `sales_sale_date_idx` on `(sale_date)` — supports the daily summary.
- The primary key doubles as the idempotency guard and as the lookup for replay results.

**Check constraints**:
- `quantity >= 1`
- `unit_price >= 0`
- `category IN ('golocinas', 'ropa', 'libros/papelería', 'belleza', 'regalos', 'otros')`

**Why `submission_id` and `line_no` exist**: the owner's columns describe a line, but a line
alone cannot answer "has this confirmation already been saved?". `submission_id` identifies the
confirmation and `line_no` lets several lines share it. Together they give `ON CONFLICT` an exact
target, which is what makes a retried send safe. They are not exposed as user-facing data.

### Relationships

None. There is exactly one table, and every line is independent apart from sharing a
`submission_id` and a `sale_date`.

## Derived Values (never stored)

| Value | Definition | Where computed |
|-------|------------|----------------|
| Line total | `quantity * unit_price` | Not stored; only used to compute a submission total |
| Submission total | Sum of line totals for one `submission_id` | TypeScript, in integer cents |
| Submission row count | Count of rows for one `submission_id` | `COUNT(*)` |
| Daily total | Sum of `quantity * unit_price` for one `sale_date` | PostgreSQL, `numeric` result formatted to 2 decimals |
| Daily row count | Count of rows for one `sale_date` | `COUNT(*)` |

## Request Validation Rules

Validation happens twice on purpose: once in the browser for the owner, and again here because
client data is untrusted (Principle V).

### `POST /sales/extractions` (multipart)

| Field | Rule | Failure |
|-------|------|---------|
| `photo` part | Present and is a file | 422 `unreadable_photo` |
| `photo` type | `image/jpeg` | 415 `unsupported_media_type` |
| `photo` size | `> 0` and `<= 4 MB` | 413 `payload_too_large` |
| `photo` bytes | Starts with `FF D8 FF` | 422 `unreadable_photo` |

No other form fields are read.

### `POST /sales/submissions` (JSON)

| Field | Rule | Failure |
|-------|------|---------|
| `submissionId` | UUID | 422 `invalid_submission` |
| `date` | `YYYY-MM-DD` and a real calendar date | 422 `invalid_submission` |
| `rows` | Array, 1–20 items | 422 `invalid_submission` |
| `rows[].itemName` | Trimmed length 1–120 | 422 `invalid_submission` |
| `rows[].category` | One of the six values, or blank | 422 `invalid_submission` |
| `rows[].quantity` | Integer, `>= 1` | 422 `invalid_submission` |
| `rows[].unitPrice` | Number, `>= 0`, `<= 99,999,999.99`, at most 2 decimals | 422 `invalid_submission` |
| Unknown fields | Stripped by the strict schema | 422 `invalid_submission` |
| Same `submissionId`, different rows | Stored count differs from submitted count | 409 `submission_conflict` |

A blank or missing category is normalized to `otros` before validation of the enum, so the front
end's optional-category behaviour and the fixed-category rule both hold.

The 20-row limit mirrors the spec's scope (up to 20 lines per photo). It is a server-side guard,
not a contract requirement.

### `GET /sales/daily-summary`

| Field | Rule | Failure |
|-------|------|---------|
| `date` query | Present, `YYYY-MM-DD`, real calendar date | 400 `invalid_date` |

## Categories

| Value | Meaning |
|-------|---------|
| `golocinas` | Sweets and snacks |
| `ropa` | Clothing |
| `libros/papelería` | Books and stationery |
| `belleza` | Beauty products |
| `regalos` | Gifts |
| `otros` | Anything else, including "not sure" |

The same list is used in the Gemini response schema, the Zod schema, the OpenAPI contract, and
the database check constraint. It is defined once in `src/domain/categories.ts` and referenced by
the other layers.

## Write Flow: Confirmed Submission

```text
POST /sales/submissions
  │
  ├─ parse JSON with Zod ──────────────► 422 invalid_submission (nothing written)
  ├─ normalize categories, add line_no
  │
  ├─ INSERT ... ON CONFLICT (submission_id, line_no) DO NOTHING
  │     └─ one statement = atomic; all rows or none
  │
  ├─ SELECT count(*), sum(quantity * unit_price) WHERE submission_id = ?
  │     ├─ stored count == submitted count → 201 (first save) or 200 (replay)
  │     └─ stored count != submitted count → 409 submission_conflict
  │
  └─ return { submissionId, date, total, rowCount }
```

The insert is the only write. The select exists to make the response identical on a replay and to
detect a reused identifier with different content.

## Read Flow: Daily Summary

```text
GET /sales/daily-summary?date=YYYY-MM-DD
  │
  ├─ validate date ─────────────────────► 400 invalid_date
  ├─ SELECT count(*), sum(quantity * unit_price) WHERE sale_date = ?
  │     └─ no rows → { total: 0, rowCount: 0 }
  └─ return { date, total, rowCount }
```

## Migration Plan

- One migration creating `sales`, its primary key, index, and check constraints.
- Generated with `pnpm db:generate` (drizzle-kit) and applied with `pnpm db:migrate`.
- Migrations are committed to `drizzle/` and applied deliberately, never during a Vercel build.
- No data backfill is required; the table starts empty.

## Invariants

1. Every saved row belongs to exactly one submission and one date.
2. A `(submission_id, line_no)` pair exists at most once.
3. No row exists for an extraction that was never confirmed.
4. `sale_date` is never inferred from a photo.
5. No column stores a total, a line amount, or a photo.
6. Deleting or editing a saved line is out of scope for this version.
7. A photo is never stored by us, on disk, in the database, or through the Gemini Files API;
   it exists only in memory for the duration of the reading request.
