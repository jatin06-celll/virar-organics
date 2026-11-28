# Virar Organics — Backend API (`/server`)

Backend REST API for **Virar Organics** (online organic store, admin panel, and mini CRM for bulk order leads).

## Tech Stack
- **Runtime**: Node.js 20 (ES Modules)
- **Framework**: Express 4
- **Database**: PostgreSQL on Supabase (plain database only; no Supabase Auth or SDK)
- **ORM & Migrations**: Prisma (`@prisma/client`, `prisma`)
- **Validation & Auth**: Zod, `jsonwebtoken` (HS256), `bcryptjs`
- **Payments**: Stripe Checkout (Test mode) + Cash on Delivery (`COD`)
- **Security & Ops**: `helmet`, `cors`, `express-rate-limit`, `morgan`

---

## How to Run Locally

1. **Install dependencies**:
   ```bash
   cd server
   npm install
   ```
2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL` (Supabase transaction pooler, port `6543`, `?pgbouncer=true`), `DIRECT_URL` (Supabase session pooler, port `5432`), `JWT_SECRET` (min 32 chars), `STRIPE_SECRET_KEY` (`sk_test_...`), and `STRIPE_WEBHOOK_SECRET` (`whsec_...` from `stripe listen`).
3. **Run database migrations & seed demo data**:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. **Start the server**:
   ```bash
   npm run dev
   ```
5. **Forward Stripe webhooks locally** (in a second terminal):
   ```bash
   stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired,checkout.session.async_payment_failed --forward-to localhost:5000/api/webhooks/stripe
   ```
6. **Run tests**:
   ```bash
   npm test
   npm run test:concurrency
   npm run test:roles
   ```

---

## Render Deployment Settings

| Setting | Value |
| --- | --- |
| **Root Directory** | `server` |
| **Build Command** | `npm install && npx prisma generate` |
| **Start Command** | `npm start` (`prisma migrate deploy && node src/server.js`) |
| **Health Check Path** | `/api/health` |

Set all environment variables from the table below in the Render dashboard (`NODE_ENV=production`).

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | HTTP port (set automatically by Render) |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `DATABASE_URL` | Yes | — | Supabase transaction pooler URL (`:6543/postgres?pgbouncer=true`) |
| `DIRECT_URL` | Yes | — | Supabase direct/session pooler URL (`:5432/postgres`) for Prisma migrations |
| `JWT_SECRET` | Yes | — | HS256 signing secret (minimum 32 characters) |
| `JWT_EXPIRES_IN` | No | `7d` | JWT token lifetime |
| `CLIENT_URL` | Yes | — | Allowed frontend origin for CORS (and Stripe redirect base URL) |
| `STRIPE_SECRET_KEY` | Yes | — | Stripe secret key (`sk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | Yes | — | Stripe webhook signing secret (`whsec_...`) |
| `ORDER_EXPIRY_MINUTES` | No | `30` | Minutes before an unpaid `ONLINE` order expires (min 30 for Stripe) |

---

## Database Tables

Full column and constraint rationale is documented in [`docs/DB_SCHEMA.md`](../docs/DB_SCHEMA.md). Row Level Security (`ENABLE ROW LEVEL SECURITY`) is enabled on every table with no public policies so Supabase's `anon` Data API exposes nothing.

| Table | Purpose |
| --- | --- |
| `User` | Customers, admins, and sales staff (`email` unique lowercase, `role`, `isActive`) |
| `Category` | Product categories (`name` unique) |
| `Product` | Storefront catalog (`pricePaise > 0`, `stock >= 0`, `isActive` soft-delete) |
| `Order` | Customer orders (`COD`/`ONLINE`, flattened shipping address, `stripeSessionId`, `idempotencyKey`, `stockReturned`, `refundRequired`) |
| `OrderItem` | Line-item snapshots (`name`, `pricePaise`, `qty > 0`, `ON DELETE CASCADE` from `Order`, `RESTRICT` on `Product`) |
| `Lead` | Bulk order enquiries (`status`, IST `followUpDate`, `productName` snapshot, `quantity > 0`) |
| `LeadNote` | Staff notes and transactional system audit notes (`isSystem`) |
| `ProcessedWebhookEvent` | Processed Stripe `event.id` primary keys for webhook idempotency |

---

## Access Matrix & Role Enforcement

Every protected route runs `requireAuth` (verifies the `HS256` Bearer JWT and **reloads the user from PostgreSQL on every request** so role changes and account deactivation take effect immediately) followed by `requireRole(...)`.
- Missing/invalid/expired token or deactivated user → `401 UNAUTHORIZED`
- Wrong role → `403 FORBIDDEN`
- Accessing another customer's order → `404 NOT_FOUND`

| Endpoint Group | Guest | `CUSTOMER` | `SALES` | `ADMIN` |
| --- | --- | --- | --- | --- |
| `GET /api/health`, `/api/auth/register`, `/api/auth/login` | Allowed | Allowed | Allowed | Allowed |
| `GET /api/auth/me` | `401` | `200` | `200` | `200` |
| `GET /api/categories`, `GET /api/products*`, `POST /api/leads` | Allowed | Allowed | Allowed | Allowed |
| `POST /api/orders`, `GET /api/orders/my`, `GET/POST /api/orders/:id*` | `401` | Allowed (own only, else `404`) | `403` | `403` |
| `GET /api/leads*`, `PATCH /api/leads/:id`, `POST /api/leads/:id/notes` | `401` | `403` | Allowed | Allowed |
| `/api/admin/*` (products, categories, orders, dashboard, users) | `401` | `403` | `403` | Allowed |

