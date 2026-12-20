# Feature Specification: Photo Sales API

**Feature Branch**: `001-photo-sales-api`

**Created**: 2026-12-19

**Status**: Draft

**Input**: User description: "Build the back end API of a sales photo app for a small shop owner.
Every day she writes her sales by hand in a notebook, as a table: item name on the left, price on
the right. The app reads a photo of that page with AI and saves the confirmed data, so she no
longer has to record and total sales manually. This back end serves a separate front end."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Read a photo of a sales page (Priority: P1)

The shop owner photographs the notebook page where she wrote the day's sales. The service reads
the page and returns the sales lines it found: item name, category, quantity and price per unit.
Lines the service is not sure about are marked so she knows to look at them.

**Why this priority**: This is the work that replaces manual entry. Without a usable reading of
the page, there is nothing to confirm and nothing to save.

**Independent Test**: Send a photo of a handwritten sales page and check that the returned lines
match what is written. Send an unreadable page and check that a clear error comes back and no
lines are returned.

**Acceptance Scenarios**:

1. **Given** a clear photo of a page with five written sales lines, **When** the owner sends it,
   **Then** the service returns five lines, each with an item name, a category, a quantity and a
   price per unit.
2. **Given** a written line with no quantity next to it, **When** the page is read, **Then** the
   returned line has a quantity of 1.
3. **Given** a line whose category is not clear from the page, **When** the page is read, **Then**
   that line's category is `otros`.
4. **Given** a page with no sales written on it, **When** the owner sends it, **Then** the service
   returns an empty list of lines and reports success, not an error.
5. **Given** a photo that cannot be read as a sales page, **When** the owner sends it, **Then** the
   service returns a clear "photo cannot be read" error and no lines.
6. **Given** a photo larger than the accepted size, **When** the owner sends it, **Then** the
   service returns a clear "photo too large" error and no lines.
7. **Given** the AI reading service is briefly unavailable, **When** the owner sends a photo,
   **Then** the service retries briefly and, if the failure continues, returns a clear
   "reading service unavailable" error rather than a wrong or partial result.
8. **Given** the AI reading service returns something that does not match the expected structure,
   **When** the owner sends a photo, **Then** the service returns an error and never passes on
   malformed or partial data.
9. **Given** any successful reading, **Then** the photo itself is not kept anywhere and is not
   returned.

---

### User Story 2 - Confirm and save a day's sales (Priority: P2)

The owner reviews the returned lines, fixes anything the reading got wrong, and confirms them for
a date. The service checks the data and saves every line for that date, or saves nothing at all.

**Why this priority**: Reading alone does not help; the value is accurate saved data. Saving is
also where accuracy is protected, because only reviewed data is written.

**Independent Test**: Send a confirmed set of lines with a date, then read the total for that date
and check it matches. Send an invalid set and check that nothing is saved.

**Acceptance Scenarios**:

1. **Given** five reviewed lines and a date, **When** the owner confirms them, **Then** all five
   lines are saved for that date and the service reports how many lines were saved and their
   total.
2. **Given** sales already saved for a date, **When** the owner confirms another set for the same
   date, **Then** both sets count toward that date.
3. **Given** a set where one line is invalid, **When** the owner confirms it, **Then** the whole
   set is rejected, nothing is saved, and the error identifies what is wrong.
4. **Given** an empty set of lines, **When** the owner confirms it, **Then** the service rejects it
   with a clear error and nothing is saved.
5. **Given** a confirmation that was already saved, **When** it is sent again (for example after a
   dropped connection), **Then** the lines are not saved twice and the service returns the same
   confirmation as the first time.
6. **Given** the data store fails while saving, **Then** none of that set's lines are saved and a
   clear error is returned.
7. **Given** lines that were only read but never confirmed, **Then** nothing has been saved.

---

### User Story 3 - See the total sold for a date (Priority: P3)

The owner picks a date and sees the total sold that day and how many lines were recorded, without
adding anything up herself.

**Why this priority**: It replaces the manual totaling at the end of the day and confirms that the
saved data is complete.

**Independent Test**: With known sales saved for a date, ask for that date's total and check the
amount and line count. Ask for a date with no sales and check that zero is returned.

**Acceptance Scenarios**:

1. **Given** sales saved for a date, **When** the owner asks for that date, **Then** the service
   returns the sum of every saved line's quantity times price, across all confirmations for that
   date, and the number of lines.
