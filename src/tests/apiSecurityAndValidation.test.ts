import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { sanitizeLogMeta } from '../lib/logger.ts';
import { signAuthJwt } from '../lib/jwt.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  createRateLimiter,
  securityHeadersMiddleware,
} from '../middleware/security.ts';
import { apiRouter } from '../routes/api.ts';
import {
  CreateRequirementSchema,
  RequirementFilterQuerySchema,
  UpdateProjectSchema,
} from '../schemas/analysis.ts';
import { GapIdParamSchema, UpdateMeetingGapSchema } from '../schemas/meetings.ts';

function withJwtEnv<T>(fn: () => Promise<T> | T): Promise<T> | T {
  const prevSecret = process.env.JWT_SECRET;
  const prevExp = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.JWT_EXPIRES_IN = '1h';
  const cleanup = () => {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
    if (prevExp === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = prevExp;
  };
  try {
    const res = fn();
    if (res instanceof Promise) {
      return res.finally(cleanup);
    }
    cleanup();
    return res;
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('sanitizeLogMeta redacts passwords, tokens, API keys, and sensitive transcripts', () => {
  const redacted = sanitizeLogMeta({
    email: 'user@example.com',
    password: 'super-secret-password',
    token: 'jwt.token.here',
    apiKey: 'gsk_secret_key',
    transcriptText: 'Confidential meeting discussion',
    originalRequest: 'Secret client brief text',
    nested: {
      authorization: 'Bearer abc',
      safeField: 'ok',
    },
  }) as Record<string, unknown>;

  assert.equal(redacted.email, 'user@example.com');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.token, '[REDACTED]');
  assert.equal(redacted.apiKey, '[REDACTED]');
  assert.equal(redacted.transcriptText, '[REDACTED]');
  assert.equal(redacted.originalRequest, '[REDACTED]');
  assert.deepEqual(redacted.nested, {
    authorization: '[REDACTED]',
    safeField: 'ok',
  });
});

test('securityHeadersMiddleware and createRateLimiter enforce headers and 429 limits', async () => {
  const app = express();
  app.use(securityHeadersMiddleware);
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    keyPrefix: 'test-limit',
  });
  app.get('/ping', limiter, (_req, res) => res.json({ ok: true }));

  await withServer(app, async (baseUrl) => {
    const r1 = await fetch(`${baseUrl}/ping`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r1.headers.get('x-frame-options'), 'DENY');
    assert.equal(
      r1.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );

    const r2 = await fetch(`${baseUrl}/ping`);
    assert.equal(r2.status, 200);

    const r3 = await fetch(`${baseUrl}/ping`);
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
  });
});

test('protected API routes reject missing, malformed, and expired JWT tokens with 401', async () => {
  await withJwtEnv(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });

    const expiredToken = signAuthJwt(
      {
        sub: 'user-1',
        userId: 1,
        email: 'a@example.com',
        name: 'A',
      },
      -10
    );

    await withServer(app, async (baseUrl) => {
      // Missing token on protected endpoints
      for (const path of [
        '/api/projects',
        '/api/projects/1/requirements',
        '/api/projects/1/gaps',
        '/api/meetings',
        '/api/auth/me',
      ]) {
        const res = await fetch(`${baseUrl}${path}`);
        assert.equal(res.status, 401, `${path} should require auth`);
      }

      const mutatingProtected: Array<{ method: string; path: string }> = [
        { method: 'POST', path: '/api/projects/1/requirements' },
        { method: 'PATCH', path: '/api/projects/1/requirements/1' },
        { method: 'DELETE', path: '/api/projects/1/requirements/1' },
        { method: 'PATCH', path: '/api/meetings/1/gaps/1' },
      ];
      for (const endpoint of mutatingProtected) {
        const res = await fetch(`${baseUrl}${endpoint.path}`, {
          method: endpoint.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(
          res.status,
          401,
          `${endpoint.method} ${endpoint.path} should require auth`
        );
      }

      // Malformed Bearer token
      const badRes = await fetch(`${baseUrl}/api/projects`, {
        headers: { Authorization: 'Bearer not.a.jwt' },
      });
      assert.equal(badRes.status, 401);

      // Expired Bearer token
      const expRes = await fetch(`${baseUrl}/api/projects`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      assert.equal(expRes.status, 401);

      // Health endpoint remains accessible
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);

      // Unknown API endpoint returns JSON 404
      const notFoundRes = await fetch(`${baseUrl}/api/nonexistent`);
      assert.equal(notFoundRes.status, 404);
      const nfBody = (await notFoundRes.json()) as { error?: string };
      assert.equal(nfBody.error, 'API endpoint not found.');

      // Malformed registration payload fails validation before DB call
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'not-an-email', password: '123' }),
      });
      assert.equal(regRes.status, 400);
    });
  });
});

test('requireAuth rejects requests without Bearer header cleanly', async () => {
  const app = express();
  app.get('/protected', requireAuth, (_req, res) => res.json({ ok: true }));
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: 'Basic abc123' },
    });
    assert.equal(res.status, 401);
  });
});

test('Phase 1 requirement, project, and gap validation schemas reject invalid inputs cleanly', () => {
  const validReq = CreateRequirementSchema.safeParse({
    title: 'OAuth Login',
    description: 'Users can authenticate using email or SSO.',
    status: 'confirmed',
    category: 'Authentication',
  });
  assert.equal(validReq.success, true);

  const emptyReq = CreateRequirementSchema.safeParse({
    title: '  ',
    description: '',
  });
  assert.equal(emptyReq.success, false);

  assert.equal(
    RequirementFilterQuerySchema.safeParse({ status: 'unclear' }).success,
    true
  );
  assert.equal(
    RequirementFilterQuerySchema.safeParse({ status: 'invalid' }).success,
    false
  );

  assert.equal(
    UpdateProjectSchema.safeParse({ title: 'Updated Title' }).success,
    true
  );
  assert.equal(UpdateProjectSchema.safeParse({ title: '  ' }).success, false);

  assert.equal(GapIdParamSchema.safeParse('12').success, true);
  assert.equal(GapIdParamSchema.safeParse('abc').success, false);
  assert.equal(UpdateMeetingGapSchema.safeParse({ status: 'dismissed' }).success, true);
  assert.equal(UpdateMeetingGapSchema.safeParse({ status: 'deleted' }).success, false);
});
