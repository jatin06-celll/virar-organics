import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import app from './app.js';
import { startExpiryJob } from './jobs/expireOrders.js';

const server = app.listen(env.PORT, () => {
  console.log(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
});

const expiryTimer = startExpiryJob();

// Graceful shutdown on SIGTERM (e.g. Render deploy/restart) and SIGINT (local Ctrl+C)
function shutdown(signal) {
  console.log(`${signal} received. Closing HTTP server gracefully...`);
  clearInterval(expiryTimer);

  server.close(async (err) => {
    if (err) {
      console.error('Error while closing HTTP server:', err);
      await prisma.$disconnect().catch(() => {});
      process.exit(1);
    }

    try {
      await prisma.$disconnect();
      console.log('HTTP server and database connections closed.');
      process.exit(0);
    } catch (disconnectErr) {
      console.error('Error while disconnecting Prisma:', disconnectErr);
      process.exit(1);
    }
  });

  // Force exit if keep-alive connections do not close within 10 seconds
  setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
