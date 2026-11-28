import { env } from './config/env.js';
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
  server.close((err) => {
    if (err) {
      console.error('Error while closing server:', err);
      process.exit(1);
    }
    console.log('HTTP server closed.');
    process.exit(0);
  });

  // Force exit if keep-alive connections do not close within 10 seconds
  setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
