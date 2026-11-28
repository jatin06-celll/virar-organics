import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma.js';
import { todayIstDateString } from '../src/utils/istDate.js';

const SEED_CATEGORIES = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Grains and Flours' },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Pulses' },
  { id: '00000000-0000-4000-8000-000000000003', name: 'Oils and Ghee' },
  { id: '00000000-0000-4000-8000-000000000004', name: 'Spices and Sweeteners' },
];

const SEED_PRODUCTS = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Khapli Emmer Wheat Flour (5 kg)',
    description: 'Stone-ground ancient Khapli wheat from certified organic farms.',
    pricePaise: 42500,
    imageUrl: 'https://picsum.photos/seed/khapli-wheat/600/600',
    stock: 25,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000001',
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'Indrayani Unpolished Rice (5 kg)',
    description: 'Fragrant sticky Indrayani rice grown in Palghar & Virar belt.',
    pricePaise: 49000,
    imageUrl: 'https://picsum.photos/seed/indrayani-rice/600/600',
    stock: 18,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000001',
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    name: 'Nachni (Finger Millet) Flour (1 kg)',
    description: 'Calcium-rich sprouted ragi flour, finely milled.',
    pricePaise: 14500,
    imageUrl: 'https://picsum.photos/seed/nachni-flour/600/600',
    stock: 30,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000001',
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    name: 'Jowar Sorghum Flour (1 kg)',
    description: 'Gluten-free whole white jowar flour.',
    pricePaise: 12000,
    imageUrl: 'https://picsum.photos/seed/jowar-flour/600/600',
    stock: 1, // Last-item demo product
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000001',
  },
  {
    id: '00000000-0000-4000-8000-000000000105',
    name: 'Unpolished Toor Dal (1 kg)',
    description: 'Farm-fresh yellow pigeon peas without artificial polish.',
    pricePaise: 21500,
    imageUrl: 'https://picsum.photos/seed/toor-dal/600/600',
    stock: 22,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000002',
  },
  {
    id: '00000000-0000-4000-8000-000000000106',
    name: 'Organic Green Moong Whole (1 kg)',
    description: 'High-protein whole green gram ideal for sprouting.',
    pricePaise: 18500,
    imageUrl: 'https://picsum.photos/seed/green-moong/600/600',
    stock: 16,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000002',
  },
  {
    id: '00000000-0000-4000-8000-000000000107',
    name: 'Desi Chana Brown Chickpeas (1 kg)',
    description: 'Nutty heirloom brown chana from rain-fed farms.',
    pricePaise: 15500,
    imageUrl: 'https://picsum.photos/seed/desi-chana/600/600',
    stock: 0, // Out-of-stock demo product
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000002',
  },
  {
    id: '00000000-0000-4000-8000-000000000108',
    name: 'Wood-Pressed Groundnut Oil (1 L)',
    description: 'Lakdi ghani cold-pressed peanut oil in glass bottle.',
    pricePaise: 39000,
    imageUrl: 'https://picsum.photos/seed/groundnut-oil/600/600',
    stock: 20,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000003',
  },
  {
    id: '00000000-0000-4000-8000-000000000109',
    name: 'A2 Gir Cow Bilona Ghee (500 ml)',
    description: 'Traditional cultured curd-churned A2 Gir cow ghee.',
    pricePaise: 95000,
    imageUrl: 'https://picsum.photos/seed/a2-ghee/600/600',
    stock: 12,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000003',
  },
  {
    id: '00000000-0000-4000-8000-000000000110',
    name: 'Virgin Cold-Pressed Coconut Oil (500 ml)',
    description: 'Extracted from fresh coastal coconuts without heat.',
    pricePaise: 34000,
    imageUrl: 'https://picsum.photos/seed/coconut-oil/600/600',
    stock: 14,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000003',
  },
  {
    id: '00000000-0000-4000-8000-000000000111',
    name: 'Black Sesame Til Oil (500 ml)',
    description: 'Rich aromatic wood-pressed black sesame oil.',
    pricePaise: 36000,
    imageUrl: 'https://picsum.photos/seed/sesame-oil/600/600',
    stock: 8,
    isActive: false, // Inactive demo product
    categoryId: '00000000-0000-4000-8000-000000000003',
  },
  {
    id: '00000000-0000-4000-8000-000000000112',
    name: 'Salem Lakadong Turmeric Powder (250 g)',
    description: 'High-curcumin single-origin organic haldi powder.',
    pricePaise: 17500,
    imageUrl: 'https://picsum.photos/seed/turmeric-powder/600/600',
    stock: 35,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000004',
  },
  {
    id: '00000000-0000-4000-8000-000000000113',
    name: 'Kolhapur Organic Jaggery Powder (1 kg)',
    description: 'Chemical-free natural sugarcane jaggery powder.',
    pricePaise: 13500,
    imageUrl: 'https://picsum.photos/seed/jaggery-powder/600/600',
    stock: 28,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000004',
  },
  {
    id: '00000000-0000-4000-8000-000000000114',
    name: 'Wild Forest Raw Honey (500 g)',
    description: 'Unheated raw multiflora honey harvested ethically.',
    pricePaise: 46000,
    imageUrl: 'https://picsum.photos/seed/forest-honey/600/600',
    stock: 19,
    isActive: true,
    categoryId: '00000000-0000-4000-8000-000000000004',
  },
];

