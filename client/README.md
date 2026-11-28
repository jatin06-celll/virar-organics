# Virar Organics — Frontend Client

React + Vite storefront, checkout, customer order portal, admin console, and sales CRM for **Virar Organics**.

## Tech Stack
- **Framework:** React 18 + Vite 5 (JavaScript)
- **Styling:** Tailwind CSS 3 (warm canvas `#FBFAF6`, organic green primary, amber accents)
- **Routing:** React Router v6 (with lazy-loaded `/admin/*` routes)
- **Server State:** TanStack React Query v5
- **Forms & Validation:** React Hook Form + Zod
- **HTTP Client:** Axios (with JWT Bearer interceptor & normalized `ApiError`)
- **Icons & Toasts:** Lucide React + React Hot Toast
- **Testing & Lint:** Vitest + React Testing Library + ESLint 9

## How to Run Locally
```bash
cd client
npm install
cp .env.example .env   # set VITE_API_URL=http://localhost:5000/api
npm run dev
```

### Scripts
- `npm run dev` — Start Vite dev server
- `npm run build` — Production bundle (`dist/`)
- `npm run preview` — Preview production bundle locally
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest unit & component tests

## Environment Variables
| Variable | Required | Description | Example |
| --- | --- | --- | --- |
| `VITE_API_URL` | Yes | Base URL of the Virar Organics API (including `/api`) | `https://api.virarorganics.example/api` |

### Deploying to Vercel
1. Set **Root Directory** to `client`.
2. Set **Build Command** to `npm run build` and **Output Directory** to `dist`.
3. Add `VITE_API_URL` in Vercel **Project Settings → Environment Variables** pointing to your deployed backend `/api` URL.
4. `client/vercel.json` configures an SPA rewrite (`/(.*) -> /index.html`) so deep links such as `/orders/123` or `/admin/leads` work on refresh.

## Folder Structure
```text
client/
├── vercel.json               # SPA fallback rewrite for Vercel
├── src/
│   ├── api/                  # Axios client + domain API modules (auth, products, orders, leads, admin)
│   ├── components/           # Shared components (ProtectedRoute, ProductCard, ProductImage, admin/, ui/)
│   ├── constants/            # Static reference data (Indian states)
│   ├── context/              # AuthContext & CartContext
│   ├── hooks/                # useAuth, useCart, useDebounce, useFocusTrap, usePageTitle
│   ├── layouts/              # StoreLayout (navbar + footer) & AdminLayout (role-aware sidebar)
│   ├── pages/                # Storefront, auth, cart/checkout, orders, and admin/CRM pages
│   ├── tests/                # Vitest suites (f0..f8)
│   └── utils/                # Formatting (formatPaise, IST dates), validators, safeRedirect, cn
```

## Auth & Role-Based Routing
- JWTs are stored in `localStorage` (`vo_token`) and attached via Axios request interceptor.
- On app load, if a token exists, `AuthContext` calls `GET /auth/me` while displaying a full-page spinner before rendering protected routes.
- A `401` response when a token was sent clears the session and redirects to `/login` with a session-expired notice.
- `<ProtectedRoute roles={[...]}>` redirects guests to `/login?next=<internal-path>` (validated by `safeRedirect` to block open redirects) and shows a friendly `403` screen when logged in with an unauthorized role.
- Backend APIs enforce all role checks independently; frontend route guards and sidebar filtering are UX conveniences.

## Pages by Role
- **Public (Guest & All Roles):** `/`, `/products/:id`, `/bulk-enquiry`, `/cart`, `/login`, `/register`
- **Customer (`CUSTOMER`):** `/checkout`, `/order-success/:id`, `/orders`, `/orders/:id`
- **Sales (`SALES`):** `/admin/leads` (Mini CRM; sidebar shows only `Leads`)
- **Admin (`ADMIN`):** `/admin` (Dashboard), `/admin/products`, `/admin/categories`, `/admin/orders`, `/admin/leads`
