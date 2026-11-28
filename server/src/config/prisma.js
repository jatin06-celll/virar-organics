import { PrismaClient } from '@prisma/client';

// Reuse a single PrismaClient instance across hot reloads and test suites
// so we do not exhaust the Supabase connection pool.
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prisma = prisma;
}
