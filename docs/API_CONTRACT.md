# Virar Organics API Contract (v1)
Base URL: {API_URL}/api   (local example: http://localhost:5000/api)
Format: JSON. Auth header: Authorization: Bearer <jwt>  (jwt comes from login/register).
IDs: UUID strings. Datetimes: ISO 8601 UTC strings. followUpDate is a date only: YYYY-MM-DD (an IST calendar date).
Money: ALWAYS integer paise (Rs 120.50 = 12050). Field names end in Paise. The frontend formats rupees.

Enums
  Role: CUSTOMER | ADMIN | SALES
  OrderStatus: PENDING | PAID | SHIPPED | DELIVERED | CANCELLED
  PaymentMethod: COD | ONLINE
  LeadStatus: NEW | CONTACTED | CONVERTED | LOST

Errors (every non-2xx response)
  { message: string, code?: string, details?: [{ field, message }], ...extra }
  400 VALIDATION_ERROR (details filled) | 401 UNAUTHORIZED | 403 FORBIDDEN | 404 NOT_FOUND
  409 OUT_OF_STOCK (extra: items:[{productId,name,requested,available}])
  409 ORDER_EXPIRED | 409 INVALID_TRANSITION | 409 CONFLICT | 409 EMAIL_TAKEN
  429 RATE_LIMITED | 502 PAYMENT_PROVIDER_ERROR | 500 INTERNAL_ERROR
Lists: { items: [...], page, pageSize, total }   (page starts at 1; pageSize default 12, max 50)

Objects
  User: { id, name, email, role }
  Category: { id, name }
  Product: { id, name, description, pricePaise, imageUrl, stock, inStock, isActive, category: {id,name} }
  OrderItem: { productId, name, pricePaise, qty }
  Address: { fullName, phone, line1, line2?, city, state, pincode }
  Order: { id, status, paymentMethod, totalPaise, address: Address, items: [OrderItem], createdAt, paidAt|null, expiresAt|null, refundRequired, customer?: {id,name,email} (admin endpoints only) }
  Lead: { id, name, phone, email, productId|null, productName|null, quantity, message, status, followUpDate|null, createdAt, updatedAt }
  LeadNote: { id, text, isSystem, createdAt, author: {id,name}|null }
  CheckoutPayload: { url }   (the Stripe Checkout page the browser is redirected to)

Auth
  POST /auth/register  public   body {name,email,password(min 8)} -> 201 {token,user}   (always creates CUSTOMER)
  POST /auth/login     public   body {email,password} -> 200 {token,user}
  GET  /auth/me        logged-in -> {user}

Catalog (public)
  GET /categories -> {items:[Category]}
  GET /products?search=&categoryId=&page=&pageSize=&ids=a,b,c -> list of Product (active only; ids = up to 50 ids, used by the cart to refresh prices/stock)
  GET /products/:id -> {product}   (404 if missing or inactive)

Bulk Order Enquiry (public) -> becomes a Lead
  POST /leads  body {name,phone,email,productId?,quantity,message?,website?} -> 201 {id,message}
  (website = hidden honeypot field, must stay empty)

Orders (role CUSTOMER)
  POST /orders   header Idempotency-Key: <uuid> (optional, recommended)
     body {items:[{productId,qty}], address:Address, paymentMethod}
     -> 201 {order, checkout?: CheckoutPayload}   (checkout only when paymentMethod=ONLINE)
     -> 200 {order, checkout?}  when the same Idempotency-Key was already used (returns the existing order)
     -> 409 OUT_OF_STOCK
  GET  /orders/my?page=&pageSize=   -> list of Order (own only, newest first)
  GET  /orders/:id                  -> {order}   (own only, else 404)
  POST /orders/:id/pay         -> {checkout}  (retry payment for own PENDING ONLINE order; 409 ORDER_EXPIRED)
  POST /orders/:id/cancel           -> {order}     (own PENDING order only; returns stock)
  (No verify endpoint with Stripe: the webhook marks orders paid; after paying the browser only polls GET /orders/:id)

Admin (role ADMIN)
  GET    /admin/dashboard -> {ordersToday, revenueThisMonthPaise, newLeads}
  GET    /admin/products?search=&categoryId=&page=&pageSize= -> list of Product (includes inactive)
  POST   /admin/products  body {name,description,pricePaise,categoryId,imageUrl,stock} -> 201 {product}
  PATCH  /admin/products/:id  body any of {name,description,pricePaise,categoryId,imageUrl,isActive} -> {product}
  PATCH  /admin/products/:id/stock  body {delta:int} -> {product}   (atomic; 409 CONFLICT if result would be below 0)
  DELETE /admin/products/:id -> {product}   (soft delete: isActive=false)
  GET/POST /admin/categories ; PATCH/DELETE /admin/categories/:id   body {name}   (delete -> 409 CONFLICT if it still has products)
  GET    /admin/orders?status=&search=&page=&pageSize= -> list of Order (with customer)
  GET    /admin/orders/:id -> {order}
  PATCH  /admin/orders/:id/status  body {status} -> {order}
     Allowed: PENDING->PAID (COD orders only), PENDING->CANCELLED, PAID->SHIPPED, PAID->CANCELLED, SHIPPED->DELIVERED, SHIPPED->CANCELLED.
     Anything else -> 409 INVALID_TRANSITION. CANCELLED returns the stock exactly once.
  POST   /admin/users  body {name,email,password,role:'SALES'} -> 201 {user}   (optional)

CRM (roles ADMIN and SALES)
  GET   /leads?status=&search=&page=&pageSize= -> list of Lead (newest first)
  GET   /leads/today -> {today:[Lead], overdue:[Lead]}   (followUpDate = today IST / before today IST; excludes CONVERTED and LOST)
  GET   /leads/:id -> {lead, notes:[LeadNote]}   (newest note first)
  PATCH /leads/:id  body {status?, followUpDate?: 'YYYY-MM-DD'|null} -> {lead}   (a status change also adds a system note)
  POST  /leads/:id/notes  body {text (1..1000 chars)} -> 201 {note}

Webhook (backend only – the frontend never calls it)
  POST /webhooks/stripe   raw body, signature in header stripe-signature