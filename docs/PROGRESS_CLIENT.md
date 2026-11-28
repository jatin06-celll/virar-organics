# Virar Organics — Client Progress Log

## DONE SO FAR
- **PART F0 – Project setup and design system**:
  - Scaffolded `/client` with Vite + React (JavaScript), Tailwind CSS, `react-router-dom`, `axios`, `@tanstack/react-query`, `react-hook-form`, `zod`, `@hookform/resolvers`, `lucide-react`, `react-hot-toast`, ESLint 9, and Vitest + React Testing Library.
  - Configured Tailwind theme in `tailwind.config.js` (fresh green primary scale `#3E9B5F`/`#2F7D4B`/`#25643B`, warm amber accent `#E8A33D`, warm off-white canvas `#FBFAF6`, border `#E8E5DC`, Inter font, `.price-tabular`).
  - Created `src/utils/format.js` (`formatPaise`, IST `formatDate`, IST `formatDateTime`), `src/utils/cn.js`, `src/hooks/useDebounce.js`, and `src/hooks/usePageTitle.js`.
  - Created reusable UI components in `src/components/ui/`: `Button`, `Input`, `Select`, `Textarea`, `FormField`, `Card`, `Badge`, `StatusBadge`, `Modal`, `ConfirmDialog`, `Drawer`, `Spinner`, `Skeleton`, `EmptyState`, `Pagination`, `PageHeader`, `Table`, `QuantityStepper`.
  - Created `ErrorBoundary`, `StoreLayout`, `AdminLayout`, `HomePage`, `NotFoundPage`, and dev-only `/_styleguide` page.
  - Added `src/tests/f0.test.jsx` (7 passing Vitest tests).
- **PART F1 – API layer, auth and route guards**:
  - Created `src/api/client.js` (Axios instance with `VITE_API_URL`, Bearer token interceptor, 401 session-expired handler when token was sent, and normalized `ApiError` `{ status, message, code, details, extra }`) plus domain modules `src/api/auth.js`, `products.js`, `orders.js`, `leads.js`, and `admin.js`.
  - Created `src/context/AuthContext.jsx`, `src/hooks/useAuth.js`, `src/utils/safeRedirect.js` (open-redirect prevention), and `src/components/ProtectedRoute.jsx` (full-page spinner during `/auth/me`, `/login?next=...` redirect, friendly no-access screen).
  - Created `src/pages/LoginPage.jsx` and `src/pages/RegisterPage.jsx` (`react-hook-form` + `zod`, password visibility toggle, double-submit prevention, role-based redirect) and placeholder `/admin` & `/admin/leads` pages.
  - Updated `StoreLayout` and `AdminLayout` to react to auth state and role.
  - Added `src/tests/f1.test.jsx` (5 passing Vitest tests) and `tests/contract.smoke.mjs` (live backend smoke check).

## CURRENT STATE
- Auth, API layer, route guards, Login/Register pages, and role-aware navigation are in place and tested (`npm run build`, `npm run lint`, `npm test`, and `contract.smoke.mjs`).
- Public Storefront, Product Detail, Bulk Enquiry, Cart, Checkout, My Orders, Admin, and CRM pages remain (F2–F7).

## LOCKED - DO NOT CHANGE
- API shapes in `docs/API_ACTUAL.md` (wins over `docs/API_CONTRACT.md` if they differ).
- Money: always integer paise on the wire; formatted to rupees on the frontend via `formatPaise`.
- Roles: `CUSTOMER`, `ADMIN`, `SALES` (server enforces; UI only hides).
- Order transitions: `PENDING -> PAID` (COD only) / `CANCELLED`, `PAID -> SHIPPED` / `CANCELLED`, `SHIPPED -> DELIVERED` / `CANCELLED`.
- Admin stock changes: only by delta (`PATCH /admin/products/:id/stock`).
- Design tokens: green primary (`#3E9B5F` / `#2F7D4B`), amber accent (`#E8A33D`), warm off-white `#FBFAF6`, `#E8E5DC` border, Inter font, `rounded-xl` cards, `rounded-lg` inputs/buttons.

## ASSUMPTIONS
- `client/.env` sets `VITE_API_URL=http://localhost:5000/api` for local development against the real `/server` backend (MSW skipped per project instructions).
- `Button` enforces `min-h-[40px]` across all sizes for touch-friendly targets.

## KNOWN GAPS AND TODO
- Storefront & Product Detail (F2), Bulk Enquiry (F3), Cart & Checkout (F4), My Orders & Stripe Return (F5), Admin & CRM panels (F6–F7).

## BUGS FIXED
- None yet.
