import mongoose from 'mongoose';

// Fail fast instead of queueing queries while the database is unreachable.
// Without this, a request would hang for 10s and then fail; now it fails at once
// and the error handler returns 503 Service Unavailable.
mongoose.set('bufferCommands', false);

// With buffering off, Mongoose's automatic index build runs the moment a model is defined,
// before any connection exists, and fails. So indexes are built explicitly in connectDB().
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

/**
 * Opens the single Mongoose connection the app uses, then makes sure every model's
 * indexes (e.g. the unique index on User.email) exist before the server takes traffic.
 * The URI is a parameter so tests can pass an in-memory server's URI. `dbName`, when given,
 * takes precedence over the database named in the URI.
 */
export async function connectDB(uri, dbName) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, ...(dbName && { dbName }) });
  await Promise.all(
    Object.values(mongoose.connection.models).map((model) => model.createIndexes()),
  );
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

export function isDBConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