---

## Problem 1: Last Item in Stock (Concurrency & Double-Click Safety)

- **The Race Condition**: Suppose 1 jar of honey is left (`stock = 1`). If two customers click "Place Order" at the exact same millisecond and the server does a normal `SELECT stock` followed by `UPDATE stock = stock - 1`, both requests can read `1`, both pass the check, and both decrement `stock`—overselling to `-1`.
- **Atomic Conditional `UPDATE`**: Inside a single `prisma.$transaction`, we never read-then-write stock. Instead we run one atomic SQL update per item: `UPDATE "Product" SET stock = stock - qty WHERE id = $1 AND isActive = true AND stock >= qty`. PostgreSQL locks the row during that `UPDATE`, so two concurrent buyers serialize: the first gets `count = 1`, and the second sees `stock = 0 < qty`, gets `count = 0`, and rolls back.
- **Transaction & Rollback**: If item 1 succeeds and item 2 is out of stock, throwing inside `prisma.$transaction` automatically rolls back item 1's decrement so nothing stays partially deducted, and the API returns `409 OUT_OF_STOCK` with true post-rollback `available` counts.
- **Sorted Locking Against Deadlocks**: Before touching any stock row, merged cart items are sorted by `productId` ascending. Whether a customer sends `[A, B]` or `[B, A]`, both transactions lock `A` then `B`, making circular lock waits (deadlocks) impossible.
- **`CHECK (stock >= 0)` Safety Net**: Even if a bug bypassed application checks, PostgreSQL itself rejects any negative `stock` write.
- **`Idempotency-Key` Against Double Clicks**: Checkout sends an `Idempotency-Key` UUID header. A unique index on `(userId, idempotencyKey)` guarantees that retries or simultaneous double-clicks return the existing order (`200`) instead of creating a duplicate order.
- **Verify it**:
  ```bash
  npm run test:concurrency
  ```

---

## Problem 2: Paid Online, Browser Closed (Webhook Idempotency & Expiry)

- **The Webhook as Single Source of Truth**: A customer can pay on Stripe Checkout and close their browser tab before redirecting back. There is no `/payments/verify` endpoint; the browser simply polls `GET /api/orders/:id`, while Stripe's server-to-server `POST /api/webhooks/stripe` marks the order `PAID`.
- **Raw Body Signature Verification**: `POST /api/webhooks/stripe` is mounted in `src/app.js` **before** `express.json()` using `express.raw({ type: 'application/json' })` so `stripe.webhooks.constructEvent` verifies the `stripe-signature` HMAC against the exact unparsed bytes.
- **Idempotent `markOrderPaid` Claim**: Inside `markOrderPaid`, the order is claimed with an atomic conditional update: `UPDATE "Order" SET status = 'PAID' WHERE stripeSessionId = $1 AND status = 'PENDING'`. Only the first caller gets `count = 1`; any later event sees `count = 0` and returns `already_processed`.
- **Event-ID Deduplication in the Same Transaction**: Inside `prisma.$transaction`, we insert `event.id` into `ProcessedWebhookEvent` **and** call `markOrderPaid`. A duplicate delivery hits `P2002` and returns `200` without changes; if `markOrderPaid` throws, the transaction rolls back the `ProcessedWebhookEvent` row too so Stripe's retry is never skipped.
- **Expiry Job with Last-Chance Check**: Every 60 seconds, `src/jobs/expireOrders.js` finds `ONLINE` `PENDING` orders past `expiresAt`. Before cancelling and returning stock, it calls `stripe.checkout.sessions.retrieve`—if Stripe says `payment_status === 'paid'`, it calls `markOrderPaid` instead.
- **Amount Mismatch & Late Payments**: If `amount_total` differs from `order.totalPaise`, the order is **not** marked `PAID` and `refundRequired` is set to `true`. If a payment arrives after an order was already `CANCELLED`, `markOrderPaid` attempts to re-reserve stock inside a `SAVEPOINT`; if stock is gone, it sets `refundRequired = true`.
- **Demo locally without a public URL**:
  ```bash
  node scripts/simulate-webhook.js <stripeSessionId> [optionalEventId]
  ```

---

## Assumptions & Known Limitations
- **No automated Stripe Refund API call**: When a paid online order is cancelled (by admin or due to amount mismatch / late payment out-of-stock), the order is flagged `refundRequired: true` for manual refund in the Stripe Dashboard.
- **Staff cannot place orders**: `ADMIN` and `SALES` accounts receive `403 FORBIDDEN` on customer checkout endpoints (`/api/orders*`).
- **COD payment confirmation**: Cash on Delivery orders start as `PENDING` and are marked `PAID` manually by an `ADMIN` upon collection.
- **Free-tier cold starts**: On Render's free tier, the first request after idle sleep may take 30–50 seconds while the container wakes.
