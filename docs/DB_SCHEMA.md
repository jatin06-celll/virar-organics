# Virar Organics — Database Schema (`docs/DB_SCHEMA.md`)

PostgreSQL (hosted on Supabase) managed with **Prisma**.
- **Runtime (`DATABASE_URL`)**: uses Supabase's transaction pooler (port `6543`, `?pgbouncer=true`) so the Node/Express server shares pooled connections safely.
- **Migrations (`DIRECT_URL`)**: uses Supabase's session pooler / direct connection (port `5432`) because Prisma migrations require session-level advisory locks and DDL support.
- **Security (RLS)**: Row Level Security (`ENABLE ROW LEVEL SECURITY`) is enabled on **every table** with **no public policies**. Supabase exposes tables over its public Data API using the `anon` key; with RLS enabled and no policies, `anon` requests can read or write nothing. Our backend connects as the `postgres` role (which bypasses RLS), so Express/Prisma is unaffected.
- **Money**: all monetary values (`pricePaise`, `totalPaise`) are stored as integer **paise** (e.g. `12050` = ₹120.50) to avoid floating-point rounding bugs.

---

## Enums
- **`Role`**: `CUSTOMER`, `ADMIN`, `SALES`
- **`OrderStatus`**: `PENDING`, `PAID`, `SHIPPED`, `DELIVERED`, `CANCELLED`
- **`PaymentMethod`**: `COD`, `ONLINE`
- **`LeadStatus`**: `NEW`, `CONTACTED`, `CONVERTED`, `LOST`

---

## Tables

### 1. `User`
Stores customers, admins, and sales staff.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Non-guessable primary key |
| `name` | `TEXT` | `NOT NULL` | Display name |
| `email` | `TEXT` | `NOT NULL`, `UNIQUE` | Login identifier (always stored lowercase) |
| `passwordHash` | `TEXT` | `NOT NULL` | `bcryptjs` hash; plaintext passwords are never stored |
| `role` | `Role` | `NOT NULL`, `@default(CUSTOMER)` | Server-enforced RBAC (`CUSTOMER`, `ADMIN`, `SALES`) |
| `isActive` | `BOOLEAN` | `NOT NULL`, `@default(true)` | Allows disabling an account without breaking order history |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit timestamp |
| `updatedAt` | `TIMESTAMP` | `NOT NULL`, `@updatedAt` | Audit timestamp |

---

