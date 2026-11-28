import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const PROD_SECRETS = {
  DATABASE_URL: 'postgresql://user:prod_secret_db_pw@db.example.local:6543/postgres?pgbouncer=true',
  DIRECT_URL: 'postgresql://user:prod_secret_db_pw@db.example.local:5432/postgres',
  JWT_SECRET: 'prod-test-only-jwt-secret-must-never-appear-in-logs-12345',
  STRIPE_SECRET_KEY: 'sk_test_prod_secret_never_log_this',
  STRIPE_WEBHOOK_SECRET: 'whsec_prod_secret_never_log_this',
};

const PROD_ENV = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: '5098',
  JWT_EXPIRES_IN: '7d',
  CLIENT_URL: 'https://virar-organics.vercel.app',
  ORDER_EXPIRY_MINUTES: '30',
  DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env'),
  ...PROD_SECRETS,
};

function runProdProbe(script) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      cwd: serverRoot,
      env: PROD_ENV,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

describe('PART B10 - Production readiness and server README', () => {
  it('1, 2, 3, 4. NODE_ENV=production hides /api/_test/* (404), enforces strict CLIENT_URL CORS, hides stack traces, and never logs secrets', async () => {
    const probeScript = `
      import app from './src/app.js';
      import { errorHandler } from './src/middleware/errorHandler.js';
      import express from 'express';

      const srv = app.listen(0, '127.0.0.1', async () => {
        const base = 'http://127.0.0.1:' + srv.address().port;
        const results = {};

        // 1. /api/_test/* must return 404 in production
        results.testAdmin = (await fetch(base + '/api/_test/admin')).status;
        results.testSales = (await fetch(base + '/api/_test/sales')).status;
        results.testCustomer = (await fetch(base + '/api/_test/customer')).status;

        // 2. CORS allows CLIENT_URL, blocks localhost:5173 in production
        const okCors = await fetch(base + '/api/health', {
          headers: { Origin: 'https://virar-organics.vercel.app' },
        });
        results.corsClient = okCors.headers.get('access-control-allow-origin');

        const devCors = await fetch(base + '/api/health', {
          headers: { Origin: 'http://localhost:5173' },
        });
        results.corsLocalhost = devCors.headers.get('access-control-allow-origin');

        // 3. Error handler returns no stack trace in production
        const errApp = express();
        errApp.get('/crash', () => { throw new Error('boom-secret-detail'); });
        errApp.use(errorHandler);
        const errSrv = errApp.listen(0, '127.0.0.1', async () => {
          const errRes = await fetch('http://127.0.0.1:' + errSrv.address().port + '/crash');
          results.errStatus = errRes.status;
          results.errBody = await errRes.json();
          process.stdout.write('PROBE_JSON:' + JSON.stringify(results) + '\\n');
          errSrv.close(() => srv.close(() => process.exit(0)));
        });
      });
    `;

    const res = await runProdProbe(probeScript);
    assert.equal(res.status, 0, res.stderr);

    const line = res.stdout
      .split('\n')
      .find((l) => l.startsWith('PROBE_JSON:'));
    assert.ok(line, `Missing PROBE_JSON in stdout: ${res.stdout}`);
    const parsed = JSON.parse(line.replace('PROBE_JSON:', ''));

    assert.equal(parsed.testAdmin, 404);
    assert.equal(parsed.testSales, 404);
    assert.equal(parsed.testCustomer, 404);
    assert.equal(parsed.corsClient, 'https://virar-organics.vercel.app');
    assert.equal(parsed.corsLocalhost, null);
    assert.equal(parsed.errStatus, 500);
    assert.deepEqual(parsed.errBody, {
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
    assert.equal(parsed.errBody.stack, undefined);

    // 4. Verify none of the secret values appear in stdout or stderr
    const combinedLogs = `${res.stdout}\n${res.stderr}`;
    for (const [key, secretVal] of Object.entries(PROD_SECRETS)) {
      assert.equal(
        combinedLogs.includes(secretVal),
        false,
        `Secret ${key} leaked in production logs!`
      );
    }
  });

  it('5. SIGTERM closes server and disconnects Prisma cleanly with exit code 0 and no secrets logged', async () => {
    const shutdownScript = `
      import './src/server.js';
      setTimeout(() => process.emit('SIGTERM'), 200);
    `;
    const res = await runProdProbe(shutdownScript);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /Server listening on port 5098 \(production\)/);
    assert.match(res.stdout, /HTTP server and database connections closed\./);

    const combinedLogs = `${res.stdout}\n${res.stderr}`;
    for (const [key, secretVal] of Object.entries(PROD_SECRETS)) {
      assert.equal(
        combinedLogs.includes(secretVal),
        false,
        `Secret ${key} leaked during startup/shutdown logs!`
      );
    }
  });

  it('6. package.json start script runs prisma migrate deploy before node src/server.js', () => {
    const pkg = JSON.parse(readFileSync(path.join(serverRoot, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.start, 'prisma migrate deploy && node src/server.js');
  });

  it('7. server/README.md contains every required section', () => {
    const readme = readFileSync(path.join(serverRoot, 'README.md'), 'utf8');
    const requiredSections = [
      'Tech Stack',
      'How to Run Locally',
      'Render Deployment Settings',
      'Environment Variables',
      'Database Tables',
      'Access Matrix',
      'Problem 1',
      'Problem 2',
      'Assumptions',
    ];

    for (const section of requiredSections) {
      assert.ok(
        readme.includes(section),
        `server/README.md is missing required section: ${section}`
      );
    }
  });
});
