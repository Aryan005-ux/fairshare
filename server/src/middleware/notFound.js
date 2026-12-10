import { ApiError } from '../utils/ApiError.js';

/** Catches any request that no route matched. */
export function notFound(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}
