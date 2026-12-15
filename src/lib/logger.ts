import crypto from 'node:crypto';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'apikey',
  'secret',
  'jwtsecret',
  'privatekey',
  'clientsecret',
  'transcripttext',
  'extractedtext',
  'originalrequest',
  'clientanswer',
  'captions',
  'sessiontoken',
  'databaseurl',
  'sqlpassword',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeLogMeta(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[Truncated]';
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogMeta(item, depth + 1));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const normalizedKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (REDACTED_KEYS.has(normalizedKey)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeLogMeta(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}...[truncated]`;
  }
  return value;
}

function writeLog(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
): void {
  const isProd = process.env.NODE_ENV === 'production';
  if (level === 'debug' && isProd) return;

  const cleanMeta = meta
    ? (sanitizeLogMeta(meta) as Record<string, unknown>)
    : undefined;

  if (isProd) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...(cleanMeta && Object.keys(cleanMeta).length > 0 ? { meta: cleanMeta } : {}),
    };
    const serialized = JSON.stringify(entry);
    if (level === 'error') console.error(serialized);
    else if (level === 'warn') console.warn(serialized);
    else console.log(serialized);
    return;
  }

  const prefix = `[${level.toUpperCase()}]`;
  const suffix =
    cleanMeta && Object.keys(cleanMeta).length > 0
      ? ` ${JSON.stringify(cleanMeta)}`
      : '';
  if (level === 'error') console.error(`${prefix} ${message}${suffix}`);
  else if (level === 'warn') console.warn(`${prefix} ${message}${suffix}`);
  else console.log(`${prefix} ${message}${suffix}`);
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) =>
    writeLog('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) =>
    writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) =>
    writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) =>
    writeLog('error', message, meta),
};

export function createRequestId(): string {
  return crypto.randomUUID();
}
