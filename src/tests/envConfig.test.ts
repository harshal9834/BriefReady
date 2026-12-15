import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDatabaseAdminConfig,
  getDatabaseConfig,
  getGroqConfig,
  getJwtConfig,
  getServerConfig,
  isGroqConfigured,
} from '../config/env.ts';
import {
  hashPassword,
  signAuthJwt,
  verifyAuthJwt,
  verifyPassword,
} from '../lib/jwt.ts';

function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => void
) {
  const keys = Object.keys(overrides);
  const previous = new Map<string, string | undefined>();
  for (const key of keys) {
    previous.set(key, process.env[key]);
    const val = overrides[key];
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  try {
    fn();
  } finally {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

test('getGroqConfig rejects missing or placeholder GROQ_API_KEY', () => {
  withEnv({ GROQ_API_KEY: undefined }, () => {
    assert.equal(isGroqConfigured(), false);
    assert.throws(() => getGroqConfig(), /GROQ_API_KEY/);
  });

  withEnv({ GROQ_API_KEY: 'YOUR_GROQ_API_KEY' }, () => {
    assert.equal(isGroqConfigured(), false);
    assert.throws(() => getGroqConfig(), /GROQ_API_KEY/);
  });

  withEnv(
    { GROQ_API_KEY: 'test-placeholder-value', GROQ_MODEL: undefined },
    () => {
      assert.equal(isGroqConfigured(), true);
      const cfg = getGroqConfig();
      assert.equal(cfg.model, 'llama-3.3-70b-versatile');
    }
  );
});

test('getJwtConfig validates JWT_SECRET presence, length, and JWT_EXPIRES_IN', () => {
  withEnv({ JWT_SECRET: undefined, JWT_EXPIRES_IN: undefined }, () => {
    assert.throws(() => getJwtConfig(), /JWT_SECRET/);
  });

  withEnv({ JWT_SECRET: 'too-short' }, () => {
    assert.throws(() => getJwtConfig(), /at least 32 characters/);
  });

  withEnv(
    {
      JWT_SECRET: '0123456789abcdef0123456789abcdef',
      JWT_EXPIRES_IN: '2h',
    },
    () => {
      const cfg = getJwtConfig();
      assert.equal(cfg.expiresInSeconds, 7200);
    }
  );

  withEnv(
    {
      JWT_SECRET: '0123456789abcdef0123456789abcdef',
      JWT_EXPIRES_IN: 'bad-format',
    },
    () => {
      assert.throws(() => getJwtConfig(), /Invalid JWT_EXPIRES_IN/);
    }
  );
});

test('hashPassword, verifyPassword, signAuthJwt, and verifyAuthJwt work end-to-end', () => {
  withEnv(
    {
      JWT_SECRET: '0123456789abcdef0123456789abcdef',
      JWT_EXPIRES_IN: '1h',
    },
    () => {
      const stored = hashPassword('CorrectHorseBatteryStaple!');
      assert.equal(verifyPassword('CorrectHorseBatteryStaple!', stored), true);
      assert.equal(verifyPassword('WrongPassword!', stored), false);

      const token = signAuthJwt({
        sub: 'user-uuid-123',
        userId: 42,
        email: 'alex@example.com',
        name: 'Alex',
      });
      const decoded = verifyAuthJwt(token);
      assert.equal(decoded.sub, 'user-uuid-123');
      assert.equal(decoded.userId, 42);
      assert.equal(decoded.email, 'alex@example.com');
      assert.equal(decoded.name, 'Alex');

      const tampered = token.slice(0, -4) + 'aaaa';
      assert.throws(() => verifyAuthJwt(tampered), /Invalid token signature/);
    }
  );
});

test('getDatabaseConfig and getDatabaseAdminConfig validate DATABASE_URL or SQL_* vars', () => {
  withEnv(
    {
      DATABASE_URL: undefined,
      SQL_HOST: undefined,
      SQL_USER: undefined,
      SQL_PASSWORD: undefined,
      SQL_DB_NAME: undefined,
      SQL_ADMIN_USER: undefined,
      SQL_ADMIN_PASSWORD: undefined,
    },
    () => {
      assert.throws(() => getDatabaseConfig(), /DATABASE_URL.*SQL_HOST/);
      assert.throws(() => getDatabaseAdminConfig(), /DATABASE_URL.*SQL_HOST/);
    }
  );

  withEnv(
    {
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/briefready',
      SQL_SSL: 'false',
    },
    () => {
      const cfg = getDatabaseConfig();
      assert.equal(
        cfg.connectionString,
        'postgresql://user:pass@localhost:5432/briefready'
      );
      const adminCfg = getDatabaseAdminConfig();
      assert.equal(
        adminCfg.url,
        'postgresql://user:pass@localhost:5432/briefready'
      );
    }
  );
});

test('getServerConfig validates PORT range', () => {
  withEnv({ PORT: 'not-a-port' }, () => {
    assert.throws(() => getServerConfig(), /Invalid PORT/);
  });

  withEnv({ PORT: '8080', NODE_ENV: 'production' }, () => {
    const cfg = getServerConfig();
    assert.equal(cfg.port, 8080);
    assert.equal(cfg.isProduction, true);
  });

  withEnv(
    {
      DATABASE_URL: undefined,
      SQL_HOST: '"localhost"',
      SQL_PORT: '"5432"',
      SQL_USER: '"postgres"',
      SQL_PASSWORD: '"pass"',
      SQL_DB_NAME: '"briefready"',
      SQL_SSL: '"false"',
    },
    () => {
      const cfg = getDatabaseConfig();
      assert.equal(cfg.host, 'localhost');
      assert.equal(cfg.port, 5432);
      assert.equal(cfg.ssl, false);
    }
  );

  withEnv(
    {
      DATABASE_URL: undefined,
      SQL_HOST: 'localhost',
      SQL_USER: 'YOUR_DB_USER',
      SQL_PASSWORD: 'YOUR_DB_PASSWORD',
      SQL_DB_NAME: 'briefready',
    },
    () => {
      assert.throws(() => getDatabaseConfig(), /SQL_USER.*SQL_PASSWORD/);
    }
  );
});
