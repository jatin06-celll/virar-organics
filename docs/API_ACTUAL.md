# Virar Organics Actual API (Exported from `/server` Code)
Base URL: `{API_URL}/api` (local example: `http://localhost:5000/api`)
Format: JSON (`express.json({ limit: '100kb' })`), except `/api/webhooks/stripe` which uses `express.raw({ type: 'application/json' })`.
Auth header: `Authorization: Bearer <jwt>` (HS256 JWT containing `{ sub: userId }`; user & `isActive` loaded fresh from DB on every `requireAuth` call).
IDs: UUID strings. Datetimes: ISO 8601 UTC strings. `followUpDate`: `YYYY-MM-DD` (IST calendar date).
Money: ALWAYS integer paise (`pricePaise`, `totalPaise`, `revenueThisMonthPaise`).

Enums
  Role: `CUSTOMER` | `ADMIN` | `SALES`
  OrderStatus: `PENDING` | `PAID` | `SHIPPED` | `DELIVERED` | `CANCELLED`
  PaymentMethod: `COD` | `ONLINE`
  LeadStatus: `NEW` | `CONTACTED` | `CONVERTED` | `LOST`

Errors (every non-2xx JSON response)
  `{ message: string, code?: string, details?: [{ field, message }], ...extra }`
  - `400 VALIDATION_ERROR`: Zod validation failure (`details` populated), malformed JSON body, missing/invalid `stripe-signature`, nonexistent `categoryId` on product create/update, or unavailable `productId` on lead create
  - `401 UNAUTHORIZED`: missing/malformed Bearer token, expired/invalid JWT, inactive/missing user, or bad login credentials
  - `403 FORBIDDEN`: authenticated user lacks required role
  - `404 NOT_FOUND`: unknown route (`notFound` middleware) or missing/invalid-UUID resource
  - `409 EMAIL_TAKEN` | `OUT_OF_STOCK` (`extra: { items: [{ productId, name, requested, available }] }`) | `ORDER_EXPIRED` | `INVALID_TRANSITION` | `CONFLICT` (Prisma `P2002`, negative stock, duplicate category name, category with products, or concurrent order status update)
  - `413 VALIDATION_ERROR`: request body exceeds `100kb`
  - `429 RATE_LIMITED`: `generalLimiter` (300 req / 15 min / IP on `/api`) or `strictLimiter` (10 req / 15 min / IP on `/auth/register`, `/auth/login`, `POST /leads`)
  - `502 PAYMENT_PROVIDER_ERROR`: Stripe Checkout Session creation failure
  - `500 INTERNAL_ERROR`: unhandled server error

Lists: `{ items: [...], page, pageSize, total }` (`page` int >= 1 default 1; `pageSize` int clamped `1..50` default 12)

Objects
  User: `{ id, name, email, role }`
  Category: `{ id, name }`
  Product: `{ id, name, description, pricePaise, imageUrl, stock, inStock, isActive, category?: { id, name } }`
  OrderItem: `{ productId, name, pricePaise, qty }`
  Address: `{ fullName, phone, line1, line2?, city, state, pincode }`
  Order: `{ id, status, paymentMethod, totalPaise, address: Address, items: [OrderItem], createdAt, paidAt|null, expiresAt|null, refundRequired, customer?: { id, name, email } }`
  Lead: `{ id, name, phone, email, productId|null, productName|null, quantity, message, status, followUpDate|null, createdAt, updatedAt }`
  LeadNote: `{ id, text, isSystem, createdAt, author: { id, name }|null }`
  CheckoutPayload: `{ url }`

System & Dev/Test
  GET /health   public
    -> 200 `{ status: 'ok' }`
  GET /_test/admin   dev/test only (`NODE_ENV !== 'production'`), role `ADMIN` -> 200 `{ ok: true, role }`
  GET /_test/sales   dev/test only (`NODE_ENV !== 'production'`), role `SALES` -> 200 `{ ok: true, role }`
  GET /_test/customer dev/test only (`NODE_ENV !== 'production'`), role `CUSTOMER` -> 200 `{ ok: true, role }`

