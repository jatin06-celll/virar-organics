# Virar Organics — Server Progress Log

## DONE SO FAR
- **PART B1 – Server skeleton**:
  - Initialized `/server` with Node 20 ES modules (`"type": "module"`), `package.json`, `.env.example`, and `.gitignore`.
  - Added `src/config/env.js` to load `dotenv` and validate all required environment variables with `zod` at startup.
  - Added `src/utils/AppError.js` for structured operational errors matching `docs/API_CONTRACT.md`.
  - Added `src/middleware/asyncHandler.js`, `src/middleware/notFound.js`, `src/middleware/errorHandler.js`, `src/middleware/validate.js`, and `src/middleware/rateLimiters.js` (`generalLimiter` 300/15m and `strictLimiter` 10/15m).
  - Created `src/routes/index.js` with `GET /api/health` -> `{ status: 'ok' }`.
  - Created `src/app.js` (trust proxy, helmet, CORS, morgan, Stripe webhook raw-body mount point before `express.json({ limit: '100kb' })`, rate limiter, routes, 404, error handler) and `src/server.js` (listens on `env.PORT` with graceful `SIGTERM`/`SIGINT` shutdown).
  - Added `npm test` (`node --test --test-concurrency=1 tests/`) and `tests/b1.test.js` covering all 13 B1 verification checks.
- **PART B2 – Database schema (Prisma + Supabase PostgreSQL)**:
  - Created `prisma/schema.prisma` with `User`, `Category`, `Product`, `Order`, `OrderItem`, `Lead`, `LeadNote`, `ProcessedWebhookEvent`, and contract enums (`Role`, `OrderStatus`, `PaymentMethod`, `LeadStatus`).
  - Generated `prisma/migrations/20261128082618_init/migration.sql`, added DB-level `CHECK` constraints (`Product.stock >= 0`, `Product.pricePaise > 0`, `OrderItem.qty > 0`, `Lead.quantity > 0`, `Order.totalPaise >= 0`) and `ENABLE ROW LEVEL SECURITY` on all 8 tables, and applied it to Supabase.
  - Exported the Prisma Client singleton in `src/config/prisma.js`.
  - Documented the schema and constraint rationale in `docs/DB_SCHEMA.md`.
  - Added `tests/b2.test.js` verifying schema columns, CHECK constraints, unique constraints, Restrict/Cascade FKs, RLS on every table, and pooler connectivity.
- **PART B3 – Auth and role-based access control**:
  - Created `src/services/auth.service.js`, `src/controllers/auth.controller.js`, and `src/routes/auth.routes.js` (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`) with `strictLimiter`, lowercase email normalization, `bcryptjs` cost 10, 72-byte password cap, constant-time dummy-hash login comparison, `P2002` race handling -> `409 EMAIL_TAKEN`, and `{ sub }` HS256 JWTs.
  - Created `src/middleware/requireAuth.js` (verifies Bearer JWT and loads user from DB on every request so role/active changes apply immediately) and `src/middleware/requireRole.js` (`403 FORBIDDEN`).
  - Mounted dev/test-only guard routes (`GET /api/_test/admin`, `/api/_test/sales`, `/api/_test/customer`) when `NODE_ENV !== 'production'`.
  - Added `tests/b3.test.js` (12 passing tests).
- **PART B4 – Public catalogue and Bulk Order Enquiry**:
  - Created `src/services/catalog.service.js`, `src/controllers/catalog.controller.js`, and `src/routes/catalog.routes.js` (`GET /api/categories`, `GET /api/products` with active-only filter, case-insensitive search, category filter, `ids` up to 50, `pageSize` clamp `1..50`, and `GET /api/products/:id` returning `404` on missing/malformed/inactive).
  - Created `src/services/leads.service.js`, `src/controllers/leads.controller.js`, and `src/routes/leads.routes.js` (`POST /api/leads` with `strictLimiter`, Indian phone normalization, control-char stripping, active `productId` check + `productName` snapshot, and silent `201` honeypot `website` handling).
  - Added `tests/b4.test.js` (13 passing tests).
- **PART B5 – Orders, checkout and stock-safety**:
  - Created `src/services/order.service.js`, `src/controllers/order.controller.js`, and `src/routes/order.routes.js` (`POST /api/orders`, `GET /api/orders/my`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`) restricted to `CUSTOMER`.
  - Implemented `createOrder` with duplicate-item merging, `productId`-sorted lock ordering, atomic conditional stock decrements (`isActive: true, stock: { gte: qty }`), full transaction rollback + `409 OUT_OF_STOCK` with post-rollback available counts, DB-authoritative pricing, and `(userId, idempotencyKey)` deduplication (including `P2002` race handling -> `200`).
  - Implemented shared `cancelOrder(orderId, { reason })` guarded by `stockReturned: false` so stock is returned at most once, setting `refundRequired: true` if a paid `ONLINE` order is cancelled.
  - Added `tests/b5.test.js` (12 passing tests covering happy path, rollback, idempotency races, 10/20 parallel concurrency & deadlock safety, RBAC/ownership, and double-cancel).
