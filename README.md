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

## Additional Documentation
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — Target v1 API contract
- [docs/API_ACTUAL.md](docs/API_ACTUAL.md) — Audited API specification exported from `/server`
- [server/README.md](server/README.md) — Backend architecture & operations
- [client/README.md](client/README.md) — Frontend architecture & role pages
