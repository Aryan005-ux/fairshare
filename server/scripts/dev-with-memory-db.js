/**
 * Runs the API against a throwaway in-memory MongoDB: no Atlas account or local MongoDB needed.
 * Data disappears when the process stops. Usage (from server/): npm run dev:memory
 */
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Run from server/ so the cached MongoDB binary and .env are found wherever this was started from.
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: fall back to the defaults below.
}

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('fairshare');
// No secret in .env? Use a random one for this run. Sessions end on restart, like the data.
process.env.JWT_SECRET ??= randomBytes(32).toString('hex');

console.log('Using an in-memory MongoDB. Data is lost when the server stops.');
await import('../src/server.js');
