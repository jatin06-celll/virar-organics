import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  categoryIds: [],
  productIds: [],
  leadIds: [],
};

let ipCounter = 1;
function nextIp() {
  return `10.77.0.${ipCounter++}`;
}

async function main() {
  let server = null;
  let baseUrl = process.env.SERVER_URL;
  let exitCode = 0;

  try {
    if (!baseUrl) {
      await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });
    }

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const makeUser = async (label, role) => {
      const user = await prisma.user.create({
        data: {
          name: `RoleMatrix ${label}`,
          email: `rm-${label}-${runId}@example.com`,
          passwordHash,
          role,
        },
      });
      created.userIds.push(user.id);
      const token = jwt.sign({ sub: user.id }, env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '1h',
      });
      return { user, token };
    };

    const cust = await makeUser('cust1', 'CUSTOMER');
    const otherCust = await makeUser('cust2', 'CUSTOMER');
    const sales = await makeUser('sales', 'SALES');
    const admin = await makeUser('admin', 'ADMIN');

    const cat = await prisma.category.create({ data: { name: `rm-cat-${runId}` } });
    const emptyCat = await prisma.category.create({ data: { name: `rm-empty-${runId}` } });
    created.categoryIds.push(cat.id, emptyCat.id);

    const prod = await prisma.product.create({
      data: {
        name: `rm-prod-${runId}`,
        description: 'Role matrix product',
        pricePaise: 10000,
        imageUrl: '',
        stock: 50,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    const otherOrder = await prisma.order.create({
      data: {
        userId: otherCust.user.id,
        paymentMethod: 'COD',
        status: 'PENDING',
        totalPaise: 10000,
        addrFullName: 'Other User',
        addrPhone: '9876543210',
        addrLine1: '123 Road, Virar',
        addrCity: 'Virar',
        addrState: 'Maharashtra',
        addrPincode: '401303',
        items: {
          create: { productId: prod.id, name: prod.name, pricePaise: 10000, qty: 1 },
        },
      },
    });

    const lead = await prisma.lead.create({
      data: {
        name: 'RM Lead',
        phone: '9876543210',
        email: `rm-lead-${runId}@example.com`,
        quantity: 10,
      },
    });
    created.leadIds.push(lead.id);

    const orderPayload = {
      items: [{ productId: prod.id, qty: 1 }],
      address: {
        fullName: 'Cust User',
        phone: '9876543210',
        line1: '123 Road, Virar',
        city: 'Virar',
        state: 'Maharashtra',
        pincode: '401303',
      },
      paymentMethod: 'COD',
    };

    const actors = {
      guest: null,
      customer: cust.token,
      sales: sales.token,
      admin: admin.token,
    };

    const checks = [
      {
        name: 'GET /api/auth/me',
        method: 'GET',
        path: '/api/auth/me',
        expected: { guest: 401, customer: 200, sales: 200, admin: 200 },
      },
      {
        name: 'GET /api/categories',
        method: 'GET',
        path: '/api/categories',
        expected: { guest: 200, customer: 200, sales: 200, admin: 200 },
      },
      {
        name: 'GET /api/products',
        method: 'GET',
        path: '/api/products',
        expected: { guest: 200, customer: 200, sales: 200, admin: 200 },
      },
      {
        name: 'GET /api/products/:id',
        method: 'GET',
        path: `/api/products/${prod.id}`,
        expected: { guest: 200, customer: 200, sales: 200, admin: 200 },
      },
      {
        name: 'POST /api/leads (public)',
        method: 'POST',
        path: '/api/leads',
        body: { name: 'Public Lead', phone: '9876543210', email: `pub-${runId}@example.com`, quantity: 5, website: 'bot-skip' },
        expected: { guest: 201, customer: 201, sales: 201, admin: 201 },
      },
      {
        name: 'POST /api/orders',
        method: 'POST',
        path: '/api/orders',
        body: orderPayload,
        expected: { guest: 401, customer: 201, sales: 403, admin: 403 },
      },
      {
        name: 'GET /api/orders/my',
        method: 'GET',
        path: '/api/orders/my',
        expected: { guest: 401, customer: 200, sales: 403, admin: 403 },
      },
      {
        name: 'GET /api/orders/:id (other customer)',
        method: 'GET',
        path: `/api/orders/${otherOrder.id}`,
        expected: { guest: 401, customer: 404, sales: 403, admin: 403 },
      },
      {
        name: 'GET /api/leads (CRM)',
        method: 'GET',
        path: '/api/leads',
        expected: { guest: 401, customer: 403, sales: 200, admin: 200 },
      },
      {
        name: 'GET /api/leads/today',
        method: 'GET',
        path: '/api/leads/today',
        expected: { guest: 401, customer: 403, sales: 200, admin: 200 },
      },
      {
        name: 'GET /api/leads/:id',
        method: 'GET',
        path: `/api/leads/${lead.id}`,
        expected: { guest: 401, customer: 403, sales: 200, admin: 200 },
      },
      {
        name: 'PATCH /api/leads/:id',
        method: 'PATCH',
        path: `/api/leads/${lead.id}`,
        body: { status: 'CONTACTED' },
        expected: { guest: 401, customer: 403, sales: 200, admin: 200 },
      },
      {
        name: 'POST /api/leads/:id/notes',
        method: 'POST',
        path: `/api/leads/${lead.id}/notes`,
        body: { text: 'Matrix check note' },
        expected: { guest: 401, customer: 403, sales: 201, admin: 201 },
      },
      {
        name: 'GET /api/admin/dashboard',
        method: 'GET',
        path: '/api/admin/dashboard',
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'GET /api/admin/products',
        method: 'GET',
        path: '/api/admin/products',
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'GET /api/admin/categories',
        method: 'GET',
        path: '/api/admin/categories',
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'GET /api/admin/orders',
        method: 'GET',
        path: '/api/admin/orders',
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'GET /api/admin/orders/:id',
        method: 'GET',
        path: `/api/admin/orders/${otherOrder.id}`,
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'PATCH /api/admin/orders/:id/status',
        method: 'PATCH',
        path: `/api/admin/orders/${otherOrder.id}/status`,
        body: { status: 'PAID' },
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'PATCH /api/admin/products/:id/stock',
        method: 'PATCH',
        path: `/api/admin/products/${prod.id}/stock`,
        body: { delta: 1 },
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
      {
        name: 'DELETE /api/admin/categories/:id',
        method: 'DELETE',
        path: `/api/admin/categories/${emptyCat.id}`,
        expected: { guest: 401, customer: 403, sales: 403, admin: 200 },
      },
    ];

    const tableRows = [];
    for (const chk of checks) {
      const row = { Endpoint: chk.name };
      let rowPass = true;
      for (const [actor, token] of Object.entries(actors)) {
        const headers = { 'X-Forwarded-For': nextIp() };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (chk.body) headers['Content-Type'] = 'application/json';

        const res = await fetch(`${baseUrl}${chk.path}`, {
          method: chk.method,
          headers,
          body: chk.body ? JSON.stringify(chk.body) : undefined,
        });

        const exp = chk.expected[actor];
        const ok = res.status === exp;
        if (!ok) rowPass = false;
        row[actor.toUpperCase()] = `${res.status}/${exp}`;
      }
      row.Result = rowPass ? 'PASS' : 'FAIL';
      if (!rowPass) exitCode = 1;
      tableRows.push(row);
    }

    console.table(tableRows);
  } finally {
    if (created.leadIds.length) {
      await prisma.lead.deleteMany({ where: { id: { in: created.leadIds } } });
    }
    if (created.userIds.length) {
      await prisma.order.deleteMany({ where: { userId: { in: created.userIds } } });
    }
    if (created.productIds.length) {
      await prisma.product.deleteMany({ where: { id: { in: created.productIds } } });
    }
    if (created.categoryIds.length) {
      await prisma.category.deleteMany({ where: { id: { in: created.categoryIds } } });
    }
    if (created.userIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
