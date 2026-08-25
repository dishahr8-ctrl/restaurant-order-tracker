# Restaurant Order Tracker — Architecture & Design Plan

*Phase 1 output — design only, no implementation code.*

---

## 1. Recommended Project Architecture

```
                        ┌─────────────────────┐
                        │   React Frontend     │
                        │ (Orders list, create,│
                        │  status update UI)   │
                        └──────────┬───────────┘
                                   │ HTTPS / REST (JWT in header)
                                   ▼
                        ┌─────────────────────┐
                        │  Express API Layer   │
                        │  - Auth middleware    │
                        │  - Validation layer   │
                        │  - Rate limiter       │
                        └──────────┬───────────┘
                     ┌─────────────┼──────────────┐
                     ▼             ▼              ▼
            ┌────────────┐  ┌────────────┐  ┌────────────┐
            │   Redis     │  │ PostgreSQL │  │  MongoDB   │
            │ - cache     │  │ - orders   │  │ - audit /  │
            │ - lock      │  │ - users    │  │   activity │
            │ - rate-limit│  │ - txn/lock │  │   logs     │
            └────────────┘  └────────────┘  └────────────┘
```

**Why this shape:**
- **PostgreSQL is the single source of truth for order state.** All status transitions happen through a Postgres transaction — this is the only place concurrency-correctness needs to be bulletproof.
- **MongoDB never participates in the concurrency decision.** It's a write-heavy, fire-and-forget audit trail (every status change, every attempted change, who did it, when). If Mongo is briefly unavailable, order status updates should still succeed — logging failure shouldn't block a kitchen order.
- **Redis serves three distinct purposes** (detailed in §5) — none of which is "the concurrency lock." Postgres row-level locking is the actual concurrency mechanism (per the assignment guidance: "row-level SELECT ... FOR UPDATE inside a transaction" is exactly this kind of problem). Redis is for performance and abuse-prevention, not correctness — using Redis as a distributed lock instead of Postgres would add a second source of truth and is unnecessary here since Postgres already gives you row-level locking within a single DB.

---

## 2. Folder Structure

```
restaurant-order-tracker/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js              # loads & validates env vars
│   │   │   ├── postgres.js         # pg pool
│   │   │   ├── mongo.js            # mongoose/mongo client
│   │   │   └── redis.js            # redis client
│   │   ├── middleware/
│   │   │   ├── auth.js             # JWT verify
│   │   │   ├── validate.js         # request validation wrapper
│   │   │   ├── rateLimiter.js
│   │   │   └── errorHandler.js     # central error -> HTTP mapping
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── auth.controller.js
│   │   │   │   ├── auth.service.js
│   │   │   │   └── auth.routes.js
│   │   │   └── orders/
│   │   │       ├── orders.controller.js
│   │   │       ├── orders.service.js   # transition logic, locking
│   │   │       ├── orders.repository.js # raw SQL / query builder
│   │   │       ├── orders.validation.js
│   │   │       └── orders.routes.js
│   │   ├── logs/
│   │   │   ├── auditLog.model.js   # Mongo schema
│   │   │   └── auditLog.service.js
│   │   ├── db/
│   │   │   └── migrations/         # SQL migration files
│   │   ├── app.js                  # express app assembly
│   │   └── server.js               # entrypoint
│   ├── .env.example
│   ├── package.json
│   └── README.md
├── frontend/
│   ├── src/
│   │   ├── api/                    # axios/fetch client, JWT attach
│   │   ├── components/
│   │   │   ├── OrderList.jsx
│   │   │   ├── OrderCard.jsx
│   │   │   ├── CreateOrderForm.jsx
│   │   │   └── StatusBadge.jsx
│   │   ├── pages/
│   │   │   └── Dashboard.jsx
│   │   ├── hooks/
│   │   │   └── useOrders.js
│   │   └── App.jsx
│   └── package.json
├── docker-compose.yml              # postgres, redis, mongo (optional bonus)
├── design-doc.md / .pdf
└── README.md
```

Rationale: one `modules/orders` folder keeps controller → service → repository layered so the **transition + locking logic lives in exactly one place** (`orders.service.js`), which matters a lot for a system being graded on concurrency correctness — you want a single, auditable function that owns the state machine.

---

## 3. PostgreSQL Tables

**`users`**
| column | type | notes |
|---|---|---|
| id | UUID / SERIAL PK | |
| name | text | |
| email | text UNIQUE | |
| password_hash | text | bcrypt |
| role | text | e.g. `staff`, `admin` — optional but easy win |
| created_at | timestamptz | |

