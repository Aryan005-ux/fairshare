import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';

/**
 * Converts known error types into an ApiError so the client always gets
 * { success: false, error: { code, message, details? } } with a meaningful status.
 */
function normalizeError(err) {
  if (err instanceof ApiError) return err;

  // Malformed JSON body (thrown by express.json()).
  if (err.type === 'entity.parse.failed') {
    return ApiError.badRequest('Request body is not valid JSON');
  }

  // Body larger than the express.json() limit.
  if (err.type === 'entity.too.large') {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  // Schema-level validation that slipped past request validation.
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return ApiError.validation(details);
  }

  // An invalid ObjectId, e.g. GET /groups/not-an-id.
  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${err.path}`);
  }

  // Unique index violation (e.g. email already registered).
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue ?? {});
    return ApiError.conflict(`${fields.join(', ') || 'Value'} already exists`, { fields });
  }

  if (isDatabaseUnavailable(err)) {
    return new ApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'The database is temporarily unavailable. Please try again shortly.',
    );
  }

  return null;
}

const DB_CONNECTION_ERRORS = new Set([
  'MongoNetworkError',
  'MongoServerSelectionError',
  'MongooseServerSelectionError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
]);

function isDatabaseUnavailable(err) {
  if (DB_CONNECTION_ERRORS.has(err.name)) return true;
  // Thrown by Mongoose when a query runs with no open connection (bufferCommands is off).
  return err.name === 'MongooseError' && /initial connection|not connected/i.test(err.message);
}

// Express recognises error-handling middleware by its four parameters,
// so `_next` must stay in the signature even though it is unused.
export function errorHandler(err, _req, res, _next) {
  const apiError = normalizeError(err);

  if (!apiError) {
    // Unexpected error: log everything, send nothing internal to the client.
    if (!env.isTest) console.error(err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  }

  const body = { code: apiError.code, message: apiError.message };
  if (apiError.details) body.details = apiError.details;
  return res.status(apiError.statusCode).json({ success: false, error: body });
}