- **PART B6 – Stripe Checkout and webhook idempotency**:
  - Created `src/config/stripe.js`, `src/services/payment.service.js` (`createCheckoutSessionForOrder`, `retryOrderPayment`, idempotent `markOrderPaid` with amount-mismatch & late-payment re-reserve via savepoint), and `src/controllers/webhook.controller.js` (`POST /api/webhooks/stripe`).
  - Mounted `POST /api/webhooks/stripe` in `src/app.js` BEFORE `express.json()` using `express.raw({ type: 'application/json' })` and wrapped `ProcessedWebhookEvent.create` + `markOrderPaid`/`cancelOrderWithTx` in a single `prisma.$transaction`.
  - Updated `POST /api/orders` (`ONLINE` creates Checkout Session after commit, or cancels + `502` on Stripe failure) and added `POST /api/orders/:id/pay` (409 `ORDER_EXPIRED` when past `expiresAt`).
  - Created `src/jobs/expireOrders.js` (runs every 60s from `src/server.js`, last-chance `sessions.retrieve` check before cancelling) and `scripts/simulate-webhook.js`.
  - Added `tests/b6.test.js` (11 test blocks covering all 13 B6 scenarios with Stripe mocked).
- **PART B7 – Admin APIs (products, categories, orders, dashboard)**:
  - Created `src/utils/istDate.js` (`istDayRange`, `istMonthRange`, `todayIstDateString` using fixed UTC+05:30).
  - Created `src/services/admin.service.js`, `src/controllers/admin.controller.js`, and `src/routes/admin.routes.js` guarded by `requireAuth` + `requireRole('ADMIN')`.
  - Implemented admin product CRUD (with `.strict()` rejecting `stock` on `PATCH`, soft delete, and atomic parameterised `$executeRaw` stock delta), case-insensitive category CRUD (with product-in-use `409` delete guard), admin order list/detail/status transitions (COD-only `PENDING -> PAID`, optimistic concurrency `409 CONFLICT`, shared `cancelOrder`), IST dashboard (`ordersToday`, `revenueThisMonthPaise`, `newLeads`), and `POST /api/admin/users` (fixed `SALES` role).
  - Added `tests/b7.test.js` (7 test blocks covering all B7 & `istDate` scenarios).
- **PART B8 – Mini CRM for leads**:
  - Extended `src/services/leads.service.js`, `src/controllers/leads.controller.js`, and `src/routes/leads.routes.js` with `GET /api/leads`, `GET /api/leads/today`, `GET /api/leads/:id`, `PATCH /api/leads/:id`, and `POST /api/leads/:id/notes` guarded by `requireAuth` + `requireRole('ADMIN', 'SALES')`.
  - Implemented IST `today`/`overdue` grouping via `todayIstDateString()` (excluding `CONVERTED` and `LOST`), real calendar-date & non-past validation on `followUpDate`, and transactional system notes on status/follow-up changes.
  - Added `tests/b8.test.js` (8 test blocks covering RBAC, IST midnight boundary, validation, transactional notes, 404s, and SALES isolation).
