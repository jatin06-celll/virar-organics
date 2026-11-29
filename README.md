# Virar Organics

Production-ready full-stack e-commerce storefront, checkout & Stripe/COD order management platform, admin console, and B2B bulk-enquiry Mini CRM for **Virar Organics** (farm-direct organic staples from Virar & Palghar, Maharashtra).

---

## Key Capabilities

- **Public Storefront (`/`, `/products/:id`):** Searchable, category-filtered product catalogue with URL-synced state, debounced search, stock-aware badges (`Out of stock`, `Only N left`), and responsive 2/3/4-column grids.
- **Cart & Idempotent Checkout (`/cart`, `/checkout`):** Persistent cart (`localStorage`) that refreshes live stock/prices before checkout, prevents double-submission with `Idempotency-Key` headers, handles `409 OUT_OF_STOCK` with one-click cart adjustment, and supports **Cash on Delivery (COD)** and **Online Payment (Stripe Checkout)**.
- **Stripe Webhooks & Customer Order Portal (`/orders`, `/orders/:id`, `/order-success/:id`):** Webhook-driven payment confirmation (`POST /api/webhooks/stripe`), 60-second payment polling on Stripe return, retry payment with expiry countdown, customer cancellation (atomically returning stock), and refund-required flagging.
- **Public Bulk Order Enquiry (`/bulk-enquiry`):** Lead capture form with Indian mobile normalization, honeypot spam protection, and rate limiting.
- **Admin Console (`/admin/*` — `ADMIN` only):**
  - **Dashboard:** Today's orders, monthly revenue (IST calendar bounds), and new leads count.
  - **Products & Categories:** Full catalog CRUD, soft-delete/reactivate, and atomic **delta-based** stock adjustments (`PATCH /admin/products/:id/stock`).
  - **Orders:** Status tabs, search, detail drawer, and strict order state-machine transitions (`PENDING -> PAID -> SHIPPED -> DELIVERED` or `CANCELLED` with stock return).
- **Sales Mini CRM (`/admin/leads` — `ADMIN` & `SALES`):** Due-today & overdue IST follow-up lists, status tabs, one-click `Mark contacted`, click-to-call / email / WhatsApp actions, optimistic updates with rollback, and system + human notes timeline.

---

## Architecture & Tech Stack

```mermaid
flowchart LR
  Browser["React SPA (Vite + Tailwind)"] -->|REST JSON + Bearer JWT| API["Express API (/api)"]
  Browser -->|Redirect| StripeCheckout["Stripe Checkout"]
  StripeCheckout -->|Signed Webhook| Webhook["POST /api/webhooks/stripe"]
  API --> Prisma["Prisma ORM"]
  Webhook --> Prisma
  Prisma --> DB["PostgreSQL (Supabase)"]
```

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite 5, Tailwind CSS 3, React Router v6 (lazy-loaded admin routes), TanStack React Query v5, React Hook Form + Zod, Axios, Lucide React, React Hot Toast |
| **Backend** | Node.js (ESM), Express 4, Prisma ORM, PostgreSQL (Supabase), Zod, JWT (`HS256`), bcryptjs, Helmet, CORS, Express Rate Limit, Stripe SDK |
| **Testing** | Vitest + React Testing Library (Frontend), Node `node --test` + concurrency & role-matrix proof scripts (Backend) |

---

## Repository Structure

```text
virar-organics/
├── client/                  # React + Vite SPA (Vercel-ready via client/vercel.json)
│   ├── public/images/       # Studio product photography (/images/products/*.jpg)
│   ├── src/api/             # Axios client + domain API modules
│   ├── src/components/      # UI primitives, ProtectedRoute, ProductCard, admin modals/drawers
│   ├── src/context/         # AuthContext & CartContext
│   ├── src/layouts/         # StoreLayout (navbar + footer) & AdminLayout (role-aware sidebar)
│   ├── src/pages/           # Storefront, Auth, Cart/Checkout, Orders, Admin & CRM pages
│   └── src/tests/           # Vitest suites (f0..f8)
├── server/                  # Express + Prisma REST API
│   ├── prisma/              # schema.prisma, migrations, and idempotent seed.js
│   ├── scripts/             # concurrency-test.js & role-matrix-test.js
│   ├── src/controllers/     # Route handlers + raw-body Stripe webhook controller
│   ├── src/middleware/      # requireAuth, requireRole, validate, rateLimiters, errorHandler
│   ├── src/routes/          # Express routers (/auth, /products, /orders, /leads, /admin)
│   ├── src/services/        # Business logic, atomic transactions, Stripe integration
│   └── tests/               # Backend integration test suites (b1..b10)
└── docs/
    ├── API_CONTRACT.md      # Target v1 API contract
    ├── API_ACTUAL.md        # Audited API exported directly from /server code
    └── PROGRESS_CLIENT.md   # Client build progress log
```

