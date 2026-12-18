import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// npm workspaces run with cwd=apps/server, so load the repo-root .env explicitly (no-op when absent, e.g. in Docker).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGO_URI: z.string().default('mongodb://localhost:27017/cricketos?replicaSet=rs0'),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  /** Public base URL used in emails (password reset links). Defaults to the first CLIENT_ORIGIN. */
  APP_URL: z.string().url().optional(),
  /** SMTP connection URL, e.g. smtps://user:pass@smtp.example.com:465. Without it, emails are written to the log (dev only). */
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('CricketOS <no-reply@localhost>'),
  /** Hops of reverse proxy in front of the API (1 behind nginx / a cloud load balancer). Needed for correct rate-limit IPs. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Directory with the built web app. When set (or found next to the server build) the API also serves the site. */
  WEB_DIST: z.string().optional(),
  /** Settlement uses MongoDB transactions, which need a replica set. Only switch off for a throwaway standalone dev/test database. */
  USE_TRANSACTIONS: bool.default(true),
  /** Set to true on the very first deploy of a database that has no indexes yet, or after schema changes. */
  SYNC_INDEXES: bool.default(true),
  /** Allow `npm run seed` (which wipes collections) against a production database. Never enable casually. */
  ALLOW_SEED_IN_PRODUCTION: bool.default(false),
});

/** "https://a.com, https://b.com/" -> ['https://a.com', 'https://b.com'] (whitespace and trailing slashes would silently break CORS). */
export const parseOrigins = (raw: string) => raw.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);

const parsed = schema.parse(process.env);
export const config = { ...parsed, CLIENT_ORIGINS: parseOrigins(parsed.CLIENT_ORIGIN) };
config.APP_URL ??= config.CLIENT_ORIGINS[0];
export const isProd = config.NODE_ENV === 'production';

if (isProd) {
  const weak = (s: string) => /change-me|changeme|secret|password/i.test(s);
  if (weak(config.JWT_ACCESS_SECRET) || weak(config.JWT_REFRESH_SECRET)) {
    throw new Error('Refusing to start in production with placeholder JWT secrets. Generate random values (openssl rand -base64 48).');
  }
  if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ.');
  if (!config.CLIENT_ORIGINS.length || config.CLIENT_ORIGINS.some((o) => !/^https?:\/\/[^/]+$/.test(o))) throw new Error('CLIENT_ORIGIN must be one or more origins like https://example.com (no path).');
  if (config.CLIENT_ORIGINS.some((o) => /localhost|127\.0\.0\.1/.test(o))) console.warn('[config] CLIENT_ORIGIN still points at localhost in production.');
  if (!config.SMTP_URL) console.warn('[config] SMTP_URL is not set: password-reset emails cannot be delivered.');
}
