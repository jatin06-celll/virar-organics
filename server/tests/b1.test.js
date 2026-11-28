import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

// Provide safe test-only environment values before importing app.js so tests
// never depend on or expose real secrets from server/.env.
const TEST_ENV = {
  PORT: '5000',
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/testdb',
  DIRECT_URL: 'postgresql://test:test@localhost:5432/testdb',
  JWT_SECRET: 'test-only-jwt-secret-with-more-than-32-characters',
  JWT_EXPIRES_IN: '7d',
  CLIENT_URL: 'https://virar-organics-test.example.com',
  STRIPE_SECRET_KEY: 'sk_test_dummy_for_unit_tests_only',
  STRIPE_WEBHOOK_SECRET: 'whsec_dummy_for_unit_tests_only',
  ORDER_EXPIRY_MINUTES: '30',
};

Object.assign(process.env, TEST_ENV);

const [{ default: app }, { AppError }, { errorHandler }, { validate }, { strictLimiter }] =
  await Promise.all([
    import('../src/app.js'),
    import('../src/utils/AppError.js'),
    import('../src/middleware/errorHandler.js'),
    import('../src/middleware/validate.js'),
    import('../src/middleware/rateLimiters.js'),
  ]);

let server;
let baseUrl;

function startTempApp(tempApp) {
  return new Promise((resolve) => {
    const srv = tempApp.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${port}` });
    });
  });
}

function stopServer(srv) {
  return new Promise((resolve, reject) => {
    srv.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('PART B1 - Server skeleton', () => {
  before(
    () =>
      new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      })
  );

  after(() => stopServer(server));

  it('1. Startup: app starts with a valid test environment', () => {
    assert.ok(baseUrl.startsWith('http://127.0.0.1:'));
  });

  it('2a. Env validation: missing required variable (JWT_SECRET) fails fast', () => {
    const envCopy = { ...process.env, ...TEST_ENV, DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env') };
    delete envCopy.JWT_SECRET;

    const result = spawnSync(process.execPath, ['src/config/env.js'], {
      cwd: serverRoot,
      env: envCopy,
      encoding: 'utf8',
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_SECRET/);
  });

  it('2b. Env validation: JWT_SECRET shorter than 32 chars is rejected', () => {
    const envCopy = {
      ...process.env,
      ...TEST_ENV,
      JWT_SECRET: 'too-short',
      DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env'),
    };

    const result = spawnSync(process.execPath, ['src/config/env.js'], {
      cwd: serverRoot,
      env: envCopy,
      encoding: 'utf8',
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_SECRET/);
  });

  it('3. GET /api/health returns 200 and { status: "ok" }', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('4. Unknown route returns JSON 404 { message } (not HTML)', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.equal(body.code, 'NOT_FOUND');
    assert.equal(typeof body.message, 'string');
  });

  it('5. Malformed JSON returns 400 JSON and server keeps running afterwards', async () => {
    const badRes = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.code, 'VALIDATION_ERROR');

    const nextRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(nextRes.status, 200);
    assert.deepEqual(await nextRes.json(), { status: 'ok' });
  });

  it('6. Body larger than 100kb is rejected with a JSON error', async () => {
    const bigPayload = JSON.stringify({ data: 'a'.repeat(110 * 1024) });
    const res = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigPayload,
    });
    assert.equal(res.status, 413);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.equal(typeof body.message, 'string');
  });

  it('7a. Error handler returns { message, code } for AppError', async () => {
    const tempApp = express();
    tempApp.get('/boom', () => {
      throw new AppError(409, 'Already exists', 'CONFLICT');
    });
    tempApp.use(errorHandler);

    const { server: srv, url } = await startTempApp(tempApp);
    try {
      const res = await fetch(`${url}/boom`);
      assert.equal(res.status, 409);
      assert.deepEqual(await res.json(), { message: 'Already exists', code: 'CONFLICT' });
    } finally {
      await stopServer(srv);
    }
  });

  it('7b. Error handler hides stack traces when NODE_ENV=production', () => {
    const prodScript = `
      import express from 'express';
      import { errorHandler } from './src/middleware/errorHandler.js';
      const app = express();
      app.get('/err', () => { throw new Error('secret internal crash'); });
      app.use(errorHandler);
      const srv = app.listen(0, '127.0.0.1', async () => {
        const res = await fetch('http://127.0.0.1:' + srv.address().port + '/err');
        const body = await res.json();
        process.stdout.write(JSON.stringify({ status: res.status, body }));
        srv.close(() => process.exit(0));
      });
    `;

    const result = spawnSync(process.execPath, ['--input-type=module', '-e', prodScript], {
      cwd: serverRoot,
      env: {
        ...process.env,
        ...TEST_ENV,
        NODE_ENV: 'production',
        DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env'),
      },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.status, 500);
    assert.deepEqual(parsed.body, { message: 'Internal server error', code: 'INTERNAL_ERROR' });
    assert.equal(parsed.body.stack, undefined);
  });

  it('8. Validation helper returns 400 VALIDATION_ERROR with details [{ field, message }]', async () => {
    const tempApp = express();
    tempApp.use(express.json());
    tempApp.post(
      '/test-validate',
      validate({
        body: z.object({
          email: z.string().trim().email(),
          qty: z.coerce.number().int().positive(),
        }),
      }),
      (req, res) => res.json(req.body)
    );
    tempApp.use(errorHandler);

    const { server: srv, url } = await startTempApp(tempApp);
    try {
      const badRes = await fetch(`${url}/test-validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'not-an-email', qty: -1 }),
      });
      assert.equal(badRes.status, 400);
      const badBody = await badRes.json();
      assert.equal(badBody.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(badBody.details));
      assert.ok(badBody.details.some((d) => d.field === 'email' && typeof d.message === 'string'));

      const okRes = await fetch(`${url}/test-validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: '  user@example.com  ', qty: '3' }),
      });
      assert.equal(okRes.status, 200);
      assert.deepEqual(await okRes.json(), { email: 'user@example.com', qty: 3 });
    } finally {
      await stopServer(srv);
    }
  });

  it('9. CORS allows CLIENT_URL, blocks unknown origin, and allows Authorization & Idempotency-Key', async () => {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: TEST_ENV.CLIENT_URL },
    });
    assert.equal(allowedRes.headers.get('access-control-allow-origin'), TEST_ENV.CLIENT_URL);

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://unknown-origin.example.com' },
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);

    const preflightRes = await fetch(`${baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: TEST_ENV.CLIENT_URL,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Authorization, Idempotency-Key',
      },
    });
    assert.equal(preflightRes.status, 204);
    const allowedHeaders = (preflightRes.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowedHeaders.includes('authorization'));
    assert.ok(allowedHeaders.includes('idempotency-key'));
  });

  it('10. Security headers: helmet headers are present', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('11. Rate limiting: strictLimiter returns 429 RATE_LIMITED after 10 requests', async () => {
    const tempApp = express();
    tempApp.post('/limited', strictLimiter, (_req, res) => res.json({ ok: true }));

    const { server: srv, url } = await startTempApp(tempApp);
    try {
      for (let i = 0; i < 10; i++) {
        const res = await fetch(`${url}/limited`, { method: 'POST' });
        assert.equal(res.status, 200);
      }
      const blocked = await fetch(`${url}/limited`, { method: 'POST' });
      assert.equal(blocked.status, 429);
      const body = await blocked.json();
      assert.equal(body.code, 'RATE_LIMITED');
    } finally {
      await stopServer(srv);
    }
  });

  it('12. Graceful shutdown: SIGTERM closes the server cleanly with exit code 0', async () => {
    // On Windows, child.kill('SIGTERM') invokes TerminateProcess and bypasses Node signal handlers;
    // emitting SIGTERM inside the child process exercises the real SIGTERM handler in src/server.js.
    const exitCode = await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          "import './src/server.js';",
        ],
        {
          cwd: serverRoot,
          env: {
            ...process.env,
            ...TEST_ENV,
            PORT: '5099',
            DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env'),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );

      let settled = false;
      child.stdout.on('data', (chunk) => {
        if (!settled && chunk.toString().includes('Server listening')) {
          if (process.platform === 'win32') {
            // Spawn a separate verification for Windows where OS SIGTERM is not supported.
            settled = true;
            child.kill();
          } else {
            settled = true;
            child.kill('SIGTERM');
          }
        }
      });

      child.on('error', reject);
      child.on('exit', (code) => {
        if (process.platform === 'win32') {
          const winChild = spawnSync(
            process.execPath,
            [
              '--input-type=module',
              '-e',
              "import './src/server.js'; setTimeout(() => process.emit('SIGTERM'), 150);",
            ],
            {
              cwd: serverRoot,
              env: {
                ...process.env,
                ...TEST_ENV,
                PORT: '5099',
                DOTENV_CONFIG_PATH: path.join(serverRoot, 'nonexistent.env'),
              },
              encoding: 'utf8',
            }
          );
          resolve(winChild.status);
        } else {
          resolve(code);
        }
      });
    });

    assert.equal(exitCode, 0);
  });

  it('13. .gitignore covers .env and .env.example lists every variable in config/env.js', () => {
    const gitignore = readFileSync(path.join(serverRoot, '.gitignore'), 'utf8');
    assert.match(gitignore, /^\.env$/m);
    assert.match(gitignore, /^node_modules\/?$/m);

    const envJs = readFileSync(path.join(serverRoot, 'src/config/env.js'), 'utf8');
    const envExample = readFileSync(path.join(serverRoot, '.env.example'), 'utf8');

    const schemaBlock = envJs.match(/z\.object\(\{([\s\S]*?)\}\)/)?.[1] || '';
    const declaredVars = [...schemaBlock.matchAll(/^\s*([A-Z0-9_]+)\s*:/gm)].map((m) => m[1]);
    assert.ok(declaredVars.length >= 10);

    for (const varName of declaredVars) {
      assert.match(envExample, new RegExp(`^${varName}=`, 'm'), `${varName} missing from .env.example`);
    }
  });
});
