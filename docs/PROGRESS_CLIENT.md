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
- **PART F2 – Product catalogue**:
  - Created `src/context/CartContext.jsx` (in-memory stub for F2) and `src/hooks/useCart.js`.
  - Created `src/components/ProductImage.jsx` (square `object-cover` with broken-image fallback) and `src/components/ProductCard.jsx` (2-line clamp, `formatPaise`, `'Out of stock'` red / `'Only N left'` amber badges, quick Add to cart).
  - Implemented `src/pages/HomePage.jsx` (compact hero, 400ms debounced search synced with URL `?search=&category=&page=`, category chips, React Query `keepPreviousData`, skeleton grid, error `'Try again'`, empty `'No products found'` + `'Clear filters'`, auto-reset when `page > totalPages`, responsive 2/3/4 column grid).
  - Implemented `src/pages/ProductDetailPage.jsx` (breadcrumb, large image, category link, `QuantityStepper` capped at `1..stock`, Add to cart + toast, `404` view).
  - Wired `/products/:id` in `App.jsx` and synced navbar search + cart badge in `StoreLayout.jsx`.
  - Added `src/tests/f2.test.jsx` (4 passing Vitest tests) and extended `tests/contract.smoke.mjs`.
- **PART F3 – Cart and checkout (COD)**:
  - Upgraded `src/context/CartContext.jsx` to persist `[{ productId, qty }]` in `localStorage` (`vo_cart`), clamp `qty` `1..99`, reset corrupted storage, sync across tabs via `storage` event, and track `seenPrices`.
  - Created `src/constants/indianStates.js` and `src/utils/validators.js` (`indianPhoneSchema`, `pincodeSchema`, `addressSchema`, `rupeesToPaise`).
  - Created `src/pages/CartPage.jsx` (refreshes lines via `GET /products?ids=...`, flags unavailable / out-of-stock / price-changed, auto-reduces `qty > stock`, blocks staff accounts).
  - Created `src/pages/CheckoutPage.jsx` (prefills last address from `localStorage`, single `Idempotency-Key` ref per attempt, `409 OUT_OF_STOCK` with `'Update my cart'`, `400` field mapping, COD order placement) and `src/pages/OrderSuccessPage.jsx` (fetches `GET /orders/:id` on load/refresh).
  - Added `src/tests/f3.test.jsx` (4 passing Vitest tests) and extended `tests/contract.smoke.mjs`.
- **PART F4 – Online payment (Stripe) & My Orders**:
  - Enabled `Pay online (Stripe)` in `src/pages/CheckoutPage.jsx` (clears cart and redirects via `window.location.assign(checkout.url)`).
  - Updated `src/pages/OrderSuccessPage.jsx` to poll `GET /orders/:id` every 3s for up to 60s (pausing when tab hidden, stopping on status change, showing fallback message at 60s).
  - Created `src/pages/MyOrdersPage.jsx` (`/orders`, paginated newest first) and `src/pages/OrderDetailPage.jsx` (`/orders/:id`, status timeline, retry `Pay now` + `expiresAt` countdown, `409 ORDER_EXPIRED` handling, `Cancel order` confirm dialog, `refundRequired` notice).
  - Added `src/tests/f4.test.jsx` (4 passing Vitest tests) and extended `tests/contract.smoke.mjs`.
- **PART F5 – Bulk Order Enquiry (/bulk-enquiry)**:
  - Created `src/pages/BulkEnquiryPage.jsx` (2-column desktop layout, `react-hook-form` + `zod`, prefills logged-in `name`/`email`, product dropdown from `GET /products?pageSize=50` with fallback if query fails, `1000`-char counter, hidden `website` honeypot, `429` rate-limit message, `400` field mapping, thank-you card + reset).
  - Mounted `/bulk-enquiry` in `src/App.jsx`.
  - Added `src/tests/f5.test.jsx` (2 passing Vitest tests) and extended `tests/contract.smoke.mjs`.