---

## Database Tables (PostgreSQL via Prisma)

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `User` | Customer, Sales, and Admin accounts | `id`, `name`, `email` (unique), `passwordHash`, `role`, `isActive` |
| `Category` | Product categories | `id`, `name` (unique) |
| `Product` | Storefront catalog items & live inventory | `id`, `name`, `pricePaise`, `imageUrl`, `stock`, `isActive`, `categoryId` |
| `Order` | Customer COD & Stripe orders | `id`, `userId`, `status`, `paymentMethod`, `totalPaise`, `idempotencyKey`, `stripeSessionId`, `stripePaymentIntentId`, `paidAt`, `expiresAt`, `stockReturned`, `refundRequired` |
| `OrderItem` | Snapshot of purchased items & prices at order time | `id`, `orderId`, `productId`, `name`, `pricePaise`, `qty` |
| `ProcessedWebhookEvent` | Deduplication ledger for Stripe webhooks | `id`, `eventId` (unique), `processedAt` |
| `Lead` | Bulk order enquiries & CRM follow-ups | `id`, `name`, `phone`, `email`, `productId`, `quantity`, `status`, `followUpDate` |
| `LeadNote` | Human & system activity timeline on leads | `id`, `leadId`, `authorId`, `text`, `isSystem`, `createdAt` |

---

## Problem 1 – Two customers try to buy the last product at the same time

**Problem:**

Suppose only 1 product is left in stock, and 2 customers try to buy it at the same time. Both customers may see that the product is available and place an order. This can result in selling the same product twice.

**Solution:**

To solve this, I made sure that the stock is checked and updated together. When a customer places an order, the system checks whether the required quantity is available and reduces the stock at the same time.

If the stock is available, the order is placed successfully. If another customer has already bought the last product, the second customer's order is rejected with an out-of-stock message.

I also tested this by sending 10 requests at the same time for the last 1 product. Only 1 request was successful, and the other 9 received an out-of-stock message. This helped me make sure that the stock does not become negative.

**Test Results (`npm --prefix server run test:concurrency`):**

| Scenario | Expected | Actual | Result |
| --- | --- | --- | --- |
| `10 buyers vs stock 1` | `1x201, 9x409, stock=0` | `1x201, 9x409, stock=0` | **PASS** |
| `10 buyers vs stock 5` | `5x201, 5x409, stock=0` | `5x201, 5x409, stock=0` | **PASS** |
| `20 opposite carts [A,B]/[B,A]` | `20x201, 0x500, A=30, B=30` | `20x201, 0x500, A=30, B=30` | **PASS** |

## Problem 2 – Payment is completed, but the customer closes the browser

**Problem:**

Sometimes a customer pays for an order through Stripe but closes the browser before reaching the order success page. In this situation, the order may still show as Pending even though the payment was successful.

Also, Stripe may send the same payment confirmation more than once.

**Solution:**

To solve this, I used Stripe webhooks. When the payment is successful, Stripe sends a message directly to my backend. My backend receives this message and updates the order status to Paid, even if the customer has closed the browser.

I also added a check to make sure the same payment confirmation is not processed twice. Before updating the order, the system checks whether the order is still Pending.

If the order is already Paid, it does not update it again. This helps keep the payment and order details correct.

If the customer stays on the success page, the website also checks the order status every 3 seconds until the payment is confirmed.

**Test Results (`node --test tests/b6.test.js`):**

