# Event RSVP Manager — Design File

### Contents

1. [Problem Statement](#01--problem-statement)
2. [Goals and Non-Goals](#02--goals-and-non-goals)
3. [Context and Constraints](#03--context-and-constraints)
4. [Facts, Assumptions, and Open Questions](#04--facts-assumptions-and-open-questions)
5. [Actors and Workflows](#05--actors-and-workflows)
6. [Invariants](#06--invariants)
7. [Proposed Architecture](#07--proposed-architecture)
8. [Data Ownership and State Model](#08--data-ownership-and-state-model)
9. [Concurrency and Correctness Notes](#09--concurrency-and-correctness-notes)
10. [Scalability and Multi-Tenancy Notes](#10--scalability-and-multi-tenancy-notes)
11. [Risks and Failure Notes](#11--risks-and-failure-notes)
12. [Alternatives and Tradeoffs](#12--alternatives-and-tradeoffs)
13. [Rollout / Migration Notes](#13--rollout--migration-notes)

---

## 01 — Problem Statement

Event organizers have no reliable way to know who is coming. Attendance commitments are scattered across conversations and channels, capacity is tracked manually (if at all), and invitees have no single place to respond or update their intent. The result: organizers over- or under-prepare, and invitees lack clarity on whether they have a spot.

### Business motivation

Reduce the manual overhead of collecting and tracking RSVPs. Give organizers real-time visibility into attendance and automate capacity enforcement so they can focus on running the event, not chasing replies.

### Success condition

The problem is solved when an organizer can send invitations, see who responded and how, and trust that capacity limits are enforced — all without manual bookkeeping. Invitees can state and revise their intent through a single consistent channel.

---

## 02 — Goals and Non-Goals

### Goals

**True goals:**

- A host can create an event with title, description, date/time, location, and optional max-capacity.
- Invitees can respond Yes, No, or Maybe, and change their response before the event starts. After event start, all RSVPs lock.
- When max-capacity is set, excess "Yes" responses are waitlisted. Waitlisted attendees auto-promote when a slot opens.
- The host can see attendance status, cancel the event, or close it to responses at any time.

**Nice-to-haves:**

- Live updates — the brief says "live dashboard," but polling with a refresh button still technically solves the problem.
- System-sent invitations — the host could manually share a link. In-app sending is convenient, not essential.

**Implementation preferences (revisit in architecture):**

- "By email" — a delivery channel choice, not a goal.
- "Unique link" — an invitee identification mechanism, not a goal.

### Non-goals

- **User accounts or authentication** — No signup, login, or profile management. Both host and invitee are identified by unique tokens — no passwords, no sessions, no accounts.
- **Event discovery or public listing** — No browsing, search, or catalog. Access is invite-only.
- **Recurring events** — One event, one instance. No series, templates, or repeat scheduling.
- **Payment or ticketing** — No paid events, no ticket generation, no payment integrations.
- **Multi-host or delegation** — One host per event. No co-hosts, no shared ownership, no permission transfer.

---

## 03 — Context and Constraints

### Technical

- **Stack is fixed** (Java 17, Spring Boot 4, Spring MVC, Spring Data JPA, PostgreSQL, React 19, TypeScript, Vite) — eliminates framework-level choices.
- **Spring MVC, not WebFlux** — no reactive streams. Real-time push requires an add-on (SSE, WebSocket) or falls back to polling.
- **Hibernate `ddl-auto: update`** — schema evolves from entity definitions. No migration tooling. Destructive schema changes (column drops, renames) won't auto-apply.
- **Single PostgreSQL instance** — all reads, writes, and locking happen in one database. No cache layer, no read replica, no event store.

### Product

- **Invitee has no account** — identified by their link, not by a login. Rules out any flow that requires the invitee to authenticate.
- **Two roles, no hierarchy** — Host and Invitee. No admin, no permission model beyond "created the event."

### Operational

- **Local-only environment** — PostgreSQL on localhost. No deployment target, no CI/CD pipeline, no staging.
- **No existing domain code** — backend is a bare Spring Boot shell, frontend is the default Vite template. Everything is built from scratch.
- **Scaffold includes empty placeholders** — `FileUpload.tsx`, `MessageComposer.tsx`, `RecipientTable.tsx`, `ResultsTable.tsx`, `bulkSendApi.ts` exist but contain no logic.

### Organizational

- **Educational project** — Xperience Task 01. The goal is to learn the design process, not ship to production.
- **Solo developer** — one person designs and implements. No team handoff, no cross-team dependencies.

---

## 04 — Facts, Assumptions, and Open Questions

### Facts

- An event has: title, description, date/time, location, optional max-capacity.
- The event creator is the sole host.
- RSVP responses are Yes, No, or Maybe.
- RSVPs lock after the event start time.
- Waitlisting triggers when a max-capacity event's confirmed count is full.
- Waitlist-to-confirmed promotion happens automatically when a confirmed attendee changes to No.
- The host can cancel the event or close it to further responses.
- Each invitee gets a unique link to respond.
- Tech stack: Java 17, Spring Boot 4, Spring MVC, Spring Data JPA, PostgreSQL, React 19, TypeScript, Vite.
- Backend uses Spring MVC (not WebFlux).
- `application.yml` contains a WASender API key and endpoint configuration. Purpose is undecided (see open question #2).

### Assumptions

- **One host per event, no transfer** — the brief says "the creator becomes the host" but doesn't say ownership can change. Assuming it can't.
- **Maybe does not consume a capacity slot** — only "Yes" counts toward max-capacity. The brief only mentions "Yes" RSVPs hitting the waitlist.
- **Host is identified by a unique host token** — event creation returns a host token (similar to the invitee token). All host-action endpoints require this token. No login, no session — same stateless model as invitee identification. Accepted risk: whoever holds the host link controls the event (same as F6 for invitees).
- **"Close to responses" blocks all changes** — including changes to existing RSVPs, not just new ones.
- **Invitees are anonymous** — identified solely by their unique link. No login, no account, no identity reuse across events.
- **One RSVP per unique link** — an invitee can update their response, but can't hold multiple RSVPs to the same event.
- **Events are independent** — no relationship between events. No series, no grouping.
- **Waitlist promotion is FIFO** — ordered by `waitlistedAt` timestamp. An invitee who re-enters the waitlist (e.g., `WAITLISTED → MAYBE → YES` at capacity) gets a new `waitlistedAt` and goes to the end.

### Open questions

| # | Question | Why it matters | Status |
|---|----------|---------------|--------|
| 1 | ~~How is the host identified?~~ | ~~Determines whether there's an auth layer at all.~~ | **Resolved.** Host token — same stateless model as invitee. See assumptions. |
| 2 | What delivers the invitation? Email, WASender (WhatsApp), or just a copyable link? | Determines whether the backend needs an outbound messaging integration. WASender config exists in `application.yml`. | **Open.** See section 12 for candidate options. |
| 3 | What happens to waitlisted invitees when an event is cancelled? | Affects whether the system needs a notification mechanism and what states need cleanup. | **Open, non-blocking.** Cancel freezes all states (B5). Question is about notification, not data. |
| 4 | Can the host edit event details after creation — especially max-capacity? | Increasing capacity could auto-promote from waitlist; decreasing could displace confirmed attendees. | **Open, non-blocking.** No edit workflow in current design. |
| 5 | Does "live dashboard" require push updates? | Polling vs. SSE vs. WebSocket changes the backend API surface and infrastructure needs. | **Open, non-blocking.** Design defaults to polling. |
| 6 | ~~What RSVP state does a newly invited person start in?~~ | ~~Determines whether "invited but not responded" is trackable.~~ | **Resolved.** `PENDING`. See W2 and section 08 state machine. |

---

## 05 — Actors and Workflows

### Actors

- **Host** — creates events, invites people, views the dashboard, cancels/closes events.
- **Invitee** — receives a unique link, submits or updates an RSVP response.
- **System (clock)** — enforces time-based rules (lock RSVPs at event start).

### User-facing workflows

**W1 — Create event**
- **Trigger**: Host submits event details.
- **Steps**: Host provides title, description, date/time, location, optional max-capacity → system validates fields → persists event → generates a unique host token → returns host dashboard view with the host token.
- **State changes**: Event created in `OPEN` state. Host token stored on the event record.
- **Dependencies**: None. This is the starting point for all other workflows.

**W2 — Invite people**
- **Trigger**: Host submits one or more invitee identifiers (email addresses or names) for an existing event. Input format TBD — scaffold includes `FileUpload.tsx` and `RecipientTable.tsx`, suggesting CSV upload is possible alongside manual entry.
- **Steps**: System validates host token → generates a unique invitation token per invitee → creates an invitation record per entry → delivers link (mechanism TBD, open question #2).
- **State changes**: Invitation records created in `PENDING` state.
- **Dependencies**: W1 (event must exist and be in `OPEN` state). Host token required.

**W3 — Submit RSVP**
- **Trigger**: Invitee opens their unique link and selects Yes, No, or Maybe.
- **Steps**: System validates token → checks event is open and not time-locked → records response. If Yes and confirmed count = max-capacity → place on waitlist instead.
- **State changes**: Invitation moves from `PENDING` to one of: `YES`, `NO`, `MAYBE`, or `WAITLISTED`.
- **Dependencies**: W2 (invitation must exist). Event must be `OPEN` and current time < event start.

**W4 — Change RSVP**
- **Trigger**: Invitee opens their link and selects a different response.
- **Steps**: System validates token → checks event is open and not time-locked → checks invitee has an existing response → updates response. If changing from `YES` to No/Maybe → triggers S1 (waitlist promotion).
- **State changes**: Invitation moves between `YES`, `NO`, `MAYBE`, `WAITLISTED` (subject to capacity rules).
- **Dependencies**: W3 (must have an existing RSVP). Same preconditions as W3.

**W5 — View dashboard**
- **Trigger**: Host opens the dashboard for their event.
- **Steps**: System loads event → aggregates RSVP counts (Yes, No, Maybe, Waitlisted, Pending) → returns attendee list.
- **State changes**: None (read-only).
- **Dependencies**: W1 (event must exist). Depends on data from W2, W3, W4.

**W6 — Cancel event**
- **Trigger**: Host requests cancellation.
- **Steps**: System validates host token → marks event cancelled → freezes all RSVPs.
- **State changes**: Event moves to `CANCELLED`. All invitation states become immutable.
- **Dependencies**: W1. Event must not already be `CANCELLED`. Host token required.

**W7 — Close to responses**
- **Trigger**: Host requests closure.
- **Steps**: System validates host token → marks event closed to responses.
- **State changes**: Event moves from `OPEN` to `CLOSED`. Existing RSVPs preserved but immutable (per assumption).
- **Dependencies**: W1. Event must be in `OPEN` state. Host token required. Open question: can a closed event be reopened?

### Internal system workflows

**S1 — Waitlist promotion**
- **Trigger**: A confirmed (`YES`) attendee changes to `NO` or `MAYBE` on a max-capacity event with a non-empty waitlist.
- **Steps**: System queries waitlist ordered by `waitlistedAt` ascending (FIFO) → selects the earliest invitee → moves them to `YES`. Notification TBD (open question #3).
- **State changes**: One invitation moves from `WAITLISTED` to `YES`.
- **Dependencies**: W4 (the triggering RSVP change). Requires atomic execution with W4 to prevent race conditions (see F4).

**S2 — Time-based RSVP lock**
- **Trigger**: Current time reaches event start time.
- **Steps**: System prevents any further RSVP submissions or changes for that event.
- **State changes**: Event effectively becomes immutable for invitees. Whether the event record itself changes state or this is just a runtime check is an architecture decision.
- **Dependencies**: None beyond the clock. Implementation choice: check-on-request vs. scheduled background job.

### Failure / edge-case flows

**F1 — RSVP on cancelled event**
- **Trigger**: Invitee opens link after host cancelled.
- **Steps**: System checks event state → rejects with a clear message.
- **State changes**: None.
- **Dependencies**: W6 must have occurred.

**F2 — RSVP on closed event**
- **Trigger**: Invitee opens link after host closed responses.
- **Steps**: System checks event state → rejects.
- **State changes**: None.
- **Dependencies**: W7 must have occurred.

**F3 — RSVP after event start**
- **Trigger**: Invitee tries to respond or change after the lock time.
- **Steps**: System compares current time to event start → rejects.
- **State changes**: None.
- **Dependencies**: S2 (conceptually).

**F4 — Two simultaneous RSVPs filling the last slot**
- **Trigger**: Two invitees submit "Yes" concurrently when one capacity slot remains.
- **Steps**: Both requests hit W3. Only one should see the slot as available. The other must be waitlisted.
- **State changes**: One → `YES`, one → `WAITLISTED`.
- **Dependencies**: Requires atomicity in the capacity check + RSVP write (concurrency concern — will revisit).

**F5 — Waitlist promotion with empty waitlist**
- **Trigger**: Confirmed attendee changes to No, but waitlist is empty.
- **Steps**: System checks waitlist → finds no one → no-op.
- **State changes**: None beyond the original RSVP change.
- **Dependencies**: S1 attempted but short-circuits.

**F6 — Unique link shared with wrong person**
- **Trigger**: Invitee forwards their link to someone else.
- **Steps**: System can't distinguish — whoever has the link controls that RSVP.
- **State changes**: Possible unintended RSVP change.
- **Dependencies**: Consequence of the "no account" product constraint. Accepted risk.

---

## 06 — Invariants

### Business invariants

**B1 — Capacity ceiling**
- **Statement**: The number of `YES` RSVPs must never exceed max-capacity.
- **Break scenario**: Two concurrent "Yes" requests both read the same count before either writes.
- **Trigger**: Any RSVP submission or change to `YES` on a capped event.
- **Protection**: Database-level serialization — row lock on the event row so the capacity check and RSVP write are atomic.

**B2 — Waitlist triggers at capacity**
- **Statement**: A new "Yes" must go to waitlist when confirmed count = max-capacity.
- **Break scenario**: Same race as B1, or application code that doesn't branch between confirm and waitlist.
- **Trigger**: Any "Yes" RSVP on a capped event.
- **Protection**: The confirm-or-waitlist decision must be inside the same critical section as B1.

**B3 — Auto-promotion on vacancy**
- **Statement**: Exactly one waitlisted invitee is promoted when a confirmed attendee changes away from `YES`. Promotion order is FIFO by `waitlistedAt` timestamp.
- **Break scenario**: Promotion logic not firing, firing twice, or two concurrent No changes promoting the same invitee.
- **Trigger**: A `YES → NO` or `YES → MAYBE` change on a capped event with a non-empty waitlist.
- **Protection**: Promotion in the same transaction as the RSVP change. Select the promotee with `ORDER BY waitlistedAt ASC` under a row lock to prevent double-selection.

**B4 — Lock after start**
- **Statement**: No RSVP may be created or changed after the event start time.
- **Break scenario**: Clock skew between app server and database, or a request that starts before the deadline but commits after.
- **Trigger**: Any RSVP write path.
- **Protection**: Guard check using the database server's clock (`NOW()`) inside the same transaction as the write.

**B5 — Cancel freezes everything**
- **Statement**: Once an event is `CANCELLED`, no RSVP state may change. The event cannot return to `OPEN`.
- **Break scenario**: An RSVP change reads event state before the cancel commits, then writes after.
- **Trigger**: Any RSVP write on a cancelled event.
- **Protection**: Read event state under lock within the RSVP transaction. Reject if cancelled.

**B6 — Close stops responses**
- **Statement**: No new or changed RSVPs once an event is `CLOSED`.
- **Break scenario**: Concurrent RSVP and close operations — RSVP reads state as `OPEN` before close commits.
- **Trigger**: Any RSVP write on a closed event.
- **Protection**: Same pattern as B5 — read event state under lock within the transaction.

**B7 — One response per invitation**
- **Statement**: An invitee holds exactly one RSVP state per event at any time.
- **Break scenario**: Two concurrent requests from the same invitee both inserting instead of one updating.
- **Trigger**: Any RSVP submission.
- **Protection**: Unique constraint on (event_id, invitation_token). Application logic uses update-only after first submission.

### Data integrity invariants

**D1 — Every invitation belongs to exactly one event**
- **Statement**: No orphaned invitation records.
- **Break scenario**: Deleting an event without cascading, or creating an invitation with a non-existent event_id.
- **Trigger**: Event deletion or invitation creation.
- **Protection**: Foreign key constraint with `ON DELETE RESTRICT`. Events are not deleted in the happy path (cancel and close are state changes). `RESTRICT` prevents accidental data destruction. Not-null constraint on event_id.

**D2 — Every invitation has a unique token**
- **Statement**: No two invitation records share the same token.
- **Break scenario**: Weak random generation producing duplicates.
- **Trigger**: Invitation creation.
- **Protection**: Unique constraint on the token column. Use a cryptographically random generator with sufficient entropy.

**D3 — RSVP state is always valid**
- **Statement**: Must be one of `PENDING`, `YES`, `NO`, `MAYBE`, `WAITLISTED`.
- **Break scenario**: Free-text column accepting unexpected values.
- **Trigger**: Any RSVP write.
- **Protection**: Java enum mapped to the column. Database check constraint as a secondary guard.

**D4 — Event state is always valid**
- **Statement**: Must be `OPEN`, `CLOSED`, or `CANCELLED` with one-way transitions (`OPEN → CLOSED`, `OPEN → CANCELLED`, `CLOSED → CANCELLED`).
- **Break scenario**: Application code allowing a backward transition (e.g., `CANCELLED → OPEN`).
- **Trigger**: Any event state mutation.
- **Protection**: Transition logic in a single method that enforces allowed transitions. Database check constraint on the column.

**D5 — Confirmed count is derivable**
- **Statement**: Confirmed count always equals `COUNT(invitations WHERE state = YES)`.
- **Break scenario**: A separate cached counter drifts out of sync with actual records.
- **Trigger**: Any RSVP state change.
- **Protection**: Prefer deriving the count from a query. If caching, update the counter in the same transaction as the RSVP change.

### Authorization invariants

**A1 — Only the host can mutate an event**
- **Statement**: Cancel, close, and invite actions are restricted to the event's host.
- **Break scenario**: Missing authorization check, or a predictable event ID allowing anyone to call the API.
- **Trigger**: Any host-action endpoint.
- **Protection**: Every host-action endpoint requires the host token. Concern 1 validates the token against the event's stored `hostToken`. No login, no session — same stateless model as invitee tokens.

**A2 — Only the token holder can submit/change an RSVP**
- **Statement**: RSVP modifications require the unique invitation token.
- **Break scenario**: API accepts an invitee ID instead of requiring the token, or tokens are leaked in the dashboard.
- **Trigger**: Any RSVP endpoint.
- **Protection**: RSVP endpoints accept only the token. Tokens must not appear in host-facing API responses.

**A3 — The host cannot RSVP**
- **Statement**: Host and invitee roles are separate. The host does not hold an RSVP.
- **Break scenario**: Host invites their own email (if email-based invite) or obtains an invitation token for their own event.
- **Trigger**: Invitation creation.
- **Protection**: Not enforced at the data layer — the host token and invitation tokens are independent, so the system cannot detect self-invitation by email alone. This is an accepted gap: if the host invites themselves, they hold both tokens and can act as both roles. No invariant violation occurs at the data level.

### Concurrency invariants

**C1 — Capacity check + RSVP write is atomic**
- **Statement**: Reading available capacity and writing the RSVP must be one indivisible operation.
- **Break scenario**: Reading count in one query and writing in a second without a lock between them.
- **Trigger**: Any "Yes" RSVP on a capped event.
- **Protection**: `SELECT ... FOR UPDATE` on the event row before reading confirmed count, then write, all in one transaction.

**C2 — Promotion is atomic with the triggering change**
- **Statement**: Freeing a slot and promoting a waitlisted invitee must happen in one transaction.
- **Break scenario**: RSVP change commits, then promotion runs separately — a concurrent "Yes" claims the slot first.
- **Trigger**: A confirmed attendee changing away from `YES` on a capped event with a waitlist.
- **Protection**: Both operations in the same database transaction.

**C3 — No double promotion**
- **Statement**: Two simultaneous No changes must each promote a different waitlisted invitee.
- **Break scenario**: Both transactions select the same top-of-waitlist invitee before either writes.
- **Trigger**: Concurrent `YES → NO`/`MAYBE` changes on the same capped event.
- **Protection**: `SELECT ... FROM invitation WHERE state = 'WAITLISTED' AND event_id = ? ORDER BY waitlisted_at ASC FOR UPDATE SKIP LOCKED LIMIT 1`. First transaction locks one invitee; second gets the next. Edge case: if the selected invitee is concurrently changing their own state (e.g., `WAITLISTED → MAYBE`), the promotion transaction holds the row lock and will see the current state — if the row is no longer `WAITLISTED` by the time the lock is acquired, the promotion skips it and selects the next eligible row.

### Tenant isolation invariants

**T1 — Events are isolated**
- **Statement**: A token for Event A must not be accepted for Event B.
- **Break scenario**: API validates only the token without checking the event-token pairing.
- **Trigger**: Any RSVP submission.
- **Protection**: Lookup must match on both token and event_id.

**T2 — Dashboard shows only its event's data**
- **Statement**: No cross-event data leakage in the host dashboard.
- **Break scenario**: Dashboard query missing an event_id filter, or a JOIN that includes other events' invitations.
- **Trigger**: Any dashboard load.
- **Protection**: Every dashboard query must include `WHERE event_id = ?`.

---

## 07 — Proposed Architecture

### Components

**React Frontend**
- **Responsibility**: Presents two UI surfaces — Host view (create event, manage invitations, view dashboard) and Invitee view (respond to RSVP via unique link). No business logic, no state machines, no capacity math.
- **Inputs**: JSON responses from the REST API.
- **Outputs**: HTTP requests to the REST API carrying user actions and form data.
- **Ownership**: Presentation only. Does not own any business rules or state transitions.
- **Notes**: Exists because the tech stack mandates a separate SPA. Cannot be merged into the backend.

**REST API — Concern 1: Request handling and authorization**
- **Responsibility**: Accepts HTTP requests, validates input shape, resolves caller identity (host token or invitee token). Rejects unauthorized or malformed requests. Routes valid requests to Concern 2 or Concern 3.
- **Inputs**: HTTP requests from the frontend (or directly from an invitee's unique link).
- **Outputs**: Validated, authorized request context passed to Concern 2 or 3. HTTP error responses for rejected requests.
- **Ownership**: Identity resolution and input validation. Does not own business state transitions.
- **Notes**: Host identity resolved via host token in the request (header or path parameter). Invitee identity resolved via invitation token in the URL. Both are stateless — no session, no cookie.

**REST API — Concern 2: RSVP transaction orchestrator**
- **Responsibility**: The core write path. Within a single database transaction: locks the event row, checks event state and clock, reads current RSVP state, decides confirm/waitlist/update, writes the new state, and conditionally promotes from the waitlist. Also handles event state mutations (close, cancel).
- **Inputs**: Validated request context from Concern 1 (event ID, token, intended action).
- **Outputs**: Updated RSVP/event state persisted to the database. Success or rejection result returned to Concern 1.
- **Ownership**: All business invariants (B1–B7) and concurrency invariants (C1–C3). This is where correctness lives.
- **Notes**: This is the hardest component. Contains branching transaction logic with multiple lock acquisitions. Must be designed and tested as a single unit, not scattered across service methods.

**REST API — Concern 3: Read paths**
- **Responsibility**: Queries and aggregates data for display. Derives confirmed count from `COUNT(WHERE state = YES)`. Serves the host dashboard and invitee RSVP status.
- **Inputs**: Validated request context from Concern 1 (event ID, caller identity).
- **Outputs**: JSON payloads — RSVP counts, attendee list, event details, invitee's current response.
- **Ownership**: Data aggregation for presentation. No writes, no locks, no state transitions.
- **Notes**: Deliberately separated from Concern 2. Read paths have no concurrency concerns. Mixing them with the write path would obscure transaction boundaries.

**PostgreSQL Database**
- **Responsibility**: Durable source of truth for all state. Enforces structural invariants (foreign keys, unique constraints, check constraints). Provides row-level locks for concurrency control. Provides the trusted clock (`NOW()`) for time-based enforcement.
- **Inputs**: SQL queries and transactions from the REST API.
- **Outputs**: Query results, lock grants, constraint violation errors.
- **Ownership**: Data durability and structural integrity. The backend is stateless between requests — the database is the only persistent component.
- **Notes**: Single instance, single schema (`hero`). No read replicas, no cache layer, no event store.

### Resolved decisions

| # | Decision | Resolution |
|---|----------|------------|
| 1 | Host identification mechanism | Host token — unique token returned on event creation, required for all host actions. Same stateless model as invitee tokens. See section 12 for alternatives considered. |
| 2 | Invitation delivery mechanism | Deferred — invite flow creates records and returns links. Delivery (email, WASender, or manual copy) is a separate, optional step behind a feature flag. See section 12 for candidate options. |

### Key design choices

1. **Monolithic backend** — all concerns live in one Spring Boot app. No services, no queues. Justified by single-instance PostgreSQL and educational scope.
2. **Stateless identification via token-in-URL for both roles** — the host token and invitation token are the identity. No session, no cookie. Accepted risk: link sharing (F6 applies to both).
3. **Time lock as runtime guard** — no background job. Every write checks `event.startTime > NOW()` inside the transaction.
4. **Confirmed count derived, not cached** — `COUNT(WHERE state = YES)` on every read. No counter drift risk.
5. **Invitation creation and delivery are separate steps** — the record is committed first. Delivery failure never rolls back the invitation.

### API surface

Workflow-to-endpoint mapping. Request/response schemas are deferred to implementation.

| Workflow | Method | Path | Auth |
|----------|--------|------|------|
| W1 — Create event | `POST` | `/api/events` | None (returns host token) |
| W2 — Invite people | `POST` | `/api/events/{eventId}/invitations` | Host token |
| W3 — Submit RSVP | `POST` | `/api/invitations/{token}/rsvp` | Invitation token (in path) |
| W4 — Change RSVP | `PUT` | `/api/invitations/{token}/rsvp` | Invitation token (in path) |
| W5 — View dashboard | `GET` | `/api/events/{eventId}` | Host token |
| W6 — Cancel event | `POST` | `/api/events/{eventId}/cancel` | Host token |
| W7 — Close to responses | `POST` | `/api/events/{eventId}/close` | Host token |

### Interaction summary

All user-facing traffic flows through the React Frontend to the REST API. The frontend calls host endpoints or invitee endpoints; Concern 1 validates the request and resolves identity, then delegates to either Concern 2 (writes) or Concern 3 (reads). Concern 2 and Concern 3 never call each other — they both talk directly to the database.

Concern 2 is the only component that acquires locks and mutates state. Promotion (S1) is not a separate flow — it executes inside Concern 2's transaction when an RSVP change frees a slot. There are no async workers, no message queues, and no background jobs. Every request is synchronous: request in, transaction runs, response out.

---

## 08 — Data Ownership and State Model

### Event

- **Source of truth**: `event` table in PostgreSQL.
- **Mutated by**: Host (via Concern 1 → Concern 2). Three mutations only: create, close, cancel.
- **Read by**: Concern 3 (dashboard display). Concern 2 (under lock, during every RSVP write to check state and clock).
- **Derived state**: "Locked by time" is not stored — derived at runtime from `NOW() >= startTime`.

**Fields:**

| Field | Type | Notes |
|-------|------|-------|
| `id` | UUID or BIGSERIAL | Primary key. |
| `hostToken` | VARCHAR (unique) | Cryptographically random. Returned on creation. Required for all host actions (A1). |
| `title` | VARCHAR (not null) | |
| `description` | TEXT | |
| `startTime` | TIMESTAMP WITH TIME ZONE (not null) | Used for time-lock guard (B4). |
| `location` | VARCHAR | |
| `maxCapacity` | INTEGER (nullable) | Null = uncapped. When set, enforces B1/B2. |
| `state` | VARCHAR (not null) | `OPEN`, `CLOSED`, or `CANCELLED`. Check constraint + Java enum (D4). |
| `createdAt` | TIMESTAMP WITH TIME ZONE | |
- **Lifecycle**:

```
         ┌──────────┐
         │   OPEN   │
         └────┬─┬───┘
     close    │ │    cancel
      ┌───────┘ └────────┐
      ▼                  ▼
 ┌─────────┐      ┌────────────┐
 │ CLOSED  │─────▶│ CANCELLED  │
 └─────────┘      └────────────┘
              cancel
```

  - `OPEN → CLOSED`: Host closes to responses. All existing RSVPs freeze.
  - `OPEN → CANCELLED`: Host cancels. All RSVPs freeze. Terminal.
  - `CLOSED → CANCELLED`: Host cancels a previously closed event. Terminal.
  - No backward transitions. "Locked by time" is a runtime overlay on `OPEN`, not a stored state.

### Invitation

- **Source of truth**: `invitation` table in PostgreSQL.
- **Mutated by**: Host creates the record (invite flow). Invitee mutates RSVP state (via Concern 2). System mutates RSVP state during waitlist promotion (S1, inside Concern 2).
- **Read by**: Concern 3 (aggregated for dashboard, individual for invitee status). Concern 2 (under lock, during RSVP writes).
- **Derived state**: Confirmed count (`COUNT(WHERE state = YES)`) is always derived, never stored.

**Fields:**

| Field | Type | Notes |
|-------|------|-------|
| `id` | UUID or BIGSERIAL | Primary key. |
| `eventId` | FK → event.id (not null) | `ON DELETE RESTRICT` (D1). |
| `token` | VARCHAR (unique, not null) | Cryptographically random. The invitee's identity (A2). |
| `email` | VARCHAR | Stored for display. Unique constraint on (eventId, email) prevents duplicate invites. |
| `rsvpState` | VARCHAR (not null) | `PENDING`, `YES`, `NO`, `MAYBE`, `WAITLISTED`. Check constraint + Java enum (D3). |
| `waitlistedAt` | TIMESTAMP WITH TIME ZONE (nullable) | Set when state transitions to `WAITLISTED`. Cleared when leaving waitlist. Used for FIFO promotion ordering (B3). Reset on re-entry (see assumption). |
| `createdAt` | TIMESTAMP WITH TIME ZONE | |
- **Lifecycle**:

```
              ┌─────────┐
              │ PENDING │
              └────┬────┘
                   │ invitee responds
          ┌────────┼─────────┐
          ▼        ▼         ▼
      ┌──────┐ ┌──────┐ ┌───────┐
      │ YES  │ │  NO  │ │ MAYBE │
      └──┬───┘ └──┬───┘ └───┬───┘
         │        │         │
         │   ◄────┼─────────┘  invitee changes response
         │        │             (subject to capacity rules)
         ├────────┤
         │        │
         ▼        ▼
    ┌────────────┐
    │ WAITLISTED │
    └────────────┘
         │ auto-promotion (S1)
         ▼
      ┌──────┐
      │ YES  │
      └──────┘
```

  - `PENDING → YES / NO / MAYBE`: First response. If YES and at capacity → `PENDING → WAITLISTED`.
  - `YES → NO / MAYBE`: Invitee changes. Triggers promotion check (S1).
  - `NO / MAYBE → YES`: Invitee changes to Yes. If at capacity → `WAITLISTED` instead.
  - `WAITLISTED → YES`: System promotes (S1). Not invitee-initiated.
  - `WAITLISTED → NO / MAYBE`: Invitee changes mind while waitlisted. Leaves waitlist, no promotion triggered.
  - All transitions blocked when event is `CLOSED`, `CANCELLED`, or past start time.

---

## 09 — Concurrency and Correctness Notes

*This section expands on the invariants defined in section 06, analyzing each vulnerable area in operational terms.*

### Lock ordering rule

All write paths that acquire multiple row locks must lock in this order: **event row first, then invitation row(s)**. No path may acquire an invitation lock before holding the event lock. This prevents deadlocks between concurrent RSVP writes and host actions on the same event.

### Vulnerable areas

**1. Two invitees claim the last capacity slot simultaneously**
- **Workflow / state**: W3 (Submit RSVP) — two concurrent YES on a capped event with one slot remaining.
- **Risk**: Both transactions read `confirmedCount < maxCapacity`, both write YES. Capacity exceeded.
- **What can go wrong**: B1 (capacity ceiling) and B2 (waitlist trigger) violated. More attendees confirmed than the event can hold.
- **Control**: Transaction + row lock. `SELECT ... FOR UPDATE` on the event row before reading confirmed count. Second transaction blocks, then reads updated count and waitlists.

**2. Invitee double-submits**
- **Workflow / state**: W3 (Submit RSVP) — two rapid requests from the same invitee, both see `PENDING`.
- **Risk**: Duplicate records created, or double-counted toward capacity.
- **What can go wrong**: B7 (one response per invitation) and B1 (capacity ceiling) violated.
- **Control**: Unique constraint on (eventId, token) prevents duplicates. The event row lock (acquired first per lock ordering rule) serializes the capacity check. The invitation row is then read/written under that serialization — no separate invitation-level lock is needed for double-submit prevention.

**3. Host cancels event while an RSVP is in flight**
- **Workflow / state**: W6 (Cancel) concurrent with W3/W4 (Submit/Change RSVP).
- **Risk**: RSVP reads event state as `OPEN`, cancel commits, RSVP writes to a now-cancelled event.
- **What can go wrong**: B5 (cancel freezes everything) violated. RSVP recorded on a cancelled event.
- **Control**: Transaction + row lock on the event row. Both cancel and RSVP acquire the lock. One proceeds, the other waits and sees the final state.

**4. Host closes event while an RSVP is in flight**
- **Workflow / state**: W7 (Close) concurrent with W3/W4 (Submit/Change RSVP).
- **Risk**: Same race as #3 but with `CLOSED`.
- **What can go wrong**: B6 (close stops responses) violated.
- **Control**: Same as #3 — transaction + row lock on the event row.

**5. Promotion races with a concurrent new "Yes"**
- **Workflow / state**: W4 (Change RSVP, YES → NO) triggers S1 (promotion). Concurrent W3 (new YES) on the same event.
- **Risk**: Slot freed by the No change is claimed by both the promotion and the concurrent Yes. Capacity exceeded.
- **What can go wrong**: B1 (capacity ceiling) and C2 (promotion atomic with trigger) violated.
- **Control**: Single transaction. The No change and the promotion happen inside the same transaction, under the same event row lock. The slot is never visibly available to outside transactions.

**6. Two confirmed attendees change to No simultaneously — double promotion**
- **Workflow / state**: Two concurrent W4 (YES → NO) on the same capped event with a waitlist.
- **Risk**: Both transactions query the waitlist and select the same top invitee. One promotion is lost or both "succeed" on the same row.
- **What can go wrong**: C3 (no double promotion) and B3 (exactly one promoted per vacancy) violated.
- **Control**: After acquiring the event row lock, select the promotee with `SELECT ... FROM invitation WHERE state = 'WAITLISTED' AND event_id = ? ORDER BY waitlisted_at ASC FOR UPDATE SKIP LOCKED LIMIT 1`. First transaction locks one invitee; second gets the next. Lock ordering is maintained: event first, then invitation. Edge case: if the selected row is concurrently being modified by the invitee themselves (e.g., `WAITLISTED → MAYBE`), the `FOR UPDATE` ensures the promotion transaction sees the committed state before writing — if no longer `WAITLISTED`, skip and select the next.

**7. RSVP at the exact event start-time boundary**
- **Workflow / state**: W3/W4 — request arrives just before start time, transaction commits just after.
- **Risk**: App server clock says "before start" but database clock says "after," or the check passes but the commit lands after the deadline.
- **What can go wrong**: B4 (lock after start) violated. RSVP recorded after it should have been locked.
- **Control**: Database clock as the single time source. Guard check `NOW() < event.startTime` inside the transaction. PostgreSQL's `NOW()` is fixed at transaction start — if the check passes, it's valid for the transaction's duration.

**8. Stale dashboard read**
- **Workflow / state**: W5 (View dashboard) — host loads while RSVPs are being submitted.
- **Risk**: Host sees counts that are already outdated.
- **What can go wrong**: No invariant violated. Dashboard is informational, not transactional.
- **Control**: Acceptable staleness. No lock needed. If live updates become a goal, reduce the window with polling or SSE — but this remains a UX concern, not a correctness concern.

**9. Out-of-order invitee actions**
- **Workflow / state**: W4 (Change RSVP) arrives before W3 (Submit RSVP) due to network retry or client bug.
- **Risk**: System tries to update a record that doesn't exist.
- **What can go wrong**: B7 (one response per invitation) and D3 (valid RSVP state) at risk if handled incorrectly.
- **Control**: Idempotent write path. Concern 2 treats first-time and change the same way: read current state (if any), compute target state, write. No separate create vs. update distinction.

**10. Invitation creation with partial delivery failure**
- **Workflow / state**: W2 (Invite people) — records created for 5 invitees, delivery fails for 2.
- **Risk**: Invitation records exist but invitees never received their link. Host doesn't know which succeeded.
- **What can go wrong**: No data invariant violated, but invitees are unreachable. Host may re-invite, hitting the unique constraint.
- **Control**: Concern separation. Record creation always commits first. Delivery is a separate, retryable step. Track delivery status independently from RSVP state if delivery is implemented.

### Controls summary

| Control type | Applied to |
|-------------|-----------|
| Row lock (`SELECT ... FOR UPDATE`) | #1, #2, #3, #4, #5, #7 |
| Row lock with skip (`FOR UPDATE SKIP LOCKED`) | #6 |
| Single transaction boundary | #5 |
| Unique constraint | #2 |
| Database clock (`NOW()`) | #7 |
| Idempotent write path | #9 |
| Acceptable staleness | #8 |
| Concern separation | #10 |

### Controls not needed

- **Optimistic locking / version check** — all contention resolved with pessimistic row locks. Optimistic locking adds retry complexity with no benefit at this scale.
- **Queue serialization** — no async workers or message queues exist. All operations are synchronous.
- **Distributed locks** — single database instance. All coordination via PostgreSQL row locks.
- **Worker retries** — no background workers in this architecture.

### Risk surfaces by type

**Stale-read risk**

| Where | Risk | Mitigation |
|-------|------|-----------|
| Dashboard counts | Host sees a count already changed by the time the page renders. | Acceptable. Dashboard is informational, not transactional. |
| Capacity check during RSVP write | Another transaction commits a new YES between this transaction's read and write. | Not acceptable. Must read under `SELECT ... FOR UPDATE` lock on the event row. |
| Invitee views RSVP status | Invitee sees `WAITLISTED` but was just promoted. | Acceptable lag. Refresh resolves it. No invariant violated. |

**Duplicate-write risk**

| Where | Risk | Mitigation |
|-------|------|-----------|
| Invitee double-submits | Two requests both try to transition from `PENDING`. | Unique constraint on (eventId, token). Second write updates or is blocked by lock. |
| Host invites same email twice | Two invitation records for the same email on the same event. | Unique constraint on (eventId, email). Second invite rejected. |

**Conflicting-update risk**

| Where | Risk | Mitigation |
|-------|------|-----------|
| Two invitees claim the last slot | Both read capacity as available, both write YES. Violates B1. | Concern 2 locks event row before reading count. One waits, sees updated count. |
| Host cancels while invitee submits | Cancel commits between RSVP's state check and write. | Both lock the event row. RSVP sees `CANCELLED` or completes before cancel acquires lock. |
| Promotion races with a new YES | Slot freed by No, but concurrent YES claims it first. | Promotion runs in same transaction as the No change (C2). Slot is never visibly open. |

**Unclear mutation authority**

| Entity | Question | Current position |
|--------|----------|------------------|
| Invitation RSVP state | Can the host change an invitee's RSVP? | No (A2). Only the token holder can. |
| Invitation RSVP state | Can the system change it outside promotion? | No. Only S1 mutates without invitee action. |
| Event state | Can the system auto-close or auto-cancel? | No. Only the host closes/cancels. Time-lock is a runtime guard, not a state change. |
| Invitation record | Can the host revoke an invitation? | Not addressed in the brief. Open question. |

---

## 10 — Scalability and Multi-Tenancy Notes

### Growth axes

| Axis | What grows | Current scale assumption |
|------|-----------|------------------------|
| Events | Number of events in the system | Low (single-digit to tens) |
| Invitations per event | Number of invitees on a single event | Low to moderate (dozens to low hundreds) |
| Concurrent RSVP writes | Simultaneous submissions on the same event | Low (single-digit concurrent at peak) |
| Dashboard reads | Host polling frequency × number of active events | Low (one host per event, manual refresh or short polling) |

### Likely first bottlenecks

**1. Event row lock serializes all RSVP writes for one event**
- Every RSVP write acquires `SELECT ... FOR UPDATE` on the event row. All concurrent RSVPs for the same event are serialized — one at a time.
- Breaks at ~100+ concurrent RSVP submissions on a single event. Lock wait times grow linearly. Requests start timing out.

**2. Derived count query on every RSVP write**
- `COUNT(WHERE state = YES AND eventId = ?)` runs inside every RSVP transaction while holding the event lock.
- Breaks at ~1000+ invitations per event. The count query scans more rows, extending lock hold time, compounding bottleneck #1.

**3. Single connection pool shared across all events**
- All events share one HikariCP connection pool (default ~10 connections). If one event's RSVP writes hold connections waiting on locks, other events' requests queue behind them.
- Breaks at ~50+ concurrent events with active writes.

**4. Dashboard polling under many active events**
- Each active host generates periodic GET requests. Read load scales linearly with active events × poll frequency.
- Breaks at ~100+ active events polling every second.

### Current sufficiency

| Concern | Current approach | Why it's sufficient |
|---------|-----------------|-------------------|
| Concurrency control | Pessimistic row locks | Serialization cost negligible at low concurrency. Correctness guaranteed. |
| Confirmed count | Derived via COUNT query | Rows per event in the dozens. Query cost trivial. |
| Connection pool | Default HikariCP settings | Single-digit concurrent events don't stress the pool. |
| Dashboard freshness | Polling or manual refresh | One host per event. Latency tolerance high. |

### Future redesign triggers

| Trigger | Required change |
|---------|----------------|
| >100 concurrent RSVP writes on one event | Atomic counter update replacing lock-read-write cycle |
| >1000 invitations per event | Cached counter column on event row (complicates D5 invariant) |
| >50 concurrent events with active writes | Connection pool tuning, or move to async I/O (constrained out by Spring MVC) |
| >100 active events polling every second | Push mechanism (SSE/WebSocket) or response caching |

### Tenant / noisy-neighbor notes

There is no tenant model — events are independent but share all infrastructure:

- **Shared database resources** — all events share one PostgreSQL instance, one schema, one connection pool. A burst of RSVPs on Event A holds connections and row locks that delay unrelated queries on Event B. Mitigation if needed: statement-level timeouts (`SET LOCAL statement_timeout`) to prevent one event's lock waits from blocking the pool indefinitely.
- **No per-event resource limits** — no cap on invitations per event. A single event with thousands of invitations would dominate count queries, lock hold times, and dashboard read cost. Note: `maxCapacity` limits attendees, not invitations. Mitigation if needed: application-level limit on invitations per event (simple validation in Concern 1).
- **Cross-event data isolation** — covered by invariants T1 and T2. Enforced by `WHERE event_id = ?` on every query. No architectural concern — correctness discipline only.

---

## 11 — Risks and Failure Notes

### Correctness risks

**R1 — ~~Promotion ordering is undefined~~ Resolved**
- **Risk**: ~~Waitlist promotion (S1) has no committed ordering rule.~~
- **Resolution**: FIFO by `waitlistedAt` timestamp. Field added to the Invitation entity. Promotion query uses `ORDER BY waitlisted_at ASC`. See assumptions and B3.

**R2 — ~~Waitlist position ambiguity on re-entry~~ Resolved**
- **Risk**: ~~A waitlisted invitee changes to `MAYBE` then back to `YES` — unclear position.~~
- **Resolution**: Re-entry resets `waitlistedAt` to now. Invitee goes to the end of the waitlist. No position preservation. See assumptions.

**R3 — Two sources of "responses blocked"**
- **Risk**: Event state (`CLOSED`/`CANCELLED`) and time lock (`NOW() >= startTime`) are independent checks. If a new write path checks one but not the other, an RSVP can slip through.
- **Failure shape**: B4 or B5/B6 violated. RSVP recorded on an event that should reject it.
- **Cause**: No single "is this event accepting RSVPs?" flag. Two conditions must both be checked, every time.
- **Note**: Mitigated by Concern 2 checking both inside the same transaction. Fragile if new write paths are added without the same discipline.

**R4 — Cancel and close are irreversible**
- **Risk**: Host accidentally cancels. No undo.
- **Failure shape**: All RSVPs freeze permanently. Host must create a new event and re-invite everyone.
- **Cause**: State machine has no backward transitions by design.
- **Note**: Accepted risk. A confirmation step in the UI could mitigate, but that's a UX decision.

### Dependency risks

**R5 — Invitation delivery depends on a deferred integration**
- **Risk**: If delivery uses WASender or email, the system gains an external dependency that can fail, rate-limit, or partially succeed.
- **Failure shape**: Invitees don't receive their links. Host doesn't know who was reached.
- **Cause**: Delivery mechanism deferred (see section 07 resolved decisions and section 12 alternatives).
- **Note**: Architecture separates record creation from delivery, so a delivery failure won't corrupt data. Current design: invite flow returns links to the host; host shares them manually. If automated delivery is added later, it needs retry logic, a delivery status column, and a host-visible "not delivered" indicator.

**R6 — PostgreSQL is the single point of failure**
- **Risk**: Single database instance, no replica. If PostgreSQL goes down, the entire system is unavailable.
- **Failure shape**: Total outage for all events. No reads, no writes, no dashboard.
- **Cause**: Single-instance architecture with no failover.
- **Note**: Accepted at current scope (local, educational). Production would require a replica or managed database with automated failover.

### Operational risks

**R7 — Hibernate `ddl-auto: update` can't handle destructive schema changes**
- **Risk**: Column drops, renames, or type changes won't auto-apply. Old columns silently persist.
- **Failure shape**: Schema drift between entity definitions and actual database. Bugs from stale columns or data.
- **Cause**: `update` mode only adds — it never removes or alters.
- **Note**: Acceptable for initial development. If the schema changes significantly, a manual migration or database reset is needed.

**R8 — No monitoring or alerting**
- **Risk**: Lock wait times, connection pool exhaustion, and slow queries are invisible.
- **Failure shape**: Bottlenecks from section 10 cause user-facing failures with no warning.
- **Cause**: No metrics, no health checks, no slow query logging configured.
- **Note**: Acceptable for educational scope. Production would need connection pool metrics, slow query logging, and transaction duration monitoring.

### Assumption failures

**R9 — "Maybe does not consume a capacity slot" may be wrong**
- **Risk**: If the product intends `MAYBE` to hold a tentative slot, the entire capacity model changes.
- **Failure shape**: Capacity logic, waitlist triggering, and promotion rules all need a second path. Concern 2's transaction logic expands significantly.
- **Cause**: Brief only mentions "Yes" RSVPs hitting the waitlist — but doesn't explicitly exclude Maybe.
- **Note**: Working assumption. Must be validated before implementation.

**R10 — "Close blocks all changes" may be too aggressive**
- **Risk**: The product may intend that closing stops new RSVPs but still allows existing invitees to change their response.
- **Failure shape**: Concern 2 would need to distinguish "new RSVP" from "change to existing RSVP" and apply different rules for `CLOSED` events.
- **Cause**: Brief says "close it to further responses" — ambiguous whether "responses" means new only or all changes.
- **Note**: Working assumption. Needs clarification.

**R11 — "Invitees are anonymous" breaks if the host needs to revoke or contact**
- **Risk**: If the host needs to revoke an invitation, resend a link, or see who hasn't responded, the system needs invitee identity beyond the token.
- **Failure shape**: Scope creep — invitation management endpoints, delivery status tracking, and revocation logic are all unplanned.
- **Cause**: Brief doesn't mention revoke or resend. Current model stores email but doesn't expose management actions.
- **Note**: Partially addressed (email in entity model). Revoke and resend remain open questions.

---

## 12 — Alternatives and Tradeoffs

### Alternatives considered

**Alternative D — Host identification: session-based login**

Host creates an account (email + password or OAuth). Session cookie authenticates all host requests.

- **Advantage**: Standard auth model. Host identity is strong — survives link loss, prevents impersonation.
- **Disadvantage**: Requires user account infrastructure (registration, password hashing or OAuth, session store). Contradicts the "no user accounts" non-goal. Significantly more scope.
- **Why not chosen**: Disproportionate infrastructure for a single-role, single-device use case. The educational scope doesn't justify it.

**Alternative E — Host identification: host token in URL (chosen)**

Event creation returns a unique host token. The host bookmarks or stores the dashboard URL containing the token. All host endpoints require this token.

- **Advantage**: Zero infrastructure. Same stateless model as invitee tokens. No accounts, no sessions, no cookies. Fully consistent with the rest of the design.
- **Disadvantage**: Whoever has the link controls the event (same as F6). Token loss = host lockout. No recovery mechanism.
- **Why chosen**: Simplest option that satisfies A1 without contradicting the "no user accounts" non-goal. The link-loss risk is acceptable in an educational, single-device context.

**Alternative F — Host identification: event-scoped passphrase**

Host sets a passphrase during event creation. Host actions require the passphrase (sent as a header or in the request body).

- **Advantage**: Host can memorize the secret. No URL token to lose.
- **Disadvantage**: Passphrase must be validated on every request (hashing needed). Weak passphrases are guessable. UX friction on every dashboard visit. More complex than a token.
- **Why not chosen**: Adds auth complexity without solving the core problem better than a token. The memorability benefit is marginal for a local educational tool.

**Alternative G — Invitation delivery: email via SMTP or third-party API**

Backend sends invitation emails directly (SMTP or a service like SendGrid).

- **Advantage**: Invitees receive their link automatically. No manual sharing.
- **Disadvantage**: Requires SMTP config or API key. Deliverability issues (spam filters, rate limits). Partial failure handling needed. Delivery status tracking adds scope.
- **Why deferred**: Not essential for the core RSVP flow. Record creation and link generation work without it. Can be added behind a feature flag later.

**Alternative H — Invitation delivery: WASender (WhatsApp)**

Backend sends invitation links via WhatsApp using the WASender API (config already present in `application.yml`).

- **Advantage**: High open rates. Config already scaffolded.
- **Disadvantage**: External API dependency. Rate limits. Requires active WhatsApp session. Partial failure handling needed. WASender API reliability is unknown.
- **Why deferred**: Same reasoning as Alternative G. The config exists but the integration is unvalidated. Can be enabled behind a feature flag if needed.

**Alternative I — Invitation delivery: manual link copy (chosen for now)**

Invite flow creates records, generates tokens, and returns the invitation links to the host. Host copies and shares them manually (paste into chat, email client, etc.).

- **Advantage**: Zero external dependencies. No delivery failures. No retry logic. Fully within the host's control.
- **Disadvantage**: Manual effort. Host must share each link individually. No tracking of whether the invitee received it.
- **Why chosen**: Simplest option that unblocks the invite workflow. Delivery can be layered on later without changing the data model or core flow.

**Alternative A — Atomic counter column**

Replace the lock-read-count-write cycle with a single atomic SQL update: increment a `confirmed_count` column on the event row with a `WHERE confirmed_count < max_capacity` guard. If 0 rows affected → full → waitlist. No explicit row lock, no `COUNT` query.

- **Advantage**: Eliminates bottleneck #1 (lock serialization) and #2 (count scan). Higher throughput under concurrent RSVP bursts.
- **Disadvantage**: Introduces a second source of truth for confirmed count. The counter must be maintained on every state transition (confirm, un-confirm, promotion). If it drifts, capacity enforcement silently breaks. Needs reconciliation tooling.
- **Why not chosen**: Current scale doesn't need the throughput. The drift risk adds operational burden that isn't justified yet. Cleanest upgrade path if needed later — can be adopted without changing the overall architecture.

**Alternative B — Optimistic locking with retry**

Replace pessimistic row locks with a version column on the event row. Each write reads the version, computes the decision, writes with `WHERE version = ?`. If 0 rows updated → conflict → retry from scratch.

- **Advantage**: No blocking. Under moderate contention, total throughput can be higher than with pessimistic locks.
- **Disadvantage**: Every write path needs retry logic. The RSVP change + conditional promotion path is multi-step — wrapping it in retries creates nested retry concerns and edge cases (retry budget, infinite loops under constant contention). Harder to prove correct. Under high contention, retry storms can cause more total work than serialized locks.
- **Why not chosen**: The write paths are too complex for safe retries. Pessimistic locking is simpler to prove correct and sufficient at current scale.

**Alternative C — Event-sourced RSVP log**

Instead of mutable `rsvpState` on the invitation record, append immutable events to a log. Current state is derived by replaying the log (latest entry per token wins).

- **Advantage**: Full audit trail. Every RSVP change is preserved. Easy to answer "what did this invitee do and when?" Enables undo and temporal queries.
- **Disadvantage**: Every read must derive state from the log — needs materialized views or on-the-fly replay. Capacity checking becomes a derivation problem. Log grows unboundedly, needs compaction. Significantly more infrastructure.
- **Why not chosen**: Audit trails, undo, and temporal queries are not in the brief. The complexity is not justified by current requirements. If RSVP history is needed later, a separate audit log alongside mutable state is simpler than building the whole system on event sourcing.

### Tradeoffs in the chosen design

- **Correctness over throughput** — pessimistic row locks serialize RSVP writes per event. Guarantees invariants but limits concurrent throughput. Acceptable at current scale; becomes the first bottleneck under growth.
- **Simplicity over auditability** — mutable RSVP state overwrites history. No record of what an invitee previously responded. Avoids log management complexity but loses temporal insight.
- **Derived count over cached count** — `COUNT(WHERE state = YES)` on every read and write. No drift possible, but slower under large invitation sets. Trades query cost for consistency guarantee.
- **Synchronous promotion over async** — promotion runs inside the triggering RSVP transaction. No queue, no worker, no retry. Simpler, but the RSVP response time includes promotion overhead.
- **Runtime time-lock over stored state** — no background job flips event state at start time. Every write checks the clock. Simpler operationally, but "is this event locked?" has no single stored answer — it's always computed.
- **No delivery integration over partial delivery** — invitation records are always created; delivery is deferred. Avoids partial-failure complexity but means invitees may not receive their links automatically.

---

## 13 — Rollout / Migration Notes

### Release sequencing

Greenfield feature on an empty scaffold. Internal dependencies dictate build order:

1. **Event + Invitation data model** — Hibernate entities create the tables on first startup. Foundation for everything else. Includes `hostToken` on Event and `waitlistedAt` on Invitation.
2. **Host write paths** — event creation (returns host token), invite (record only, no delivery), close, cancel. Host token model is resolved (see Alternative E). Can be tested via API before any frontend exists.
3. **RSVP write path (Concern 2)** — submit, change, capacity enforcement, waitlist, promotion, time-lock. Highest-risk phase. Build and test in isolation before connecting to the frontend.
4. **Read paths and dashboard (Concern 3)** — aggregation, invitee status lookup. Low risk, read-only.
5. **Frontend** — Host UI first (to create test data), Invitee UI second.
6. **(Optional) Invitation delivery** — deferred, not blocked. Behind `delivery.enabled` feature flag. Can be added independently without changing the data model or core RSVP flow. See Alternatives G, H, I.

### Backward compatibility

- Not applicable — no prior version, no existing users.
- **Schema changes during development**: `ddl-auto: update` handles additive changes. Renamed or removed columns require a manual database reset (`DROP SCHEMA hero CASCADE; CREATE SCHEMA hero;`).
- **API contract**: No formal versioning. Frontend and backend change together in the same pass.

### Migration needs

- **Initial schema**: Auto-created by Hibernate. Only prerequisite is the manual `CREATE DATABASE hero; CREATE SCHEMA hero;` from the README.
- **Seed data**: None. The system starts empty.
- **Data migration**: None. Destructive schema changes during development → reset the database.

### Feature flags

- None planned for the core feature.
- **Invitation delivery** should be behind a config switch (e.g., `delivery.enabled=false` in `application.yml`). If delivery is not implemented or the API key is missing, the invite flow creates records and returns links without sending them.

### Rollback concerns

- **Database state is the risk, not code** — reverting code doesn't remove tables or columns Hibernate already created. Stale schema artifacts remain until manually cleaned up.
- **No destructive operations in the happy path** — cancel and close are state changes, not deletions. A code rollback won't leave data unrecoverable.
- **RSVP write path bugs** — could corrupt state (capacity exceeded, double promotion). Recovery: manual SQL fix + reconciliation query to verify confirmed counts match `COUNT(WHERE state = YES)`.

### Operationally sensitive moments

- **First startup with entities** — Hibernate creates all tables at once. Entity definition errors (bad types, missing annotations) prevent startup. Verify entities before building business logic on top.
- **Unique constraint on (eventId, email)** — if test data with duplicate emails already exists, the constraint fails to apply. Add constraints early (Phase 1), before test data accumulates.
- **Switching delivery on** — first real call to an external API can fail (bad keys, rate limits, network). Test with a single invitation before bulk-sending.