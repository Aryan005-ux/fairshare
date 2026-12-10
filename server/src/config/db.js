import mongoose from 'mongoose';

/**
 * Opens the single Mongoose connection the app uses.
 * The URI is a parameter so tests can pass an in-memory server's URI.
 */
export async function connectDB(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

export function isDBConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
