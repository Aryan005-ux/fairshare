import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Placeholder values so config/env.js validates. Tests never touch Atlas:
    // integration tests connect to an in-memory MongoDB (see tests/helpers/db.js).
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/fairshare-test-unused',
      JWT_SECRET: 'test-only-secret-that-is-at-least-32-characters',
    },
    // The first run downloads a MongoDB binary, which can take a while.
    hookTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: ['src/server.js'], // process startup and signal handling; exercised by the smoke test
      reporter: ['text', 'html'],
    },
  },
});