Auth (`/api/auth`)
  POST /auth/register   public (`strictLimiter`)
    body: `{ name: string(trim 2..80), email: string(trim, email, lowercased), password: string(8..72 chars, <=72 UTF-8 bytes) }`
    -> 201 `{ token, user }` (always creates `CUSTOMER`)
    errors: `400 VALIDATION_ERROR`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED`
  POST /auth/login   public (`strictLimiter`)
    body: `{ email: string(trim, email, lowercased), password: string(1..72) }`
    -> 200 `{ token, user }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED` (bad password, missing user, or `isActive=false`), `429 RATE_LIMITED`
  GET /auth/me   logged-in (`requireAuth`)
    -> 200 `{ user }`
    errors: `401 UNAUTHORIZED`

Catalog (`/api`, public)
  GET /categories
    -> 200 `{ items: [Category] }` (ordered by `name asc`)
  GET /products
    query: `{ search?: string(trim <=100), categoryId?: uuid, page?: int(>=1, default 1), pageSize?: int(clamped 1..50, default 12), ids?: comma-separated uuids (max 50) }`
    -> 200 `{ items: [Product], page, pageSize, total }` (active products only, ordered by `name asc`)
    errors: `400 VALIDATION_ERROR`
  GET /products/:id
    -> 200 `{ product: Product }` (active only)
    errors: `404 NOT_FOUND` (malformed UUID, missing, or `isActive=false`)

Bulk Order Enquiry & CRM (`/api/leads`)
  POST /leads   public (`strictLimiter`)
    body: `{ name: string(2..80), phone: indian 10-digit mobile (normalizes +91/0/spaces/dashes), email: string(email, lowercased), productId?: uuid|null, quantity: int(1..100000), message?: string(<=1000, default ''), website?: string }`
    -> 201 `{ id, message: 'Thanks! Our team will contact you soon.' }` (if `website` non-empty, returns 201 with random UUID without saving)
    errors: `400 VALIDATION_ERROR` (invalid fields or missing/inactive `productId`), `429 RATE_LIMITED`
  GET /leads   roles `ADMIN` | `SALES`
    query: `{ status?: LeadStatus, search?: string(trim <=100), page?: int(>=1, default 1), pageSize?: int(clamped 1..50, default 12) }`
    -> 200 `{ items: [Lead], page, pageSize, total }` (newest first)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`
  GET /leads/today   roles `ADMIN` | `SALES`
    -> 200 `{ today: [Lead], overdue: [Lead] }` (excludes `CONVERTED` and `LOST`; IST calendar date comparison)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`
  GET /leads/:id   roles `ADMIN` | `SALES`
    -> 200 `{ lead: Lead, notes: [LeadNote] }` (notes newest first)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  PATCH /leads/:id   roles `ADMIN` | `SALES`
    body: `{ status?: LeadStatus, followUpDate?: 'YYYY-MM-DD'|null }` (at least one required; date must be real calendar date >= today IST)
    -> 200 `{ lead: Lead }` (adds system note on `status` change AND on `followUpDate` set/clear)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  POST /leads/:id/notes   roles `ADMIN` | `SALES`
    body: `{ text: string(1..1000) }`
    -> 201 `{ note: LeadNote }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`

Orders (`/api/orders`, role `CUSTOMER`)
  POST /orders   header `Idempotency-Key` (optional)
    body: `{ items: [{ productId: uuid, qty: int(1..100) }] (1..50 lines), address: { fullName(2..80), phone(indian mobile), line1(5..120), line2?(<=120), city(2..60), state(2..60), pincode(6 digits) }, paymentMethod: 'COD'|'ONLINE' }`
    -> 201 `{ order, checkout?: CheckoutPayload }` (`checkout` created only when `paymentMethod='ONLINE'`)
    -> 200 `{ order, checkout?: CheckoutPayload }` on idempotent replay (`checkout` included only if `ONLINE`, `PENDING`, unexpired, and Stripe session still `open`)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 OUT_OF_STOCK`, `502 PAYMENT_PROVIDER_ERROR`
  GET /orders/my
    query: `{ page?: int(>=1, default 1), pageSize?: int(clamped 1..50, default 12) }`
    -> 200 `{ items: [Order], page, pageSize, total }` (own orders, newest first)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`
  GET /orders/:id
    -> 200 `{ order: Order }` (own order only)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  POST /orders/:id/pay
    -> 200 `{ checkout: CheckoutPayload }`
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INVALID_TRANSITION` (not `ONLINE`+`PENDING`), `409 ORDER_EXPIRED`, `502 PAYMENT_PROVIDER_ERROR`
  POST /orders/:id/cancel
    -> 200 `{ order: Order }` (own `PENDING` order only; returns stock)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INVALID_TRANSITION`

Admin (`/api/admin`, role `ADMIN`)
  GET /admin/dashboard
    -> 200 `{ ordersToday: number, revenueThisMonthPaise: number, newLeads: number }` (non-cancelled orders in IST day/month; `NEW` leads count)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`
  GET /admin/products
    query: `{ search?: string(<=100), categoryId?: uuid, page?: int(>=1, default 1), pageSize?: int(clamped 1..50, default 12) }`
    -> 200 `{ items: [Product], page, pageSize, total }` (includes inactive, ordered by `createdAt desc`)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`
  POST /admin/products
    body: `{ name(2..120), description?(<=2000, default ''), pricePaise(int 1..10000000), categoryId(uuid), imageUrl?(http/https or '', default ''), stock(int 0..1000000) }`
    -> 201 `{ product: Product }`
    errors: `400 VALIDATION_ERROR` (including nonexistent `categoryId`), `401 UNAUTHORIZED`, `403 FORBIDDEN`
  PATCH /admin/products/:id
    body (`.strict()` — rejects unknown fields including `stock`): any of `{ name, description, pricePaise, categoryId, imageUrl, isActive }`
    -> 200 `{ product: Product }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  PATCH /admin/products/:id/stock
    body: `{ delta: int(-100000..100000, non-zero) }`
    -> 200 `{ product: Product }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (result < 0)
  DELETE /admin/products/:id
    -> 200 `{ product: Product }` (soft delete: `isActive=false`)
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  GET /admin/categories
    -> 200 `{ items: [Category] }`
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`
  POST /admin/categories
    body: `{ name(2..50) }` -> 201 `{ category: Category }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 CONFLICT` (duplicate name case-insensitive)
  PATCH /admin/categories/:id
    body: `{ name(2..50) }` -> 200 `{ category: Category }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`
  DELETE /admin/categories/:id
    -> 200 `{ category: Category }`
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (category still has products)
  GET /admin/orders
    query: `{ status?: OrderStatus, search?: string(<=100), page?: int(>=1, default 1), pageSize?: int(clamped 1..50, default 12) }`
    -> 200 `{ items: [Order (with customer)], page, pageSize, total }` (newest first; `search` matches `id` prefix or `user.name`/`user.email`)
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`
  GET /admin/orders/:id
    -> 200 `{ order: Order (with customer) }`
    errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`
  PATCH /admin/orders/:id/status
    body: `{ status: OrderStatus }`
    -> 200 `{ order: Order (with customer) }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INVALID_TRANSITION` (disallowed transition or non-COD `PENDING->PAID`), `409 CONFLICT` (optimistic concurrency race)
  POST /admin/users
    body: `{ name(2..80), email(email, lowercased), password(8..72 chars, <=72 UTF-8 bytes), role: 'SALES' (default 'SALES') }`
    -> 201 `{ user: User }`
    errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 EMAIL_TAKEN`

Webhook (backend only)
  POST /webhooks/stripe   raw JSON body, `stripe-signature` header
    -> 200 `{ received: true, result }` (`result`: `marked_paid` | `already_processed` | `amount_mismatch` | `paid_but_out_of_stock` | `cancelled_expired` | `logged_failure` | `ignored_unpaid` | `ignored` | `duplicate`)
    errors: `400 VALIDATION_ERROR` (missing or invalid signature)

## Differences from API_CONTRACT.md
1. **Undocumented system & test routes**: `GET /api/health` (`200 { status: 'ok' }`) and non-production `GET /api/_test/{admin,sales,customer}` exist in `routes/index.js` but are not in `API_CONTRACT.md`.
2. **Additional HTTP 413 error status**: `errorHandler.js` returns `413 VALIDATION_ERROR` for request bodies over `100kb`; `API_CONTRACT.md` does not list `413`.
3. **`PATCH /api/admin/orders/:id/status` concurrency error code**: `API_CONTRACT.md` states invalid transitions return `409 INVALID_TRANSITION`, whereas an optimistic concurrency race during `updateMany` returns `409 CONFLICT`.
4. **`PATCH /api/leads/:id` system notes**: `API_CONTRACT.md` mentions a system note on `status` change; the code also creates a system note when `followUpDate` is set or cleared.
5. **`GET /api/products?ids=...` pagination interaction**: `listPublicProducts` still applies `page`/`pageSize` (default `12`) when `ids` (max 50) is supplied, so callers must pass `pageSize=50` when fetching more than 12 IDs.
6. **`POST /api/orders` replay `checkout` presence**: On idempotent replay of an `ONLINE` order, `checkout` is only returned if the order is still `PENDING`, unexpired, and its Stripe session is still `open`; otherwise `{ order }` is returned without `checkout`.
7. **`DELETE /api/admin/categories/:id` response payload**: `API_CONTRACT.md` omits the response body; the code returns `200 { category: { id, name } }`.
8. **`POST /api/webhooks/stripe` response & 400 errors**: `API_CONTRACT.md` omits the webhook response shape (`200 { received: true, result }`) and `400 VALIDATION_ERROR` on missing/invalid signature.
9. **Product & Lead foreign-key validation**: Passing a nonexistent `categoryId` (`POST`/`PATCH /admin/products`) or missing/inactive `productId` (`POST /leads`) returns `400 VALIDATION_ERROR` with field-level `details` (not explicitly noted in `API_CONTRACT.md`).
