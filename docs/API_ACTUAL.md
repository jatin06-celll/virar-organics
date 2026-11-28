# Virar Organics Actual API (Exported from `/server`)
Base URL: {API_URL}/api   (local example: http://localhost:5000/api)
Format: JSON (100kb limit via `express.json({ limit: '100kb' })`; raw body on `POST /webhooks/stripe`).
Auth header: `Authorization: Bearer <jwt>` (HS256, payload `{ sub: userId }`, user reloaded from PostgreSQL on every request).
IDs: UUID strings. Datetimes: ISO 8601 UTC strings. `followUpDate` is a date only: `YYYY-MM-DD` (an IST calendar date).
Money: ALWAYS integer paise (Rs 120.50 = 12050). Field names end in `Paise`.
Rate limits (`trust proxy` = 1):
  - General (`/api/*`): 300 requests / 15 min per IP -> `429 RATE_LIMITED`
  - Strict (`POST /auth/register`, `POST /auth/login`, `POST /leads`): 10 requests / 15 min per IP -> `429 RATE_LIMITED`

Enums
  Role: CUSTOMER | ADMIN | SALES
  OrderStatus: PENDING | PAID | SHIPPED | DELIVERED | CANCELLED
  PaymentMethod: COD | ONLINE
  LeadStatus: NEW | CONTACTED | CONVERTED | LOST

Errors (every non-2xx response)
  { message: string, code?: string, details?: [{ field, message }], ...extra }
  400 VALIDATION_ERROR (Zod failures include `details: [{ field, message }]`; malformed JSON & missing/invalid Stripe signature omit `details`)
  401 UNAUTHORIZED | 403 FORBIDDEN | 404 NOT_FOUND
  409 OUT_OF_STOCK (extra: items:[{productId,name,requested,available}])
  409 ORDER_EXPIRED | 409 INVALID_TRANSITION | 409 CONFLICT | 409 EMAIL_TAKEN
  413 VALIDATION_ERROR (`Request body too large`, > 100kb)
  429 RATE_LIMITED | 502 PAYMENT_PROVIDER_ERROR | 500 INTERNAL_ERROR (no stack trace in response)
Lists: { items: [...], page, pageSize, total }   (page >= 1, default 1; pageSize default 12, clamped 1..50)

Objects
  User: { id, name, email, role }
  Category: { id, name }
  Product: { id, name, description, pricePaise, imageUrl, stock, inStock, isActive, category: {id,name} }
  OrderItem: { productId, name, pricePaise, qty }
  Address: { fullName, phone, line1, line2?, city, state, pincode }   (`line2` omitted when null/empty)
  Order: { id, status, paymentMethod, totalPaise, address: Address, items: [OrderItem], createdAt, paidAt|null, expiresAt|null, refundRequired, customer?: {id,name,email} (admin endpoints only) }
  Lead: { id, name, phone, email, productId|null, productName|null, quantity, message, status, followUpDate|null, createdAt, updatedAt }
  LeadNote: { id, text, isSystem, createdAt, author: {id,name}|null }
  CheckoutPayload: { url }

Health & Dev-Only Guard Routes
  GET /health  public -> 200 { status: 'ok' }
  GET /_test/admin     (NODE_ENV !== 'production' only; role ADMIN)    -> 200 { ok: true, role: 'ADMIN' }    (401/403; 404 in production)
  GET /_test/sales     (NODE_ENV !== 'production' only; role SALES)    -> 200 { ok: true, role: 'SALES' }    (401/403; 404 in production)
  GET /_test/customer  (NODE_ENV !== 'production' only; role CUSTOMER) -> 200 { ok: true, role: 'CUSTOMER' } (401/403; 404 in production)

Auth
  POST /auth/register  public (strictLimiter)
     body { name (2..80 trimmed), email (valid, trimmed lowercased), password (8..72 chars & <= 72 UTF-8 bytes) }
     -> 201 { token, user }   (always creates role CUSTOMER; ignores extra role field)
     errors: 400 VALIDATION_ERROR | 409 EMAIL_TAKEN | 429 RATE_LIMITED
  POST /auth/login     public (strictLimiter)
     body { email (valid, trimmed lowercased), password (1..72 chars) }
     -> 200 { token, user }
     errors: 400 VALIDATION_ERROR | 401 UNAUTHORIZED ('Invalid email or password') | 429 RATE_LIMITED
  GET  /auth/me        logged-in (requireAuth)
     -> 200 { user }
     errors: 401 UNAUTHORIZED

Catalog (public)
  GET /categories -> 200 { items: [Category] }   (sorted by name asc)
  GET /products?search=&categoryId=&page=&pageSize=&ids=a,b,c -> 200 { items: [Product], page, pageSize, total }
     query: search (trimmed, max 100), categoryId (uuid, empty ignored), page (int >= 1, default 1), pageSize (int clamped 1..50, default 12), ids (comma-separated uuids, max 50)
     active products only (`isActive: true`), sorted by name asc
     errors: 400 VALIDATION_ERROR
  GET /products/:id -> 200 { product }
     errors: 404 NOT_FOUND (if malformed uuid, missing, or inactive)

Bulk Order Enquiry (public) -> becomes a Lead
  POST /leads  public (strictLimiter)
     body { name (2..80), phone (10-digit Indian mobile, optional +91/0 prefix, normalised to 10 digits), email (valid, lowercased), productId? (uuid or null/empty), quantity (int 1..100000), message? (max 1000, default ''), website? (honeypot) }
     (control characters stripped and strings trimmed; if `website` non-empty, returns 201 without saving)
     -> 201 { id, message: 'Thanks! Our team will contact you soon.' }
     errors: 400 VALIDATION_ERROR (incl. missing/inactive productId) | 429 RATE_LIMITED

Orders (role CUSTOMER; 401 if unauthenticated, 403 if ADMIN or SALES)
  POST /orders   header Idempotency-Key (optional, trimmed)
     body {
       items: [{ productId (uuid), qty (int 1..100) }] (1..50 lines; duplicate productIds merged),
       address: { fullName (2..80), phone (10-digit Indian mobile, +91/0 normalised), line1 (5..120), line2? (max 120), city (2..60), state (2..60), pincode (6 digits) },
       paymentMethod: 'COD' | 'ONLINE'
     }
     -> 201 { order, checkout?: CheckoutPayload }   (`checkout` included when paymentMethod='ONLINE')
     -> 200 { order, checkout?: CheckoutPayload }   (idempotent replay for same userId + Idempotency-Key; `checkout` included if ONLINE, PENDING, unexpired, and Stripe session still open)
     errors: 400 VALIDATION_ERROR | 401 UNAUTHORIZED | 403 FORBIDDEN | 409 OUT_OF_STOCK | 502 PAYMENT_PROVIDER_ERROR
  GET  /orders/my?page=&pageSize=
     query: page (int >= 1, default 1), pageSize (int clamped 1..50, default 12)
     -> 200 { items: [Order], page, pageSize, total }   (own only, newest first)
     errors: 400 VALIDATION_ERROR | 401 UNAUTHORIZED | 403 FORBIDDEN
  GET  /orders/:id
     -> 200 { order }   (own only)
     errors: 401 UNAUTHORIZED | 403 FORBIDDEN | 404 NOT_FOUND (malformed uuid, missing, or another customer's order)
  POST /orders/:id/pay
     -> 200 { checkout: CheckoutPayload }   (own PENDING ONLINE order only)
     errors: 401 UNAUTHORIZED | 403 FORBIDDEN | 404 NOT_FOUND | 409 ORDER_EXPIRED | 409 INVALID_TRANSITION | 502 PAYMENT_PROVIDER_ERROR
  POST /orders/:id/cancel
     -> 200 { order }   (own PENDING order only; returns stock once)
     errors: 401 UNAUTHORIZED | 403 FORBIDDEN | 404 NOT_FOUND | 409 INVALID_TRANSITION

Admin (role ADMIN; 401 if unauthenticated, 403 if CUSTOMER or SALES)
  GET    /admin/dashboard -> 200 { ordersToday, revenueThisMonthPaise, newLeads }   (IST day/month bounds)
  GET    /admin/products?search=&categoryId=&page=&pageSize= -> 200 { items: [Product], page, pageSize, total }   (includes inactive, newest first)
  POST   /admin/products
     body { name (2..120), description? (max 2000, default ''), pricePaise (int 1..10000000), categoryId (uuid), imageUrl? (http(s) URL or '', default ''), stock (int 0..1000000) }
     -> 201 { product }
     errors: 400 VALIDATION_ERROR (incl. nonexistent categoryId)
  PATCH  /admin/products/:id
     body (.strict(), rejects unknown keys incl. `stock`): any of { name (2..120), description (max 2000), pricePaise (int 1..10000000), categoryId (uuid), imageUrl (http(s) or ''), isActive (boolean) }
     -> 200 { product }
     errors: 400 VALIDATION_ERROR | 404 NOT_FOUND
  PATCH  /admin/products/:id/stock
     body { delta (non-zero int -100000..100000) }
     -> 200 { product }
     errors: 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT ('Stock cannot go below 0')
  DELETE /admin/products/:id -> 200 { product }   (soft delete: isActive=false; 404 NOT_FOUND)
  GET    /admin/categories -> 200 { items: [Category] }
  POST   /admin/categories  body { name (2..50) } -> 201 { category }   (400 VALIDATION_ERROR | 409 CONFLICT case-insensitive)
  PATCH  /admin/categories/:id  body { name (2..50) } -> 200 { category }   (400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT)
  DELETE /admin/categories/:id -> 200 { category }   (404 NOT_FOUND | 409 CONFLICT if category has products)
  GET    /admin/orders?status=&search=&page=&pageSize= -> 200 { items: [Order (with customer)], page, pageSize, total }   (newest first)
  GET    /admin/orders/:id -> 200 { order (with customer) }   (404 NOT_FOUND)
  PATCH  /admin/orders/:id/status  body { status: OrderStatus } -> 200 { order (with customer) }
     Allowed: PENDING->PAID (COD only), PENDING->CANCELLED, PAID->SHIPPED, PAID->CANCELLED, SHIPPED->DELIVERED, SHIPPED->CANCELLED
     errors: 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 INVALID_TRANSITION | 409 CONFLICT (concurrent update)
  POST   /admin/users  body { name (2..80), email (valid, lowercased), password (8..72 chars & <= 72 bytes), role?: 'SALES' (default 'SALES') } -> 201 { user }
     errors: 400 VALIDATION_ERROR | 409 EMAIL_TAKEN

CRM (roles ADMIN and SALES; 401 if unauthenticated, 403 if CUSTOMER)
  GET   /leads?status=&search=&page=&pageSize= -> 200 { items: [Lead], page, pageSize, total }   (newest first)
     errors: 400 VALIDATION_ERROR
  GET   /leads/today -> 200 { today: [Lead], overdue: [Lead] }   (IST calendar date; excludes CONVERTED and LOST)
  GET   /leads/:id -> 200 { lead, notes: [LeadNote] }   (notes newest first; 404 NOT_FOUND)
  PATCH /leads/:id  body { status?: LeadStatus, followUpDate?: 'YYYY-MM-DD' (valid calendar date >= today IST) | null } (at least one required)
     -> 200 { lead }   (status/followUpDate changes create system LeadNotes in same transaction)
     errors: 400 VALIDATION_ERROR | 404 NOT_FOUND
  POST  /leads/:id/notes  body { text (1..1000 trimmed, control chars stripped) } -> 201 { note }
     errors: 400 VALIDATION_ERROR | 404 NOT_FOUND

Webhook (backend only – the frontend never calls it)
  POST /webhooks/stripe   raw `application/json` body, signature in header `stripe-signature`
     -> 200 { received: true, result: 'marked_paid' | 'already_processed' | 'duplicate' | 'amount_mismatch' | 'paid_but_out_of_stock' | 'cancelled_expired' | 'logged_failure' | 'ignored' | 'ignored_unpaid' }
     errors: 400 VALIDATION_ERROR (missing/invalid signature) | 500 INTERNAL_ERROR (rolls back ProcessedWebhookEvent so Stripe retries)

Differences from API_CONTRACT.md
1. Extra health & dev-only routes: `GET /api/health` is implemented for health checks; `GET /api/_test/{admin,sales,customer}` are mounted only when `NODE_ENV !== 'production'`. Neither is in `API_CONTRACT.md`.
2. Oversized JSON payloads (> 100kb): return `413` with `code: 'VALIDATION_ERROR'` (`API_CONTRACT.md` only lists `400 VALIDATION_ERROR`).
3. `POST /api/orders` with missing/inactive `productId`: returns `409 OUT_OF_STOCK` with `available: 0` (via atomic `isActive: true` stock update).
4. `PATCH /api/admin/products/:id`: uses `.strict()`, rejecting `stock` or any unknown property with `400 VALIDATION_ERROR`.
5. `DELETE /api/admin/categories/:id`: returns `200 { category }` (`API_CONTRACT.md` does not specify the `DELETE` response body).
6. `Address.line2`: omitted from JSON when `null`/empty rather than returned as `null`.
7. `POST /api/webhooks/stripe`: returns `200 { received: true, result }` (`API_CONTRACT.md` does not specify the 200 body).
8. `POST /api/admin/users`: `role` defaults to `'SALES'` if omitted in request body (contract shows `role:'SALES'`).
