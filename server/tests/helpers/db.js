import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/config/db.js';

/**
 * Integration tests run against a real MongoDB engine held in memory,
 * so queries, indexes and validation behave exactly like production,
 * with no shared state and no network access needed.
 */
let mongoServer;

/**
 * Each test file starts its own server on a random free port, in parallel. Two files can
 * pick the same port at the same moment, and the loser fails with "already in use" (seen in
 * CI). That one error is retried on a fresh random port; anything else fails at once.
 */
async function createMemoryServer(attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await MongoMemoryServer.create();
    } catch (error) {
      if (attempt >= attempts || !/already in use/i.test(error?.message ?? '')) throw error;
    }
  }
}

export async function startTestDB() {
  mongoServer = await createMemoryServer();
  // connectDB also builds indexes, so unique constraints are active before the first test.
  await connectDB(mongoServer.getUri());
}

export async function clearTestDB() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function stopTestDB() {
  await disconnectDB();
  await mongoServer?.stop();
}

/** Standard lifecycle for an integration test file. */
export function useTestDB({ beforeAll, afterEach, afterAll }) {
  beforeAll(startTestDB);
  afterEach(clearTestDB);
  afterAll(stopTestDB);
}