- **PART F6 – Admin shell, dashboard, products and categories**:
  - Updated `src/layouts/AdminLayout.jsx` (role-aware sidebar: ADMIN sees Dashboard, Products, Categories, Orders, Leads; SALES sees only Leads) and `src/App.jsx` (protected `/admin/products`, `/admin/categories`, `/admin/orders` for `ADMIN` only; `/admin/leads` for `ADMIN` and `SALES`).
  - Implemented `src/pages/admin/AdminDashboardPage.jsx` (3 stat cards: Orders today, Revenue this month via `formatPaise`, New leads; loading skeletons; retry on error; links to sections).
  - Implemented `src/pages/admin/AdminProductsPage.jsx` and `src/components/admin/ProductFormModal.jsx` (search + category filter + pagination, Inactive / Low stock / Out of stock badges, Add/Edit modal with `react-hook-form` + `zod`, rupees-to-paise via `Math.round(rupees * 100)`, live image preview, initial stock on create only, `-`/`+` & `Adjust stock` popover calling `PATCH /admin/products/:id/stock { delta }` with 409 `'Stock cannot go below 0'`, Deactivate confirm dialog & Reactivate).
  - Implemented `src/pages/admin/AdminCategoriesPage.jsx` (inline add, inline rename, delete with confirm dialog and 409 `'category still has products'` handling).
  - Added `src/tests/f6.test.jsx` (4 passing Vitest tests).
- **PART F7 – Admin orders (/admin/orders)**:
  - Updated `src/components/ui/Drawer.jsx` with configurable `widthClass`.
  - Implemented `src/pages/admin/AdminOrdersPage.jsx` (status filter tabs, debounced search, pagination, red `'Refund needed'` badge, order detail Drawer with customer, address, items, payment details, timestamps, strict state-machine actions: `PENDING` COD-only `'Mark as paid'` + `'Cancel'`, `PAID` `'Mark shipped'` + `'Cancel'`, `SHIPPED` `'Mark delivered'` + `'Cancel'`, Cancel `ConfirmDialog`, `409` conflict/invalid-transition toast + refetch, per-tab empty state).
  - Added `src/tests/f7.test.jsx` (2 passing Vitest tests).
- **PART F8 – Mini CRM screens (/admin/leads)**:
  - Added `todayIstDateString()` in `src/utils/format.js`.
  - Implemented `src/pages/admin/AdminLeadsPage.jsx` and `src/components/admin/LeadDetailDrawer.jsx` (`Today's follow-ups` with `Due today` and `Overdue` lists + empty state, status tabs, debounced search, pagination, desktop table / mobile cards, one-click `Mark contacted`, Drawer with `tel:` / `mailto:` / `wa.me/91` links, immediate status save, IST `min=today` & clearable follow-up date, optimistic UI with rollback on error, system vs human notes timeline with `whitespace-pre-wrap` plain-text rendering, `Add note` with `Ctrl+Enter` submit, and `refetchOnWindowFocus`).
  - Added `src/tests/f8.test.jsx` (2 passing Vitest tests).
- **PART F9 – Polish, responsiveness and deploy readiness**:
  - Added `src/hooks/useFocusTrap.js` and wired focus trapping + Escape handling into `Modal.jsx` and `Drawer.jsx` (plus full-screen mobile drawers).
  - Wired `aria-invalid` and `aria-describedby` error linking across `FormField.jsx`, `Input.jsx`, `Select.jsx`, and `Textarea.jsx`.
  - Added `width`/`height` attributes alongside `loading="lazy"` in `ProductImage.jsx`, `useMemo` cleanup in `CartPage.jsx`, and `min-h-[40px]` tap targets on filter tabs.
  - Lazy-loaded all `/admin/*` routes via `React.lazy` + `<Suspense>` in `App.jsx` so `npm run build` passes with zero chunk-size warnings.
  - Added `client/vercel.json` (SPA rewrite) and `client/README.md`.

## CURRENT STATE
- All frontend parts F0 through F9 are complete and passing (`npm run build`, `npm run lint`, and `npm test`).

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