**`orders`**
| column | type | notes |
|---|---|---|
| id | SERIAL / UUID PK | |
| order_number | text/int UNIQUE | human-facing (e.g. #58) |
| item_summary | text | or normalize into `order_items` if time allows |
| status | text or enum | `preparing` \| `ready` \| `completed` |
| version | integer, default 1 | **optimistic-lock guard**, incremented on every transition |
| created_by | UUID FK → users.id | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

Indexes:
- `idx_orders_status` on `status` — the "view all orders" / filter-by-status read path.
- `idx_orders_created_at` on `created_at` — for pagination ordering.
- Unique index on `order_number`.

Why a `status` column with a CHECK constraint (or Postgres `ENUM` type) rather than a separate status table: the flow is fixed and small (3 states), so a constrained column is simpler than a lookup table and lets you enforce "no invalid value" at the DB level as a second line of defense beneath the application-level transition check.

Optional (nice-to-have, not required): `order_status_history` table in Postgres for a queryable transactional history, separate from Mongo's free-form audit log — only add this if time permits, since Mongo already covers "audit trail."

---

## 4. MongoDB Collections

**`activity_logs`**
```
{
  _id,
  orderId,           // reference to Postgres orders.id (no FK, just a value)
  orderNumber,
  actorId,           // who performed the action
  actorName,
  action,            // "STATUS_CHANGE_ATTEMPT" | "STATUS_CHANGE_SUCCESS" | "STATUS_CHANGE_REJECTED"
  fromStatus,
  toStatus,
  reason,            // populated when rejected, e.g. "stale version" / "invalid transition"
  timestamp,
  metadata: { ip, userAgent }  // optional
}
```

This is the collection that makes the concurrency story *demonstrable* in the video walkthrough: when two staff race to update the same order, you log **both attempts**, including the one that got rejected and why. That's a write-heavy, unstructured, no-strict-relations use case — exactly what the guidelines ask Mongo for.

A second collection, `order_creation_logs` or a generic `system_events`, is optional if you want extra breadth, but one well-used collection is enough to satisfy the requirement — don't force a second collection just to have one.

---

## 5. Redis Usage (three distinct, real purposes)

1. **Cache — `GET /orders` (list endpoint).**
   Key: `orders:list:{status}:{page}` (or a single `orders:list:all` cache invalidated on any write). Cache the serialized page for a short TTL (e.g. 5–10s) since order status changes frequently and staleness matters here — short TTL plus explicit invalidation on every successful status change/creation.
   *This is the "1–2 frequently-read endpoints" requirement.*

2. **Cache — `GET /orders/:id`** (single order detail, if you build this endpoint). Same invalidate-on-write pattern.

3. **Rate limiting — on the status-update endpoint** (`PATCH /orders/:id/status`), since that's the write endpoint under contention. Use a Redis-backed sliding-window or fixed-window counter per user/IP (e.g. `rl:{userId}:{route}`) to satisfy "rate limiting on at least one write endpoint" and to plausibly explain *why* — it's the endpoint most exposed to double-tap / accidental rapid re-submission from staff devices.

**Explicitly not used for:** the actual concurrency-safety guarantee on order transitions. That's Postgres's job (§7). Keeping this boundary clean is worth stating explicitly in the design doc, since it shows you understand *which* tool solves *which* problem rather than reaching for a distributed lock reflexively.

---

## 6. API Endpoints

| Method | Path | Purpose | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | create staff user | bcrypt hash |
| POST | `/api/auth/login` | issue JWT | |
| POST | `/api/orders` | create order | validated body, starts at `preparing` |
| GET | `/api/orders` | list orders, paginated | `?status=&page=&limit=`, Redis-cached |
| GET | `/api/orders/:id` | single order detail | Redis-cached (optional) |
| PATCH | `/api/orders/:id/status` | transition status | the critical concurrency endpoint; rate-limited |

Response conventions to define up front (goes in design doc's API contract):
- Success: `2xx` + `{ data: {...} }`
- Validation error: `400` + `{ error: { code, message, fields? } }`
- Auth failure: `401` / `403`
- Not found: `404`
- **Conflict (stale/invalid transition): `409`** + `{ error: { code: "INVALID_TRANSITION" | "STALE_VERSION", message, currentStatus } }` — this is the status code that matters most for the grading criteria; it's the one the video walkthrough will highlight.
- Server/DB errors: `500`, never a raw stack trace.

---

## 7. Exact Concurrency Strategy

**Mechanism: Postgres row-level locking + explicit transition validation, inside a single transaction.**

Flow for `PATCH /orders/:id/status`:

1. Begin a Postgres transaction.
2. `SELECT status, version FROM orders WHERE id = $1 FOR UPDATE` — this acquires a row-level lock. If another request is mid-transaction on the same row, this second request **blocks** here until the first commits or rolls back (it does not silently read stale data).
3. Once the lock is acquired, validate the transition **in application code** against a fixed allowed-transitions map:
   ```
   preparing → ready
   ready → completed
   ```
   Anything else (same status twice, ready→preparing, preparing→completed, completed→anything) is rejected.
4. If valid: `UPDATE orders SET status = $new, version = version + 1, updated_at = now() WHERE id = $1`, commit.
5. If invalid: rollback, return `409` with the current authoritative status so the client can reconcile its UI immediately.
6. Either way, write an entry to MongoDB `activity_logs` (attempt + outcome). This log write should not be inside the Postgres transaction and should not be able to roll back the order update — log it after commit, and don't let a Mongo failure fail the request (log-and-continue, maybe queue a retry if you have time).

**Why `SELECT ... FOR UPDATE` and not just an `UPDATE ... WHERE status = $expected`:**
Both approaches are legitimate and worth naming in the design doc — an `UPDATE ... WHERE id = $1 AND status = $expected_current` (optimistic, single-statement, check `rowCount`) is simpler and avoids holding a lock across a round trip. `SELECT FOR UPDATE` in an explicit transaction is more explicit and easier to extend if the transition logic grows more complex, and it's the mechanism the assignment guidelines name directly as an example. Recommendation: use `SELECT ... FOR UPDATE` — it maps most directly to "row-level locking" as named in the requirements, and it's easier to narrate correctly in the video walkthrough.

**Walking through the exact scenario from the assignment** (staff A marks Ready, staff B marks Completed moments later):
- Both requests hit the endpoint near-simultaneously.
- Request A acquires the row lock first (whichever reaches Postgres first — this is fine, we don't need to control which one "wins," only that the outcome is consistent).
- Request A reads status = `preparing`, validates `preparing → ready` ✅, updates, commits, releases the lock.
- Request B was blocked waiting for the lock; it now acquires it, reads the **fresh** status = `ready` (not the stale `preparing` it might have read if it had queried before A committed), and validates `ready → completed` ✅ — succeeds correctly.
- If instead B had been trying to jump straight to `completed` while A was still setting `ready`, B still reads the post-commit state and the transition map still enforces the fixed order — B cannot skip a stage no matter the timing.
- If both requests attempt the **same** transition or a race where B's intended transition becomes invalid once it sees A's committed result (e.g., both trying `ready → completed` "at once" — one wins, the second sees status is already `completed` and its own transition `completed → completed` is invalid), the second is rejected with `409` rather than silently double-applying.

The row lock is what guarantees B never reads a stale, pre-commit value of A's change — that's the "never end up in two conflicting states" guarantee, independent of which request happened to arrive first.

**One trade-off to name in the design doc:** row-level locking briefly serializes concurrent writes to the *same* order (acceptable — different orders don't block each other, so throughput across the restaurant floor is unaffected), and it does hold a DB connection for the duration of the transaction, which is worth mentioning under the 100x-scale discussion.

---

## 8. Development Order (small, testable steps)

**Day 1 — Design (no code beyond scaffolding):**
1. Write the Design Document (problem understanding, HLD diagram, schema, API contract, Redis plan, concurrency strategy, security approach, limitations) — this doc.
2. Scaffold repo structure (empty folders/files per §2), set up `docker-compose.yml` for Postgres/Redis/Mongo, write `.env.example`.

**Day 2 — Build, in this order:**
1. **DB layer first, no API yet:** write the Postgres migration for `users` and `orders`; write and manually test (via `psql` or a script) the exact `SELECT ... FOR UPDATE` transition query in isolation, including two concurrent manual transactions in separate psql sessions to *prove* the blocking behavior before wiring up Express.
2. **Auth:** register/login endpoints, bcrypt hashing, JWT issuance, auth middleware. Get this working and tested before touching orders.
3. **Order creation:** `POST /orders` with validation — get one order end-to-end (create → visible in DB).
4. **Order listing:** `GET /orders` with pagination + indexes — no Redis yet, just correct SQL.
5. **Status transition endpoint** (the core of the assignment): implement the transaction + lock + validation logic from §7. Write a quick script or use two terminal tabs / Postman runner to fire two near-simultaneous PATCH requests at the same order and confirm one succeeds, one gets a clean `409`.
6. **MongoDB audit logging:** wire up `activity_logs` writes on both success and rejection paths.
7. **Redis caching:** add caching to `GET /orders` (and `GET /orders/:id` if built), with invalidation on writes.
8. **Redis rate limiting:** add to the PATCH status endpoint.
9. **Error handling pass:** central error handler, consistent status codes/messages across every endpoint, handle DB-down / Redis-down / Mongo-down paths explicitly (Mongo failure especially must not block order updates).
10. **Frontend:** order list view with status badges (poll or manual refresh is fine — no need for websockets), create-order form, status-update buttons that only show the *valid next* action, wired to the API with JWT.
11. **README + env var documentation.**
12. **Concurrency demo run-through** for the video: fire the two-request race live, show the log entries, show the `409` response.
13. **Record video walkthrough** last, once the above is stable.

This order front-loads the one thing that's actually graded most heavily and is easiest to get subtly wrong (steps 1 and 5) before any UI work, so if time runs short on Day 2, the core concurrency requirement is already proven correct rather than being the last, rushed thing.

---

### Open questions worth deciding before Day 2 build starts
- Do you want role-based staff accounts (any authenticated staff can update any order), or is a single shared login acceptable? (Simpler is fine — the assignment doesn't ask for RBAC.)
- Optimistic (`UPDATE ... WHERE status = $expected`) vs. explicit `SELECT FOR UPDATE` — recommended above, but worth confirming you're comfortable narrating either in the video.
- Whether `order_number` is auto-generated or user-supplied at creation.