| Test Case | Outcome | Result |
| --- | --- | --- |
| Create `ONLINE` order + Stripe session | Returns `checkout.url`, saves `stripeSessionId` | **PASS** |
| Stripe session creation fails (`502`) | Cancels order, returns stock, returns `502` | **PASS** |
| Invalid signature / tampered body | Rejects with `400` (`express.raw` Buffer verified) | **PASS** |
| `checkout.session.completed` + 3x duplicate `event.id` + new `event.id` | Marks `PAID` once; duplicates return `duplicate` / `already_processed` | **PASS** |
| Amount mismatch on webhook | Keeps `PENDING`, sets `refundRequired = true` | **PASS** |
| DB error mid-webhook | Rolls back `ProcessedWebhookEvent` so Stripe retry succeeds | **PASS** |
| Late payment after order cancelled/expired | Re-reserves stock if available, else sets `refundRequired = true` | **PASS** |
| Unknown `stripeSessionId` | Safely ignored with `200` | **PASS** |
| Expiry job + `POST /orders/:id/pay` | Cancels expired unpaid orders; returns `409 ORDER_EXPIRED` when expired | **PASS** |
| Local `scripts/simulate-webhook.js` | End-to-end signed webhook replay passes | **PASS** |

---

## Engineering Guarantees

- **Integer Paise Money:** All monetary fields (`pricePaise`, `totalPaise`, `revenueThisMonthPaise`) are stored and transmitted as integer paise (`₹120.50 = 12050`) to eliminate floating-point rounding bugs; totals are always computed server-side from DB prices.
- **Concurrency-Safe Inventory:** Order creation sorts line items deterministically by `productId` and performs atomic conditional updates (`stock >= qty`), preventing deadlocks and overselling. Admin stock edits use atomic `{ delta }` updates (`409 CONFLICT` below `0`).
- **Idempotency & Webhook Safety:** Checkout uses `Idempotency-Key` (`(userId, idempotencyKey)` unique index). Stripe webhooks verify `stripe-signature` on the raw request body and record `ProcessedWebhookEvent` inside the same database transaction as `markOrderPaid` / `cancelOrderWithTx`.
- **IST Calendar Boundaries:** Dashboard metrics and CRM `/leads/today` follow-ups compute exact `Asia/Kolkata` (`UTC+05:30`) day/month bounds.
- **Security Hardening:** Helmet headers, strict `CLIENT_URL` CORS allowlist, `100kb` JSON body limit, `10 req / 15 min` strict rate limiter on auth/enquiries, `express.raw` on `/api/webhooks/stripe`, and open-redirect validation (`safeRedirect`) on login redirects.

---

## Roles & Access Matrix

| Role | Storefront & Bulk Enquiry | Cart, Checkout & `/orders` | `/admin/leads` (CRM) | `/admin` (Dashboard, Products, Categories, Orders) |
| --- | :---: | :---: | :---: | :---: |
| **Guest** | Yes | — | — | — |
| **CUSTOMER** | Yes | Yes | — | — |
| **SALES** | Yes | — | Yes | — |
| **ADMIN** | Yes | — | Yes | Yes |

*(All role checks are enforced server-side via `requireAuth` and `requireRole`; frontend route guards and sidebar filtering mirror them for UX.)*

---

## Quick Start (Local Development)

### Prerequisites
- Node.js `>= 20`
- PostgreSQL database (e.g., Supabase)
- Stripe test account (for `ONLINE` checkout; COD orders work without Stripe CLI)

### 1. Backend Setup (`/server`)
```bash
cd server
npm install
cp .env.example .env   # fill DATABASE_URL, DIRECT_URL, JWT_SECRET (>=32 chars), STRIPE_*
npm run db:migrate
npm run db:seed
npm run dev            # starts API on http://localhost:5000
```

### 2. Frontend Setup (`/client`)
```bash
cd client
npm install
cp .env.example .env   # set VITE_API_URL=http://localhost:5000/api
npm run dev            # starts SPA on http://localhost:5173
```

