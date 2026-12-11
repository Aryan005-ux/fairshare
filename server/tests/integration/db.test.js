import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import '../../src/models/User.js'; // registers the model, so connectDB builds its indexes

/**
 * Production names its database in MONGODB_DB_NAME rather than in the connection string.
 * The first deploy failed because the string had no name, so the app used "test", which
 * the production Atlas user isn't allowed to write to (BUG-009).
 */
describe('connectDB', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
  });
  afterEach(disconnectDB);
  afterAll(() => mongoServer?.stop());

  it('uses the database named in the URI by default', async () => {
    const connection = await connectDB(mongoServer.getUri('from_uri'));

    expect(connection.name).toBe('from_uri');
  });

  it('uses dbName instead of the database in the URI, and builds the indexes there', async () => {
    const connection = await connectDB(mongoServer.getUri('from_uri'), 'fairshare_prod');

    expect(connection.name).toBe('fairshare_prod');
    const indexes = await connection.db.collection('users').indexes();
    expect(indexes.some((index) => index.key.email === 1 && index.unique)).toBe(true);
  });
});