async function main() {
  const force = process.argv.includes('--force');
  if (process.env.NODE_ENV === 'production' && !force) {
    console.error('Refusing to run db:seed in production without --force flag.');
    process.exit(1);
  }

  // 1. Users
  const [adminHash, salesHash, customerHash] = await Promise.all([
    bcrypt.hash('Admin@12345', 10),
    bcrypt.hash('Sales@12345', 10),
    bcrypt.hash('Customer@12345', 10),
  ]);

  await prisma.user.upsert({
    where: { email: 'admin@virarorganics.test' },
    update: {},
    create: {
      name: 'Virar Admin',
      email: 'admin@virarorganics.test',
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  const salesUser = await prisma.user.upsert({
    where: { email: 'sales@virarorganics.test' },
    update: {},
    create: {
      name: 'Virar Sales',
      email: 'sales@virarorganics.test',
      passwordHash: salesHash,
      role: 'SALES',
    },
  });

  const customerUser = await prisma.user.upsert({
    where: { email: 'customer@virarorganics.test' },
    update: {},
    create: {
      name: 'Virar Customer',
      email: 'customer@virarorganics.test',
      passwordHash: customerHash,
      role: 'CUSTOMER',
    },
  });

  // 2. Categories
  for (const cat of SEED_CATEGORIES) {
    await prisma.category.upsert({
      where: { name: cat.name },
      update: {},
      create: cat,
    });
  }

  // 3. Products (upsert by deterministic id so re-seeding never duplicates or overwrites stock)
  for (const prod of SEED_PRODUCTS) {
    await prisma.product.upsert({
      where: { id: prod.id },
      update: {},
      create: prod,
    });
  }

  // 4. Orders (skip if seed marker order already exists)
  const existingSeedOrder = await prisma.order.findFirst({
    where: { userId: customerUser.id, idempotencyKey: 'seed-order-1' },
    select: { id: true },
  });

  if (!existingSeedOrder) {
    const pWheat = SEED_PRODUCTS[0];
    const pOil = SEED_PRODUCTS[7];
    const pGhee = SEED_PRODUCTS[8];
    const pHoney = SEED_PRODUCTS[13];

    const baseAddr = {
      addrFullName: 'Virar Customer',
      addrPhone: '9876543210',
      addrLine1: '101 Gokul Township, Virar West',
      addrCity: 'Virar',
      addrState: 'Maharashtra',
      addrPincode: '401303',
    };

    const now = new Date();

    await prisma.$transaction(async (tx) => {
      // Order 1: COD PENDING
      await tx.order.create({
        data: {
          userId: customerUser.id,
          status: 'PENDING',
          paymentMethod: 'COD',
          totalPaise: pWheat.pricePaise,
          idempotencyKey: 'seed-order-1',
          ...baseAddr,
          items: {
            create: {
              productId: pWheat.id,
              name: pWheat.name,
              pricePaise: pWheat.pricePaise,
              qty: 1,
            },
          },
        },
      });
      await tx.product.update({ where: { id: pWheat.id }, data: { stock: { decrement: 1 } } });

      // Order 2: ONLINE PAID
      await tx.order.create({
        data: {
          userId: customerUser.id,
          status: 'PAID',
          paymentMethod: 'ONLINE',
          totalPaise: pOil.pricePaise * 2,
          idempotencyKey: 'seed-order-2',
          stripeSessionId: 'cs_seed_paid_2',
          stripePaymentIntentId: 'pi_seed_paid_2',
          paidAt: now,
          ...baseAddr,
          items: {
            create: {
              productId: pOil.id,
              name: pOil.name,
              pricePaise: pOil.pricePaise,
              qty: 2,
            },
          },
        },
      });
      await tx.product.update({ where: { id: pOil.id }, data: { stock: { decrement: 2 } } });

      // Order 3: COD SHIPPED
      await tx.order.create({
        data: {
          userId: customerUser.id,
          status: 'SHIPPED',
          paymentMethod: 'COD',
          totalPaise: pGhee.pricePaise,
          idempotencyKey: 'seed-order-3',
          ...baseAddr,
          items: {
            create: {
              productId: pGhee.id,
              name: pGhee.name,
              pricePaise: pGhee.pricePaise,
              qty: 1,
            },
          },
        },
      });
      await tx.product.update({ where: { id: pGhee.id }, data: { stock: { decrement: 1 } } });

      // Order 4: ONLINE CANCELLED (stockReturned: true -> no net stock decrement)
      await tx.order.create({
        data: {
          userId: customerUser.id,
          status: 'CANCELLED',
          paymentMethod: 'ONLINE',
          totalPaise: pHoney.pricePaise,
          idempotencyKey: 'seed-order-4',
          stripeSessionId: 'cs_seed_cancelled_4',
          cancelledAt: now,
          stockReturned: true,
          ...baseAddr,
          items: {
            create: {
              productId: pHoney.id,
              name: pHoney.name,
              pricePaise: pHoney.pricePaise,
              qty: 1,
            },
          },
        },
      });
    });
  }

  // 5. Leads (skip if seed marker lead already exists)
  const existingSeedLead = await prisma.lead.findFirst({
    where: { email: 'lead-seed-1@virarorganics.test' },
    select: { id: true },
  });

  if (!existingSeedLead) {
    const todayStr = todayIstDateString();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const yesterdayDate = new Date(todayDate.getTime() - 86_400_000);
    const tomorrowDate = new Date(todayDate.getTime() + 86_400_000);

    const leadsSpec = [
      {
        name: 'Sahyadri Organic Mart',
        phone: '9820111221',
        email: 'lead-seed-1@virarorganics.test',
        productId: SEED_PRODUCTS[0].id,
        productName: SEED_PRODUCTS[0].name,
        quantity: 50,
        message: 'Need monthly supply of Khapli wheat flour.',
        status: 'NEW',
        followUpDate: todayDate,
      },
      {
        name: 'GreenBasket Co-op',
        phone: '9820111222',
        email: 'lead-seed-2@virarorganics.test',
        productId: SEED_PRODUCTS[7].id,
        productName: SEED_PRODUCTS[7].name,
        quantity: 100,
        message: 'Requesting wholesale quote for 1L bottles.',
        status: 'CONTACTED',
        followUpDate: todayDate,
      },
      {
        name: 'Vasai Wellness Cafe',
        phone: '9820111223',
        email: 'lead-seed-3@virarorganics.test',
        productId: SEED_PRODUCTS[8].id,
        productName: SEED_PRODUCTS[8].name,
        quantity: 30,
        message: 'Interested in A2 Bilona Ghee bulk jars.',
        status: 'CONTACTED',
        followUpDate: yesterdayDate, // overdue
      },
      {
        name: 'Nala Sopara Kirana Hub',
        phone: '9820111224',
        email: 'lead-seed-4@virarorganics.test',
        productId: SEED_PRODUCTS[4].id,
        productName: SEED_PRODUCTS[4].name,
        quantity: 200,
        message: 'Need sample pack of Toor Dal.',
        status: 'NEW',
        followUpDate: tomorrowDate, // future
      },
      {
        name: 'Bandra Health Store',
        phone: '9820111225',
        email: 'lead-seed-5@virarorganics.test',
        productId: SEED_PRODUCTS[13].id,
        productName: SEED_PRODUCTS[13].name,
        quantity: 40,
        message: 'Raw honey jars for Diwali hampers.',
        status: 'NEW',
        followUpDate: null,
      },
      {
        name: 'Thane Nature Foods',
        phone: '9820111226',
        email: 'lead-seed-6@virarorganics.test',
        productId: SEED_PRODUCTS[11].id,
        productName: SEED_PRODUCTS[11].name,
        quantity: 80,
        message: 'Confirmed first bulk order.',
        status: 'CONVERTED',
        followUpDate: null,
      },
      {
        name: 'Borivali Supermart',
        phone: '9820111227',
        email: 'lead-seed-7@virarorganics.test',
        productId: SEED_PRODUCTS[1].id,
        productName: SEED_PRODUCTS[1].name,
        quantity: 150,
        message: 'Looking for lower rate.',
        status: 'LOST',
        followUpDate: null,
      },
    ];

    for (const l of leadsSpec) {
      const createdLead = await prisma.lead.create({ data: l });
      if (l.status === 'CONTACTED') {
        await prisma.leadNote.createMany({
          data: [
            {
              leadId: createdLead.id,
              authorId: salesUser.id,
              isSystem: true,
              text: `Status changed from NEW to CONTACTED by ${salesUser.name}`,
            },
            {
              leadId: createdLead.id,
              authorId: salesUser.id,
              isSystem: false,
              text: 'Shared wholesale price sheet via email.',
            },
          ],
        });
      }
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
