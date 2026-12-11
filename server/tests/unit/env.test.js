import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * config/env.js stops the process on bad configuration, so it is checked in a child
 * process with a controlled environment (nothing from the developer's shell or .env).
 */
const envModule = fileURLToPath(new URL('../../src/config/env.js', import.meta.url));
const SECRET_URI = 'mongodb+srv://someone:hunter2-password@cluster.example.net/fairshare';

function loadEnv(vars) {
  return spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `await import(${JSON.stringify(envModule)}); console.log('loaded');`,
    ],
    {
      env: { PATH: process.env.PATH, ...vars },
      encoding: 'utf8',
    },
  );
}

describe('environment validation at startup', () => {
  it('starts with a complete configuration', () => {
    const result = loadEnv({ MONGODB_URI: SECRET_URI, JWT_SECRET: 'x'.repeat(32) });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('loaded');
  });

  it('refuses a short origin secret, so a placeholder value is never deployed', () => {
    const result = loadEnv({
      MONGODB_URI: SECRET_URI,
      JWT_SECRET: 'x'.repeat(32),
      ORIGIN_SECRET: 'changeme',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ORIGIN_SECRET');
    expect(result.stderr).not.toContain('changeme');
  });

  it('refuses a database URI that names no database, which would silently mean "test"', () => {
    const result = loadEnv({
      MONGODB_URI: 'mongodb+srv://someone:hunter2-password@cluster.example.net/?retryWrites=true',
      JWT_SECRET: 'x'.repeat(32),
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/MONGODB_URI: names no database/);
    expect(result.stderr).not.toContain('hunter2-password');
  });

  it('accepts a URI without a database name when MONGODB_DB_NAME supplies one', () => {
    const result = loadEnv({
      MONGODB_URI: 'mongodb+srv://someone:hunter2-password@cluster.example.net/?retryWrites=true',
      MONGODB_DB_NAME: 'fairshare_prod',
      JWT_SECRET: 'x'.repeat(32),
    });

    expect(result.status).toBe(0);
  });

  it('rejects a database name MongoDB would not accept', () => {
    const result = loadEnv({
      MONGODB_URI: SECRET_URI,
      MONGODB_DB_NAME: 'fairshare prod',
      JWT_SECRET: 'x'.repeat(32),
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('MONGODB_DB_NAME');
  });

  it('refuses to start without a JWT secret, naming the variable', () => {
    const result = loadEnv({ MONGODB_URI: SECRET_URI });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('JWT_SECRET');
  });

  it('refuses a short JWT secret and a malformed database URI', () => {
    const result = loadEnv({ MONGODB_URI: 'localhost:27017', JWT_SECRET: 'too-short' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/JWT_SECRET: must be at least 32 characters/);
    expect(result.stderr).toMatch(/MONGODB_URI: must start with mongodb/);
  });

  it('never prints configuration values, such as database passwords, in the error', () => {
    const result = loadEnv({ MONGODB_URI: SECRET_URI, JWT_SECRET: 'short-but-secret' });

    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain('hunter2-password');
    expect(result.stderr).not.toContain('short-but-secret');
  });

  it('rejects a session length jsonwebtoken would only reject at login time', () => {
    const result = loadEnv({
      MONGODB_URI: SECRET_URI,
      JWT_SECRET: 'x'.repeat(32),
      JWT_EXPIRES_IN: '7 dayz',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/JWT_EXPIRES_IN: must be a number followed by s, m, h or d/);
  });

  it('rejects a trust-proxy hop count that is not a small whole number', () => {
    const result = loadEnv({
      MONGODB_URI: SECRET_URI,
      JWT_SECRET: 'x'.repeat(32),
      TRUST_PROXY_HOPS: 'true',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('TRUST_PROXY_HOPS');
  });
});
