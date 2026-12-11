import { z } from 'zod';

/**
 * Environment variables are validated once, at startup.
 * A missing or malformed variable stops the process with a clear message,
 * instead of failing later in some unrelated request.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters long'),
  // Checked here because jsonwebtoken only rejects a bad value when someone logs in.
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'must be a number followed by s, m, h or d, like 7d or 12h')
    .default('7d'),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  // How many proxies sit in front of the app, so req.ip (used by the rate limiters) is the
  // visitor's address rather than a proxy's. 1 = one load balancer (Render on its own).
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  // Shared with the frontend's proxy (Vercel), which sends it on every request it forwards.
  // When set, requests without it are refused. Unset in development and tests.
  ORIGIN_SECRET: z.string().min(32, 'must be at least 32 characters long').optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${problems}\nSee server/.env.example.`);
  process.exit(1);
}

export const env = Object.freeze({
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
});