### 3. Local Stripe Webhooks (Optional, for `ONLINE` payment completion)
```bash
stripe listen \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired,checkout.session.async_payment_failed \
  --forward-to localhost:5000/api/webhooks/stripe
```
Copy the printed `whsec_...` secret into `STRIPE_WEBHOOK_SECRET` in `server/.env` and restart the backend.

### Seeded Accounts
| Role | Email | Default Seed Password |
| --- | --- | --- |
| `ADMIN` | `admin@virarorganics.test` | `Admin@12345` |
| `SALES` | `sales@virarorganics.test` | `Sales@12345` |
| `CUSTOMER` | `customer@virarorganics.test` | `Customer@12345` |

> **Note:** Anyone can sign up as a normal `CUSTOMER` on `/register`, but you **cannot sign up (register)** as an `ADMIN` or `SALES` user — public registration always assigns the `CUSTOMER` role. Use the seeded `ADMIN` and `SALES` accounts above to log in and test the Admin Console and Sales CRM.

---

## Environment Variables

### Backend (`server/.env`)
| Variable | Description |
| --- | --- |
| `PORT` | HTTP port (default `5000`) |
| `NODE_ENV` | `development` \| `test` \| `production` |
| `DATABASE_URL` | Pooled PostgreSQL URL (`?pgbouncer=true` for Supabase) |
| `DIRECT_URL` | Direct PostgreSQL URL for Prisma migrations |
| `JWT_SECRET` | HS256 signing secret (minimum 32 characters) |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `7d`) |
| `CLIENT_URL` | Allowed CORS origin & Stripe redirect base URL |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_...` / `sk_live_...`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) |
| `ORDER_EXPIRY_MINUTES` | Minutes before unpaid `ONLINE` orders expire (default `30`) |

### Frontend (`client/.env`)
| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Backend base URL including `/api` (e.g. `http://localhost:5000/api`) |

---

## Testing & Verification

```bash
# Backend: 10 suites, 92 tests (includes concurrency & role-matrix proof scripts)
npm --prefix server test

# Frontend: 9 Vitest suites, 34 tests
npm --prefix client test

# Frontend lint & production bundle
npm --prefix client run lint
npm --prefix client run build
```

---

## Deployment

### Backend (Render / Node Host)
- **Root Directory:** `server`
- **Build Command:** `npm install && npx prisma generate`
- **Start Command:** `npm start` (runs `prisma migrate deploy && node src/server.js`)
- Set `NODE_ENV=production`, `CLIENT_URL=https://<your-vercel-domain>`, database URLs, `JWT_SECRET`, and live/test Stripe keys.
- Register your production webhook endpoint in Stripe Dashboard: `https://<your-api-domain>/api/webhooks/stripe`.

### Frontend (Vercel)
- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- Set `VITE_API_URL=https://<your-api-domain>/api`.
- `client/vercel.json` handles SPA routing rewrites so deep links (`/orders/123`, `/admin/leads`) work on refresh.

---

## Assumptions
- Admin and Sales are staff accounts. They cannot place orders from the store. Anyone who signs up on the website is a Customer.
- I store product prices in paise to avoid decimal errors.
- "Today" and "this month" (dashboard and follow-ups) use Indian time (IST).
- For Cash on Delivery orders, the admin marks the order as Paid after receiving the payment.
- For online payments, the order is marked as Paid only after Stripe confirms the payment through its webhook.
- If an online order is not paid within 30 minutes, it expires and the reserved stock is added back.
- If an admin cancels an already-paid online order, I mark it as Refund Needed. The admin then manually processes the refund through Stripe.
- When a product is deleted, I hide it instead of permanently removing it, because old orders may still contain that product.
- Product images can be uploaded from the device or added as a link.
- I used Stripe for online payments instead of Razorpay because Razorpay required business details for account setup.
- I store the login token in the browser's localStorage.
- Since I used free hosting plans, the server may sleep when it is not used. Because of this, the first request can sometimes take longer.

---

## Additional Documentation
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — Target v1 API contract
- [docs/API_ACTUAL.md](docs/API_ACTUAL.md) — Audited API specification exported from `/server`
- [server/README.md](server/README.md) — Backend architecture & operations
- [client/README.md](client/README.md) — Frontend architecture & role pages