2. **Given** no sales saved for a date, **When** the owner asks for that date, **Then** the service
   returns a total of zero and a line count of zero, not an error.
3. **Given** a missing or malformed date, **When** the owner asks for a total, **Then** the
   service returns a clear error naming the date as the problem.
4. **Given** any saved data, **Then** the reported total always equals the sum of the saved lines
   and is never a separately stored number.

---

### Edge Cases

- The photo shows a page for a different day: the date always comes from the owner's confirmation,
  never from the photo.
- An item name is unusually long, or the same item appears on two lines: long names are rejected
  with a clear error above the allowed length; repeated items are saved as separate lines.
- A quantity of zero, a negative price, or a price with more than two decimals is written on the
  page: the reading returns it as best it can, and the confirmation step rejects it until the
  owner corrects it.
- A price is written with a currency symbol or a decimal comma: it is read as a plain amount.
- Two confirmations for the same date arrive at the same time: both are saved and both count.
- A repeated confirmation arrives while the first is still being saved: only one set of lines is
  saved and both callers get the same confirmation.
- The data store is asleep after a quiet period: the first request may be slower, but it either
  succeeds or returns a retryable error, never a misleading "invalid request" error.
- The photo is not a notebook page at all (for example a receipt or a landscape): it is treated as
  unreadable unless readable sales lines are found.
- The same photo is sent twice by mistake: each reading is independent and neither saves anything.
- The AI reading service is slow: the request is bounded by a timeout and retried briefly, then
  fails clearly instead of hanging.

## Requirements *(mandatory)*

### Functional Requirements

**Reading a photo**

- **FR-001**: The service MUST accept one photo of a single notebook page per reading request.
- **FR-002**: The service MUST return, for each sales line found, an item name, a category, a
  quantity, a price per unit, and a mark showing whether the reading was unsure about that line.
- **FR-003**: The service MUST default the quantity to 1 when the page shows no quantity for a
  line.
- **FR-004**: The category MUST be one of exactly six values: `golocinas`, `ropa`,
  `libros/papelería`, `belleza`, `regalos`, `otros`. When the reading is unsure, the category MUST
  be `otros`. No other category value may be returned.
- **FR-005**: The service MUST treat a page with no readable sales lines as a successful reading
  with an empty list, not as an error.
- **FR-006**: The service MUST reject a photo larger than the accepted size with a clear error
  that says the photo is too large.
- **FR-007**: The service MUST reject a photo that cannot be read as a sales page with a clear
  error that says the photo cannot be read.
- **FR-008**: The service MUST give every AI reading call a time limit and MUST retry briefly with
  increasing waits when the call fails or times out. When retries are exhausted it MUST return a
  clear "reading service unavailable" error.
- **FR-009**: The service MUST validate the AI reading against the fixed line structure before
  using it. Output that is malformed, incomplete, or outside the structure MUST NOT be returned or
  saved; the request MUST fail with a clear error instead.
- **FR-010**: The service MUST process the photo in memory only and MUST discard it when the
  request ends. The photo MUST NOT be written to storage, kept in a log, or included in any
  response.

**Saving confirmed sales**

- **FR-011**: The service MUST accept a set of owner-confirmed sales lines together with the sales
  date, and MUST return the date, the number of lines saved, and the total of the saved lines.
- **FR-012**: The service MUST re-validate every confirmed line and the date on the server, even
  though the owner already reviewed them in the front end.
- **FR-013**: The service MUST require an item name that is not blank, a whole-number quantity of
  at least 1, a price of zero or more with at most two decimals, and a category from the fixed
  list. A blank or missing category MUST be recorded as `otros`; any other category value MUST be
  rejected.
- **FR-014**: The service MUST reject a confirmation containing any invalid line, save none of
  its lines, and return an error that identifies the problem.
- **FR-015**: The service MUST reject a confirmation with no lines and save nothing.
- **FR-016**: The service MUST save all lines of one confirmation as a single all-or-nothing
  operation. A failure partway through MUST leave none of that confirmation's lines saved.
- **FR-017**: The service MUST allow several confirmations for the same date, and all of their
  lines MUST count toward that date.
- **FR-018**: The service MUST treat a client-supplied unique confirmation identifier as an
  idempotency key. A repeat of an already-saved confirmation MUST NOT create duplicate lines and
  MUST return the same result as the original.
- **FR-019**: The service MUST NOT save anything during a reading request. Saving MUST happen only
  after the owner confirms.

**Daily total**

