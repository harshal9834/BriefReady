import 'dotenv/config';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  appUrl: string | undefined;
}

export interface GroqConfig {
  apiKey: string;
  model: string;
}

export interface JwtConfig {
  secret: string;
  expiresInSeconds: number;
}

export interface DatabaseConnectionConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl: boolean | { rejectUnauthorized: boolean };
}

const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const DEFAULT_JWT_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60; // 7 days
const MIN_JWT_SECRET_LENGTH = 32;

const PLACEHOLDER_VALUES = new Set([
  '',
  'YOUR_GROQ_API_KEY',
  'YOUR_JWT_SECRET',
  'YOUR_JWT_SECRET_AT_LEAST_32_CHARS',
  'CHANGE_ME_TO_A_RANDOM_64_CHAR_HEX_SECRET',
  'YOUR_DB_USER',
  'YOUR_DB_PASSWORD',
  'YOUR_DB_ADMIN_USER',
  'YOUR_DB_ADMIN_PASSWORD',
  'MY_APP_URL',
]);

function stripWrappingQuotes(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

function readOptionalEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (typeof raw !== 'string') return undefined;
  const trimmed = stripWrappingQuotes(raw.trim());
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) return undefined;
  return trimmed;
}

function parseSslOption(): boolean | { rejectUnauthorized: boolean } {
  const raw = readOptionalEnv('SQL_SSL')?.toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'require') {
    return { rejectUnauthorized: true };
  }
  if (raw === 'no-verify') {
    return { rejectUnauthorized: false };
  }
  return false;
}

function parseDurationToSeconds(raw: string): number {
  if (/^\d+$/.test(raw)) {
    const secs = Number(raw);
    if (secs > 0) return secs;
  }
  const match = raw.match(/^(\d+)([smhd])$/i);
  if (!match) {
    throw new Error(
      'Invalid JWT_EXPIRES_IN format. Use seconds (e.g. "3600") or <number><s|m|h|d> (e.g. "7d", "12h").'
    );
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier =
    unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  const total = value * multiplier;
  if (total <= 0) {
    throw new Error('JWT_EXPIRES_IN must be greater than zero.');
  }
  return total;
}

export function getServerConfig(): ServerConfig {
  const rawPort = readOptionalEnv('PORT');
  const port = rawPort ? Number(rawPort) : 3000;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      'Invalid PORT environment variable. Expected an integer between 1 and 65535.'
    );
  }

  const nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development';
  return {
    port,
    nodeEnv,
    isProduction: nodeEnv === 'production',
    appUrl: readOptionalEnv('APP_URL'),
  };
}

export function isGroqConfigured(): boolean {
  return Boolean(readOptionalEnv('GROQ_API_KEY'));
}

export function getGroqConfig(): GroqConfig {
  const apiKey = readOptionalEnv('GROQ_API_KEY');
  if (!apiKey) {
    throw new Error(
      'Missing required environment variable: GROQ_API_KEY. Set GROQ_API_KEY in .env or your hosting platform secrets.'
    );
  }
  const model = readOptionalEnv('GROQ_MODEL') ?? DEFAULT_GROQ_MODEL;
  return { apiKey, model };
}

export function getJwtConfig(): JwtConfig {
  const secret = readOptionalEnv('JWT_SECRET');
  if (!secret) {
    throw new Error(
      'Missing required environment variable: JWT_SECRET. Generate a random secret (at least 32 characters) and set JWT_SECRET in .env.'
    );
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`
    );
  }

  const rawExpires = readOptionalEnv('JWT_EXPIRES_IN');
  const expiresInSeconds = rawExpires
    ? parseDurationToSeconds(rawExpires)
    : DEFAULT_JWT_EXPIRES_IN_SECONDS;

  return { secret, expiresInSeconds };
}

export function getDatabaseConfig(): DatabaseConnectionConfig {
  const connectionString = readOptionalEnv('DATABASE_URL');
  const ssl = parseSslOption();

  if (connectionString) {
    return { connectionString, ssl };
  }

  const host = readOptionalEnv('SQL_HOST');
  const user = readOptionalEnv('SQL_USER');
  const password = readOptionalEnv('SQL_PASSWORD');
  const database = readOptionalEnv('SQL_DB_NAME');
  const rawPort = readOptionalEnv('SQL_PORT');
  const port = rawPort ? Number(rawPort) : undefined;

  if (rawPort && (!Number.isInteger(port) || (port ?? 0) <= 0)) {
    throw new Error('Invalid SQL_PORT environment variable.');
  }

  const missing: string[] = [];
  if (!host) missing.push('SQL_HOST');
  if (!user) missing.push('SQL_USER');
  if (!password) missing.push('SQL_PASSWORD');
  if (!database) missing.push('SQL_DB_NAME');

  if (missing.length > 0) {
    throw new Error(
      `Missing required database environment variables: set DATABASE_URL or provide ${missing.join(', ')}.`
    );
  }

  return {
    host,
    port,
    user,
    password,
    database,
    ssl,
  };
}

export function getDatabaseAdminConfig(): {
  url?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl: boolean | { rejectUnauthorized: boolean };
} {
  const connectionString = readOptionalEnv('DATABASE_URL');
  const ssl = parseSslOption();
  if (connectionString) {
    return { url: connectionString, ssl };
  }

  const host = readOptionalEnv('SQL_HOST');
  const database = readOptionalEnv('SQL_DB_NAME');
  const user = readOptionalEnv('SQL_ADMIN_USER') ?? readOptionalEnv('SQL_USER');
  const password =
    readOptionalEnv('SQL_ADMIN_PASSWORD') ?? readOptionalEnv('SQL_PASSWORD');
  const rawPort = readOptionalEnv('SQL_PORT');
  const port = rawPort ? Number(rawPort) : undefined;

  const missing: string[] = [];
  if (!host) missing.push('SQL_HOST');
  if (!database) missing.push('SQL_DB_NAME');
  if (!user) missing.push('SQL_ADMIN_USER');
  if (!password) missing.push('SQL_ADMIN_PASSWORD');

  if (missing.length > 0) {
    throw new Error(
      `Missing required database migration environment variables: set DATABASE_URL or provide ${missing.join(', ')}.`
    );
  }

  return {
    host,
    port,
    user,
    password,
    database,
    ssl,
  };
}

export function validateStartupEnv(): void {
  getServerConfig();
  getJwtConfig();
  getDatabaseConfig();

  if (!isGroqConfigured()) {
    console.warn(
      '[config] GROQ_API_KEY is not configured; AI analysis endpoints will return 503 until it is set.'
    );
  }
}
