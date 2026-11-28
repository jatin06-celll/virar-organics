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
};

const VALID_ADDRESS = {
  fullName: 'Concurrency Tester',
  phone: '9876543210',
  line1: '10 Test Lane, Virar',
  city: 'Virar',
  state: 'Maharashtra',
  pincode: '401303',
};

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

    const cat = await prisma.category.create({ data: { name: `conc-cat-${runId}` } });
    created.categoryIds.push(cat.id);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const buyers = [];
    for (let i = 0; i < 10; i++) {
      const user = await prisma.user.create({
        data: {
          name: `Buyer ${i + 1}`,
          email: `conc-buyer-${i}-${runId}@example.com`,
          passwordHash,
          role: 'CUSTOMER',
        },
      });
      created.userIds.push(user.id);
      const token = jwt.sign({ sub: user.id }, env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '1h',
      });
      buyers.push({ user, token });
    }

    const p1 = await prisma.product.create({
      data: {
        name: `Conc Last Item ${runId}`,
        description: 'Stock 1',
        pricePaise: 10000,
        imageUrl: '',
        stock: 1,
        categoryId: cat.id,
      },
    });
    const p5 = await prisma.product.create({
      data: {
        name: `Conc Five Items ${runId}`,
        description: 'Stock 5',
        pricePaise: 10000,
        imageUrl: '',
        stock: 5,
        categoryId: cat.id,
      },
    });
    const pA = await prisma.product.create({
      data: {
        name: `Conc Deadlock A ${runId}`,
        description: 'Stock 50',
        pricePaise: 10000,
        imageUrl: '',
        stock: 50,
        categoryId: cat.id,
      },
    });
    const pB = await prisma.product.create({
      data: {
        name: `Conc Deadlock B ${runId}`,
        description: 'Stock 50',
        pricePaise: 10000,
        imageUrl: '',
        stock: 50,
        categoryId: cat.id,
      },
    });
    created.productIds.push(p1.id, p5.id, pA.id, pB.id);

    // Scenario 1: 10 parallel buyers for stock=1
    const res1 = await Promise.all(
      buyers.map(({ token }) =>
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            items: [{ productId: p1.id, qty: 1 }],
            address: VALID_ADDRESS,
            paymentMethod: 'COD',
          }),
        })
      )
    );
    const s1 = res1.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
    const finalStock1 = (await prisma.product.findUnique({ where: { id: p1.id } })).stock;
    const pass1 = s1[201] === 1 && s1[409] === 9 && finalStock1 === 0;

    // Scenario 2: 10 parallel buyers for stock=5
    const res2 = await Promise.all(
      buyers.map(({ token }) =>
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            items: [{ productId: p5.id, qty: 1 }],
            address: VALID_ADDRESS,
            paymentMethod: 'COD',
          }),
        })
      )
    );
    const s2 = res2.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
    const finalStock5 = (await prisma.product.findUnique({ where: { id: p5.id } })).stock;
    const pass2 = s2[201] === 5 && s2[409] === 5 && finalStock5 === 0;

    // Scenario 3: 20 parallel opposite-order carts [A,B] and [B,A]
    const res3 = await Promise.all(
      Array.from({ length: 20 }, (_, i) => {
        const { token } = buyers[i % buyers.length];
        const items =
          i % 2 === 0
            ? [
                { productId: pA.id, qty: 1 },
                { productId: pB.id, qty: 1 },
              ]
            : [
                { productId: pB.id, qty: 1 },
                { productId: pA.id, qty: 1 },
              ];
        return fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ items, address: VALID_ADDRESS, paymentMethod: 'COD' }),
        });
      })
    );
    const s3 = res3.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
    const finalA = (await prisma.product.findUnique({ where: { id: pA.id } })).stock;
    const finalB = (await prisma.product.findUnique({ where: { id: pB.id } })).stock;
    const pass3 = (s3[500] || 0) === 0 && s3[201] === 20 && finalA === 30 && finalB === 30;

    const rows = [
      {
        Scenario: '10 buyers vs stock 1',
        Expected: '1x201, 9x409, stock=0',
        Actual: `${s1[201] || 0}x201, ${s1[409] || 0}x409, stock=${finalStock1}`,
        Result: pass1 ? 'PASS' : 'FAIL',
      },
      {
        Scenario: '10 buyers vs stock 5',
        Expected: '5x201, 5x409, stock=0',
        Actual: `${s2[201] || 0}x201, ${s2[409] || 0}x409, stock=${finalStock5}`,
        Result: pass2 ? 'PASS' : 'FAIL',
      },
      {
        Scenario: '20 opposite carts [A,B]/[B,A]',
        Expected: '20x201, 0x500, A=30, B=30',
        Actual: `${s3[201] || 0}x201, ${s3[500] || 0}x500, A=${finalA}, B=${finalB}`,
        Result: pass3 ? 'PASS' : 'FAIL',
      },
    ];

    console.table(rows);
    if (!pass1 || !pass2 || !pass3) {
      exitCode = 1;
    }
  } finally {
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