- **FR-020**: The service MUST return, for a requested date, the total sold and the number of
  lines saved for that date across all confirmations.
- **FR-021**: The service MUST calculate the total as the sum of quantity times price over saved
  lines at request time. The total MUST NOT be stored.
- **FR-022**: The service MUST return a total of zero and a line count of zero for a date with no
  saved sales.
- **FR-023**: The service MUST reject a missing or malformed date with a clear error.

**Across all requests**

- **FR-024**: Every error response MUST use one consistent structure containing a stable
  machine-readable code and a safe human-readable message, with a client-error status for problems
  with the request and a server-error status for problems on the server.
- **FR-025**: Error responses MUST NOT contain stack traces, database details, upstream service
  payloads, or secret values.
- **FR-026**: The service MUST accept requests only from the front end application's web address
  and MUST refuse requests from any other web address.
- **FR-027**: The service MUST take its secrets and the allowed front end address from server-side
  configuration and MUST never log them or return them in a response.
- **FR-028**: The service MUST handle a slow first request after an idle period (the free-tier
  data store waking up) gracefully: it MUST either succeed or return a retryable error, and MUST
  NOT report the delay as a client mistake.
- **FR-029**: The service MUST operate for exactly one shop owner with no login, no accounts, and
  no payments.

### Key Entities *(include if feature involves data)*

- **Sales line**: one row written in the notebook, saved as one record. Holds the sales date, item
  name, category, quantity, and price per unit. Several lines belong to the same date and the same
  confirmation.
- **Confirmation**: the reviewed set of lines the owner sent for a date, identified by a unique
  identifier supplied by the front end. Saved entirely or not at all; a repeat of the same
  identifier is not saved again.
- **Reading result**: the lines returned from one photo, plus an unsure mark per line and an
  identifier for the reading attempt. Temporary: it is not stored and does not imply that anything
  was saved.
- **Daily total**: a derived view of one date: the sum of quantity times price over saved lines and
  the number of lines. Never stored.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a typical, clearly written page, the owner sees the extracted lines within 15
  seconds on a normal mobile connection.
- **SC-002**: Across a test set of 20 pages written in the owner's normal handwriting, every line
  written on the page appears in the result and no line is invented (0 invented lines).
- **SC-003**: In 100% of tested failure cases (invalid data, interrupted save, repeated send), the
  saved data for a date is either exactly the confirmed set or unchanged — never partial.
- **SC-004**: After 24 hours, no photo sent for reading exists in any storage the service can
  reach (0 retained photos).
- **SC-005**: For any date, the reported total equals the sum of that date's saved lines in 100% of
  checks.
- **SC-006**: A repeated send of the same confirmation never adds duplicate lines (0 duplicates
  across tested retries).
- **SC-007**: 100% of invalid confirmations are rejected with a message that names the field at
  fault.
- **SC-008**: A scan of logs and responses finds 0 occurrences of the AI service key or data store
  credentials.
- **SC-009**: The owner finishes the daily routine — photograph, review, confirm — in under 3
  minutes, versus manual writing and adding up.

## Assumptions

- The price written on the page is the price per unit. A line's amount is quantity times price,
  and a total is the sum of those amounts, rounded to two decimals.
- The shop uses a single currency, and amounts are recorded with at most two decimals.
- The sales date is chosen by the owner in the front end, expressed as a calendar date in the
  shop's local timezone. It is not inferred from the photo.
- One photo contains one notebook page. Multiple pages per day are sent as separate readings.
- The front end compresses photos before sending. The service accepts JPEG photos up to 4 MB and
  rejects larger ones.
- A confirmed line with a missing or blank category is recorded as `otros`; a category outside the
  six fixed values is treated as invalid data.
- The front end supplies the unique confirmation identifier and reuses it when retrying the same
  send, which is what makes the retry safe.
- The front end repository is separate and already built against a provisional API contract.
  Request and response shapes must be reconciled with that contract before implementation is
  merged, and any change must land in both repositories together.
- The service runs on free-tier hosting and a free-tier data store, which may sleep when idle.
- No login is required by design; access is limited to the front end application's web address.
- Reading is assistive. The owner's review is the source of truth, and nothing is saved without
  an explicit confirmation.

**Out of scope for this version**: editing or deleting already-saved lines, reports spanning
multiple dates, exporting data, multiple shops or users, accounts, payments, storing or serving
photos, and reading sources other than a photo of a handwritten page.
