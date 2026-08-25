# Restaurant Order Tracker

A full-stack order tracking system for a restaurant kitchen. Each order
follows a fixed flow — **Preparing → Ready → Completed** — and the system
is built to stay correct when two staff members update the same order at
nearly the same moment.

Stack: **React (Vite)** frontend · **Node.js/Express** backend ·
**PostgreSQL** (transactional core) · **MongoDB** (audit/activity log) ·
**Redis** (caching + rate limiting).

See [`restaurant-order-tracker-design-plan.md`](./restaurant-order-tracker-design-plan.md)
(if included alongside this repo) for the full architecture write-up and
concurrency strategy explanation. The short version is below.

---

## How the concurrency requirement is handled

`PATCH /api/orders/:id/status` runs inside a single PostgreSQL transaction:

1. `SELECT ... FOR UPDATE` locks the order row. A second concurrent request
   for the *same* order blocks here until the first transaction commits.
2. The locked, just-read status is checked against a fixed transition map
   (`preparing → ready → completed`, no skipping, no going backwards).
3. If valid, the row is updated (with an extra `WHERE version = $expected`
   check as a second guard) and the transaction commits.
4. If invalid — because the order already moved, or the requested jump
   skips a stage — the transaction rolls back and the API returns
   `409 Conflict` with the order's true current status.
5. Every attempt (successful or rejected) is written to MongoDB's
   `activity_logs` collection, after the Postgres transaction has settled,
   so a Mongo outage can never block an order update.

This means: whichever request reaches Postgres first wins and applies its
transition; the second request re-reads the *post-commit* state before
being validated, so it either applies correctly or is cleanly rejected —
never silently overwritten, never applied out of order.

---

## Prerequisites

- Node.js 18+
- Docker + Docker Compose (recommended — spins up Postgres/Mongo/Redis for you)
  — or your own local instances of PostgreSQL 14+, MongoDB 6+, and Redis 6+

---

## Setup

### 1. Start the databases

```bash
docker compose up -d
```

This starts PostgreSQL (`localhost:5432`), MongoDB (`localhost:27017`), and
Redis (`localhost:6379`) with sensible defaults matching `.env.example`.

If you're not using Docker, install and start each service locally and
update the connection details in `backend/.env` accordingly.

### 2. Backend

```bash
cd backend
cp .env.example .env
npm install
npm run migrate    # creates the users/orders tables, indexes, trigger
npm run dev         # starts on http://localhost:4000
```

### 3. Frontend

In a separate terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev          # starts on http://localhost:5173
```

Open `http://localhost:5173`, register a staff account, and start creating
and updating orders.

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Purpose |
|---|---|
| `PORT` | API server port (default `4000`) |
| `PG_HOST`, `PG_PORT`, `PG_USER`, `PG_PASSWORD`, `PG_DATABASE` | PostgreSQL connection |
| `MONGO_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | Signing secret for auth tokens — set a long random value, never commit a real one |
| `JWT_EXPIRES_IN` | Token lifetime (default `8h`) |
| `BCRYPT_SALT_ROUNDS` | Password hashing cost factor (default `10`) |
| `ORDERS_LIST_CACHE_TTL_SECONDS` | How long the order list is cached in Redis (default `8`) |
| `STATUS_UPDATE_RATE_WINDOW_MS`, `STATUS_UPDATE_RATE_MAX` | Rate limit window/ceiling on the status-update endpoint |

### Frontend (`frontend/.env`)

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Base URL of the backend API (default `http://localhost:4000/api`) |

---

## API overview

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | — | creates a staff account, returns JWT |
| POST | `/api/auth/login` | — | returns JWT |
| POST | `/api/orders` | ✅ | create an order (starts at `preparing`) |
| GET | `/api/orders` | ✅ | list orders, `?status=&page=&limit=`, Redis-cached |
| GET | `/api/orders/:id` | ✅ | single order |
| PATCH | `/api/orders/:id/status` | ✅ | the concurrency-critical transition endpoint; rate-limited |

Error responses always look like:
```json
{ "error": { "code": "INVALID_TRANSITION", "message": "...", "currentStatus": "ready" } }
```

---

## Project layout

```
restaurant-order-tracker/
├── backend/     Express API — see backend/src for modules/config/middleware
├── frontend/    React (Vite) kitchen board UI
└── docker-compose.yml
```

---

## Known limitations / trade-offs

- **No websockets** — the frontend polls every 4 seconds rather than
  pushing live updates. Simpler for a 2-day scope; a production version
  would use websockets or SSE so staff see updates instantly.
- **Flat order model** — a single `item_summary` text field rather than
  normalized line items, since itemization isn't part of the assignment's
  core requirement.
- **Single role tier in practice** — a `role` column exists on `users`
  but nothing currently restricts actions by role; any authenticated
  staff member can update any order, which matches how a small kitchen
  actually works.
- **Redis is not on the correctness path** — deliberately. It caches
  reads and rate-limits writes; PostgreSQL row-level locking is the only
  mechanism responsible for concurrency correctness. This keeps there
  from being two competing sources of truth.