### 2. `Category`
Product categories (e.g., Oils, Honey, Grains).

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Stable identifier |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE` | Prevents duplicate category names |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit timestamp |
| `updatedAt` | `TIMESTAMP` | `NOT NULL`, `@updatedAt` | Audit timestamp |

---

### 3. `Product`
Storefront catalog items.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Stable identifier |
| `name` | `TEXT` | `NOT NULL` | Product title |
| `description` | `TEXT` | `NOT NULL` | Product details |
| `pricePaise` | `INT` | `NOT NULL`, `CHECK ("pricePaise" > 0)` | Integer paise; DB rejects zero/negative prices |
| `imageUrl` | `TEXT` | `NOT NULL` | Product image URL |
| `stock` | `INT` | `NOT NULL`, `CHECK ("stock" >= 0)` | DB-level safety net: stock can never go negative even if code has a bug |
| `isActive` | `BOOLEAN` | `NOT NULL`, `@default(true)` | Soft delete (`DELETE /admin/products/:id` sets `false` so past orders keep valid references) |
| `categoryId` | `TEXT` | `FK -> Category(id) ON DELETE RESTRICT` | Prevents deleting a category that still has products |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit timestamp |
| `updatedAt` | `TIMESTAMP` | `NOT NULL`, `@updatedAt` | Audit timestamp |

Indexes: `(categoryId)`, `(isActive)` for fast catalog filtering.

---

### 4. `Order`
Customer orders for both `COD` and `ONLINE` (Stripe Checkout).

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Stable identifier |
| `userId` | `TEXT` | `FK -> User(id) ON DELETE RESTRICT` | Preserves financial/order records for every user |
| `status` | `OrderStatus` | `NOT NULL`, `@default(PENDING)` | Enforces order lifecycle |
| `paymentMethod` | `PaymentMethod` | `NOT NULL` | `COD` or `ONLINE` |
| `totalPaise` | `INT` | `NOT NULL`, `CHECK ("totalPaise" >= 0)` | Server-computed order total in paise |
| `addrFullName` .. `addrPincode` | `TEXT` | `addrLine2` nullable | Flattened shipping address snapshot at order time |
| `stripeSessionId` | `TEXT` | `NULL`, `UNIQUE` | Links order to Stripe Checkout Session; prevents duplicate session mapping |
| `stripePaymentIntentId` | `TEXT` | `NULL`, `UNIQUE` | Links order to Stripe PaymentIntent for reconciliation/refunds |
| `idempotencyKey` | `TEXT` | `NULL` | Client-provided UUID to prevent duplicate orders on double-click/retries |
| `paidAt` | `TIMESTAMP` | `NULL` | Timestamp when payment was confirmed |
| `cancelledAt` | `TIMESTAMP` | `NULL` | Timestamp when order was cancelled |
| `expiresAt` | `TIMESTAMP` | `NULL` | Expiry deadline for unpaid `ONLINE` orders |
| `stockReturned` | `BOOLEAN` | `NOT NULL`, `@default(false)` | Ensures cancellation returns stock **at most once** |
| `refundRequired` | `BOOLEAN` | `NOT NULL`, `@default(false)` | Flags paid/shipped orders that were cancelled and need manual refund |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit & sorting |
| `updatedAt` | `TIMESTAMP` | `NOT NULL`, `@updatedAt` | Audit timestamp |

Constraints & Indexes:
- `UNIQUE (userId, idempotencyKey)`: prevents duplicate order creation for the same user + idempotency key.
- Indexes on `(userId, createdAt)`, `(status, createdAt)`, and `(status, expiresAt)` for `My Orders`, admin filtering, and expired-order cleanup.

---

### 5. `OrderItem`
Line items belonging to an `Order`.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Row primary key |
| `orderId` | `TEXT` | `FK -> Order(id) ON DELETE CASCADE` | Removing an order cleans up its line items |
| `productId` | `TEXT` | `FK -> Product(id) ON DELETE RESTRICT` | Prevents deleting products referenced by historical orders |
| `name` | `TEXT` | `NOT NULL` | Snapshot of product name at purchase time |
| `pricePaise` | `INT` | `NOT NULL` | Snapshot of unit price at purchase time |
| `qty` | `INT` | `NOT NULL`, `CHECK ("qty" > 0)` | DB rejects zero/negative item quantities |

Constraint: `UNIQUE (orderId, productId)` so each product appears at most once per order.

---

### 6. `Lead`
Bulk order enquiries submitted from the public form and managed in the mini CRM.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Stable identifier |
| `name`, `phone`, `email` | `TEXT` | `NOT NULL` | Prospect contact details |
| `productId` | `TEXT` | `NULL`, `FK -> Product(id) ON DELETE SET NULL` | Optional product interest; kept intact if product is removed |
| `productName` | `TEXT` | `NULL` | Snapshot of product name |
| `quantity` | `INT` | `NOT NULL`, `CHECK ("quantity" > 0)` | DB rejects non-positive bulk quantities |
| `message` | `TEXT` | `NOT NULL`, `@default("")` | Optional enquiry message |
| `status` | `LeadStatus` | `NOT NULL`, `@default(NEW)` | CRM pipeline stage |
| `followUpDate` | `DATE` (`@db.Date`) | `NULL` | Calendar date (`YYYY-MM-DD` IST) without time-zone drift |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit & sorting |
| `updatedAt` | `TIMESTAMP` | `NOT NULL`, `@updatedAt` | Audit timestamp |

Indexes: `(status)` and `(followUpDate)` for CRM filtering and `/leads/today`.

---

### 7. `LeadNote`
Manual sales notes and automatic system notes (e.g. status changes) on a `Lead`.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `id` | `TEXT` (UUID) | `PK`, `@default(uuid())` | Row primary key |
| `leadId` | `TEXT` | `FK -> Lead(id) ON DELETE CASCADE` | Deleting a lead deletes its notes |
| `authorId` | `TEXT` | `NULL`, `FK -> User(id) ON DELETE SET NULL` | Preserves note history if a staff user is removed; `NULL` for system notes |
| `text` | `TEXT` | `NOT NULL` | Note body |
| `isSystem` | `BOOLEAN` | `NOT NULL`, `@default(false)` | Distinguishes auto-generated audit notes from human notes |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Chronological ordering |

---

### 8. `ProcessedWebhookEvent`
Idempotency table for Stripe webhook deliveries.

| Column | Type | Constraints / Default | Why |
| --- | --- | --- | --- |
| `eventId` | `TEXT` | `PK` | Stripe `event.id` (`evt_...`); primary key guarantees each event is processed at most once |
| `createdAt` | `TIMESTAMP` | `NOT NULL`, `@default(now())` | Audit timestamp |
