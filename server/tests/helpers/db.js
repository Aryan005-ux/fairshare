import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/config/db.js';

/**
 * Integration tests run against a real MongoDB engine held in memory,
 * so queries, indexes and validation behave exactly like production,
 * with no shared state and no network access needed.
 */
let mongoServer;

export async function startTestDB() {
  mongoServer = await MongoMemoryServer.create();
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
