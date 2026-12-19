<!--
Sync Impact Report
==================
Version change: none (initial adoption) → 1.0.0
Modified principles: n/a (first constitution)
Added sections:
  - Core Principles (I–XIII)
  - Technology and Platform Constraints
  - Development Workflow and Quality Gates
  - Governance
Removed sections: none
Follow-up TODOs: none
-->

# Sales Photo App Back End Constitution

## Core Principles

### I. Simplicity First

The back end MUST stay as small as the problem allows. No message queues, no caches, no
background workers, no extra services, and no new abstraction layers until a real, observed
failure proves they are needed. A new component MUST be justified in writing by the failure it
fixes, not by anticipated scale.

Rationale: this is a single-user API with a handful of requests per day. Every added moving part
costs free-tier quota, deployment surface, and debugging time.

### II. Secrets Stay on the Server

The Gemini API key and the database credentials MUST live only in server environment variables.
They MUST NOT be committed, hard-coded, bundled into any artifact, written to logs, or returned in
any response or error message. Startup MUST fail fast when a required secret is missing.

Rationale: the API key is the only thing protecting paid-equivalent quota, and leaked database
credentials expose the owner's sales history.

### III. Photos Are Never Stored

Uploaded photos MUST be processed in memory and discarded when the request ends. They MUST NOT be
written to disk, object storage, a database, a cache, or a temporary file that outlives the
request. No response may contain the photo or a URL that serves it.

Rationale: the owner photographs a private notebook. Not storing the photo removes the entire
class of data-retention, backup, and leak risks.

### IV. Validated AI Output Only

Gemini MUST be asked for JSON matching one fixed, versioned schema. Every call MUST have an
explicit timeout and MUST retry with exponential backoff on transient failures. The response MUST
be parsed and validated against the schema before it is used; malformed, partial, or
schema-violating AI output MUST NEVER be returned to the client or saved. Invalid output becomes a
clear server-side error, not best-effort data.

Rationale: model output is untrusted input. Validation is the boundary between a suggestion and a
record.

### V. Never Trust Client Data

Every request body, query parameter, and file MUST be validated on the server, even when the owner
already reviewed the values in the UI. Validation MUST reject bad data with a specific 4xx status
and a clear message. Unknown fields are rejected or ignored explicitly, never passed through.

Rationale: the front end is a separate repository and a separate trust boundary. Reviewed data is
still client data.

### VI. Extraction and Persistence Are Separate

Extracting rows from a photo and saving rows MUST be distinct endpoints. The extraction endpoint
MUST be read-only and side-effect free. Nothing MUST be persisted before the owner explicitly
confirms and submits. An extraction identifier identifies an attempt only; it MUST NOT imply that
anything was saved.

Rationale: the owner must be able to fix wrong rows. Saving on extraction would make every AI
mistake permanent.

### VII. Atomic Saves

Saving one day's sales MUST run in a single database transaction. Either every confirmed row for
that submission is committed or none is. A partial save MUST be impossible, including when the
database fails mid-request or a client retries.

Rationale: a half-saved day silently corrupts the daily total, and the owner has no way to notice
or repair it.

### VIII. Minimal Data Model, Derived Totals

The data model starts as one sales table with one row per line written. Totals MUST be calculated
from stored rows at read time and MUST NOT be stored as columns. New tables or columns require a
demonstrated need and a constitution check.

Rationale: a stored total can disagree with its rows. Derived totals cannot.

### IX. One API Contract

Request and response shapes MUST be defined in exactly one place and kept in sync with the front
end repository. The contract document is the source of truth; implementation types and validation
schemas MUST derive from it or be checked against it. Any change to a shape is a contract change
and MUST be reflected on both sides before merge.

Rationale: two repositories drift silently. One shared contract makes drift a visible failure.

### X. Consistent, Safe Errors

Every error response MUST use one JSON format with a stable machine-readable code, a safe
human-readable message, and the correct HTTP status (4xx for client mistakes, 5xx for server
faults). Stack traces, SQL, upstream payloads, and secret values MUST NEVER appear in a response.

Rationale: the front end maps codes to its own copy, and vague or leaky errors are both unusable
and unsafe.

### XI. Restricted CORS

The API MUST allow requests only from the front end origin, configured through an environment
variable. Wildcard origins, reflected origins, and credentialed cross-origin access from unknown
hosts MUST NOT be enabled.

Rationale: with no login, CORS is the practical boundary that keeps other sites from driving this
API.

### XII. Tolerate the Free-Tier Cold Start

The database runs on a free tier that suspends when idle. The first query after a cold start MUST
be given a longer timeout than normal queries, and a cold-start delay MUST surface as a retryable
error rather than a generic failure. The API MUST NOT report a cold start as a client error.

Rationale: cold starts are normal operation here, not exceptions. Treating them as failures makes
the app feel broken every morning.

### XIII. Tests for the Risky Parts

Tests MUST cover request validation, the Gemini client with the upstream API mocked, and every
endpoint's success and error paths. Gemini MUST NOT be called from automated tests. Database
access MUST be replaceable in tests so endpoint tests run without a live Neon database.

Rationale: the risky parts are untrusted input, untrusted model output, and writes that must be
atomic. Those are exactly the places where a test is cheaper than a bug.

## Technology and Platform Constraints

- **Language**: TypeScript on Node.js, strict mode. The HTTP framework is selected in the
  implementation plan; this constitution does not fix it.
- **Package manager**: pnpm is the only package manager. `pnpm-lock.yaml` MUST be committed.
  npm and yarn MUST NOT be used, and `package-lock.json` or `yarn.lock` MUST NOT exist.
- **Database**: PostgreSQL hosted on Neon.
- **AI**: Gemini API accessed through Google AI Studio.
- **Cost**: free tier only. No paid services, add-ons, or plans. Any dependency or service that
  cannot run on a free tier is rejected.
- **Scope**: one owner, one front end repository, one back end repository. Multi-user features,
  accounts, and sharing are out of scope.
- **Deployment**: configuration MUST come from environment variables, so the same build runs
  locally and in production.

## Development Workflow and Quality Gates

1. Every feature plan MUST include a Constitution Check that names each principle and shows PASS
   or a justified, documented exception. Unjustified exceptions block the plan.
2. Changes that alter a request or response shape MUST update the shared contract and the front
   end repository in the same effort. A shape change without a contract update is incomplete.
3. New dependencies MUST be justified against Principle I, and dependencies that require a paid
   tier are rejected outright.
4. A change MUST NOT be merged while its validation, Gemini client, or endpoint tests are missing
   or failing. Test suites MUST pass without network access to Gemini or the database.
5. Logs MUST be structured and MUST NOT contain secrets, photo contents, or full request bodies.
6. Database schema changes MUST ship as ordered, reviewable migrations that preserve existing
   rows.

## Governance

This constitution supersedes other development practices in this repository. When a practice and
this document disagree, this document wins until it is amended.

- **Amendments**: any change MUST be proposed as a written amendment that states the principle
  affected, the reason, and the migration impact. Amendments take effect when committed to this
  file.
- **Versioning**: semantic versioning. MAJOR for removing or redefining a principle in a backward
  incompatible way, MINOR for adding a principle or materially expanding guidance, PATCH for
  clarifications and wording fixes.
- **Compliance review**: every plan, task list, and pull request MUST be checked against the
  principles. A reviewer who finds a violation MUST block the change until it is fixed or the
  constitution is amended.
- **Guidance**: feature-level runtime guidance lives in the repository's Spec Kit artifacts
  (`specs/`), which MUST remain consistent with this document.

**Version**: 1.0.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-19