- **PART B9 – Seed data and automated proof scripts**:
  - Created idempotent `prisma/seed.js` (`npm run db:seed`) with production `--force` guard, 3 demo accounts (`ADMIN`, `SALES`, `CUSTOMER`), 4 categories, 14 realistic organic products (including `stock: 1`, `stock: 0`, and `isActive: false`), 4 orders (`COD PENDING`, `ONLINE PAID`, `COD SHIPPED`, `ONLINE CANCELLED`), and 7 leads (2 due today IST, 1 overdue, 1 future) + notes.
  - Created `scripts/concurrency-test.js` (`npm run test:concurrency`) and `scripts/role-matrix-test.js` (`npm run test:roles`).
  - Added `tests/b9.test.js` (4 test blocks covering seed guard, idempotency, spec counts, login, and both proof scripts).
- **PART B10 – Production readiness and server README**:
  - Updated `src/server.js` graceful `SIGTERM`/`SIGINT` shutdown to disconnect Prisma (`await prisma.$disconnect()`) after closing the HTTP server.
  - Updated `package.json` `start` script to `prisma migrate deploy && node src/server.js`.
  - Created `server/README.md` documenting tech stack, local setup, Render settings (`Root Directory: server`, `Build Command: npm install && npx prisma generate`, `Start Command: npm start`), env table, DB tables, access matrix, plain-English interview explanations for Problem 1 and Problem 2, and assumptions.
  - Added `tests/b10.test.js` (4 test blocks verifying production `/api/_test/*` 404, strict `CLIENT_URL` CORS, hidden stack traces, zero leaked secrets in logs, `SIGTERM` shutdown, `start` script, and `server/README.md` sections).

## CURRENT STATE
- All 10 backend parts (**B1 through B10**) are complete, documented, and passing (`npm test`, `npm run test:concurrency`, `npm run test:roles`).
- Ready for Render deployment and frontend integration.

## LOCKED - DO NOT CHANGE
- Stack: PERN + PostgreSQL on Supabase (plain DB only, no Supabase Auth/SDK) + Prisma.
- Single source of truth: `docs/API_CONTRACT.md` (no invented endpoints, fields, or enum values).
- Money: always integer paise; `'today'` and `'this month'` mean IST.
- Roles: `CUSTOMER`, `ADMIN`, `SALES` (enforced on server; no token -> 401, wrong role -> 403, someone else's order -> 404).
- Order transitions: `PENDING -> PAID` (COD only) / `CANCELLED`, `PAID -> SHIPPED` / `CANCELLED`, `SHIPPED -> DELIVERED` / `CANCELLED`.
- Stock changes: only by one atomic conditional update inside a transaction (`stock >= qty`).
- Webhook: Stripe webhook marks orders paid through one idempotent function; mounted before `express.json()` for raw body signature verification.
- Design tokens (frontend reference): green primary, amber accent, warm off-white, Inter font.

## ASSUMPTIONS
- `server/.env` was created locally from `.env.example` with placeholder/local values so the server can boot and pass `/api/health` tests.
- `CORS` allows requests with no `Origin` header (such as `curl`, health checks, and server-to-server requests) in addition to `CLIENT_URL` (and `http://localhost:5173` when `NODE_ENV !== 'production'`).
- Malformed JSON in `express.json()` is mapped to `400 VALIDATION_ERROR` with `{ message: 'Malformed JSON in request body', code: 'VALIDATION_ERROR' }`.

## KNOWN GAPS AND TODO
- Frontend (`/client`) integration and Render/Vercel deployment.

## BUGS FIXED
- `src/middleware/errorHandler.js`: Added `413` JSON handling for `entity.too.large` payloads (>100kb), which previously fell through to `500 INTERNAL_ERROR`.
- `src/app.js`: Changed CORS unknown-origin handling from `callback(new Error(...))` (which caused a `500`) to `callback(null, false)` so `Access-Control-Allow-Origin` is omitted cleanly.
