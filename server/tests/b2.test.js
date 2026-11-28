import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import 'dotenv/config';
import { prisma } from '../src/config/prisma.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  categoryIds: [],
  productIds: [],
  orderIds: [],
  leadIds: [],
  webhookEventIds: [],
};

describe('PART B2 - Database schema (Prisma + Supabase PostgreSQL)', () => {
  after(async () => {
    // Clean up in reverse dependency order so Restrict FKs don't block cleanup.
    if (created.orderIds.length) {
      await prisma.order.deleteMany({ where: { id: { in: created.orderIds } } });
    }
    if (created.leadIds.length) {
      await prisma.lead.deleteMany({ where: { id: { in: created.leadIds } } });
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
    if (created.webhookEventIds.length) {
      await prisma.processedWebhookEvent.deleteMany({
        where: { eventId: { in: created.webhookEventIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('1. Prisma client singleton connects through the pooler', async () => {
    const rows = await prisma.$queryRaw`SELECT 1 AS ok`;
    assert.equal(rows[0].ok, 1);
  });

  it('2. Every table and expected column exists in public schema', async () => {
    const expectedColumns = {
      User: ['id', 'name', 'email', 'passwordHash', 'role', 'isActive', 'createdAt', 'updatedAt'],
      Category: ['id', 'name', 'createdAt', 'updatedAt'],
      Product: [
        'id', 'name', 'description', 'pricePaise', 'imageUrl', 'stock',
        'isActive', 'categoryId', 'createdAt', 'updatedAt',
      ],
      Order: [
        'id', 'userId', 'status', 'paymentMethod', 'totalPaise',
        'addrFullName', 'addrPhone', 'addrLine1', 'addrLine2', 'addrCity', 'addrState', 'addrPincode',
        'stripeSessionId', 'stripePaymentIntentId', 'idempotencyKey',
        'paidAt', 'cancelledAt', 'expiresAt', 'stockReturned', 'refundRequired',
        'createdAt', 'updatedAt',
      ],
      OrderItem: ['id', 'orderId', 'productId', 'name', 'pricePaise', 'qty'],
      Lead: [
        'id', 'name', 'phone', 'email', 'productId', 'productName',
        'quantity', 'message', 'status', 'followUpDate', 'createdAt', 'updatedAt',
      ],
      LeadNote: ['id', 'leadId', 'authorId', 'text', 'isSystem', 'createdAt'],
      ProcessedWebhookEvent: ['eventId', 'createdAt'],
    };

    const rows = await prisma.$queryRaw`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
    `;

    const byTable = new Map();
    for (const r of rows) {
      if (!byTable.has(r.table_name)) byTable.set(r.table_name, new Set());
      byTable.get(r.table_name).add(r.column_name);
    }

    for (const [table, cols] of Object.entries(expectedColumns)) {
      const actualCols = byTable.get(table);
      assert.ok(actualCols, `Table ${table} missing`);
      for (const col of cols) {
        assert.ok(actualCols.has(col), `Column ${table}.${col} missing`);
      }
    }
  });

  it('3. CHECK constraints reject stock -1, price 0, qty 0, quantity 0, and negative total', async () => {
    const cat = await prisma.category.create({ data: { name: `b2-cat-${runId}` } });
    created.categoryIds.push(cat.id);

    const user = await prisma.user.create({
      data: {
        name: 'B2 Test User',
        email: `b2-check-${runId}@example.com`,
        passwordHash: 'hash',
      },
    });
    created.userIds.push(user.id);

    await assert.rejects(
      prisma.product.create({
        data: {
          name: 'Bad Stock',
          description: 'desc',
          pricePaise: 1000,
          imageUrl: 'https://example.com/a.jpg',
          stock: -1,
          categoryId: cat.id,
        },
      })
    );

    await assert.rejects(
      prisma.product.create({
        data: {
          name: 'Bad Price',
          description: 'desc',
          pricePaise: 0,
          imageUrl: 'https://example.com/a.jpg',
          stock: 5,
          categoryId: cat.id,
        },
      })
    );

    const prod = await prisma.product.create({
      data: {
        name: 'Valid Product',
        description: 'desc',
        pricePaise: 5000,
        imageUrl: 'https://example.com/a.jpg',
        stock: 10,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    await assert.rejects(
      prisma.order.create({
        data: {
          userId: user.id,
          paymentMethod: 'COD',
          totalPaise: -1,
          addrFullName: 'Test',
          addrPhone: '9999999999',
          addrLine1: 'Line 1',
          addrCity: 'Virar',
          addrState: 'MH',
          addrPincode: '401303',
        },
      })
    );

    const order = await prisma.order.create({
      data: {
        userId: user.id,
        paymentMethod: 'COD',
        totalPaise: 5000,
        addrFullName: 'Test',
        addrPhone: '9999999999',
        addrLine1: 'Line 1',
        addrCity: 'Virar',
        addrState: 'MH',
        addrPincode: '401303',
      },
    });
    created.orderIds.push(order.id);

    await assert.rejects(
      prisma.orderItem.create({
        data: {
          orderId: order.id,
          productId: prod.id,
          name: prod.name,
          pricePaise: prod.pricePaise,
          qty: 0,
        },
      })
    );

    await assert.rejects(
      prisma.lead.create({
        data: {
          name: 'Lead',
          phone: '9999999999',
          email: 'lead@example.com',
          quantity: 0,
        },
      })
    );
  });

  it('4. Unique constraints reject duplicate email, idempotencyKey per user, stripeSessionId, stripePaymentIntentId, webhook eventId', async () => {
    const email = `b2-uniq-${runId}@example.com`;
    const user = await prisma.user.create({
      data: { name: 'Unique User', email, passwordHash: 'hash' },
    });
    created.userIds.push(user.id);

    await assert.rejects(
      prisma.user.create({ data: { name: 'Dup User', email, passwordHash: 'hash' } }),
      (err) => err.code === 'P2002'
    );

    const baseAddr = {
      addrFullName: 'Test',
      addrPhone: '9999999999',
      addrLine1: 'Line 1',
      addrCity: 'Virar',
      addrState: 'MH',
      addrPincode: '401303',
    };

    const idemKey = `idem-${runId}`;
    const sessId = `cs_test_${runId}`;
    const piId = `pi_test_${runId}`;

    const o1 = await prisma.order.create({
      data: {
        userId: user.id,
        paymentMethod: 'ONLINE',
        totalPaise: 1000,
        idempotencyKey: idemKey,
        stripeSessionId: sessId,
        stripePaymentIntentId: piId,
        ...baseAddr,
      },
    });
    created.orderIds.push(o1.id);

    await assert.rejects(
      prisma.order.create({
        data: {
          userId: user.id,
          paymentMethod: 'ONLINE',
          totalPaise: 1000,
          idempotencyKey: idemKey,
          ...baseAddr,
        },
      }),
      (err) => err.code === 'P2002'
    );

    await assert.rejects(
      prisma.order.create({
        data: {
          userId: user.id,
          paymentMethod: 'ONLINE',
          totalPaise: 1000,
          stripeSessionId: sessId,
          ...baseAddr,
        },
      }),
      (err) => err.code === 'P2002'
    );

    await assert.rejects(
      prisma.order.create({
        data: {
          userId: user.id,
          paymentMethod: 'ONLINE',
          totalPaise: 1000,
          stripePaymentIntentId: piId,
          ...baseAddr,
        },
      }),
      (err) => err.code === 'P2002'
    );

    const evtId = `evt_test_${runId}`;
    await prisma.processedWebhookEvent.create({ data: { eventId: evtId } });
    created.webhookEventIds.push(evtId);

    await assert.rejects(
      prisma.processedWebhookEvent.create({ data: { eventId: evtId } }),
      (err) => err.code === 'P2002'
    );
  });

  it('5. Foreign keys: Restrict blocks deleting category with products or product in order; Cascade removes OrderItems on Order delete', async () => {
    const cat = await prisma.category.create({ data: { name: `b2-fk-cat-${runId}` } });
    created.categoryIds.push(cat.id);

    const prod = await prisma.product.create({
      data: {
        name: 'FK Product',
        description: 'desc',
        pricePaise: 2500,
        imageUrl: 'https://example.com/p.jpg',
        stock: 5,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    // Restrict: cannot delete Category that has Products
    await assert.rejects(prisma.category.delete({ where: { id: cat.id } }));

    const user = await prisma.user.create({
      data: {
        name: 'FK User',
        email: `b2-fk-${runId}@example.com`,
        passwordHash: 'hash',
      },
    });
    created.userIds.push(user.id);

    const order = await prisma.order.create({
      data: {
        userId: user.id,
        paymentMethod: 'COD',
        totalPaise: 2500,
        addrFullName: 'Test',
        addrPhone: '9999999999',
        addrLine1: 'Line 1',
        addrCity: 'Virar',
        addrState: 'MH',
        addrPincode: '401303',
        items: {
          create: {
            productId: prod.id,
            name: prod.name,
            pricePaise: prod.pricePaise,
            qty: 1,
          },
        },
      },
    });

    // Restrict: cannot delete Product referenced by OrderItem
    await assert.rejects(prisma.product.delete({ where: { id: prod.id } }));

    // Cascade: deleting Order removes its OrderItems
    await prisma.order.delete({ where: { id: order.id } });
    const remainingItems = await prisma.orderItem.findMany({ where: { orderId: order.id } });
    assert.equal(remainingItems.length, 0);
  });

  it('6. Row Level Security is enabled on EVERY application table', async () => {
    const expectedTables = [
      'User',
      'Category',
      'Product',
      'Order',
      'OrderItem',
      'Lead',
      'LeadNote',
      'ProcessedWebhookEvent',
    ];

    const rows = await prisma.$queryRaw`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename != '_prisma_migrations'
    `;

    const rlsMap = new Map(rows.map((r) => [r.tablename, r.rowsecurity]));
    for (const table of expectedTables) {
      assert.equal(rlsMap.get(table), true, `RLS is not enabled on ${table}`);
    }
  });
});
