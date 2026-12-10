import { ApiError } from '../utils/ApiError.js';

const REQUEST_PARTS = ['params', 'query', 'body'];

/**
 * Validates request parts against Zod schemas and stores the parsed (trimmed, coerced,
 * defaulted) values on `req.validated`. Controllers read only from `req.validated`,
 * so unvalidated input never reaches a service.
 *
 * Results go on req.validated rather than back onto req.query because Express 5
 * makes req.query read-only.
 *
 * @param {{ params?: ZodType, query?: ZodType, body?: ZodType }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const issues = [];

    for (const part of REQUEST_PARTS) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        validated[part] = result.data;
      } else {
        issues.push(
          ...result.error.issues.map((issue) => ({
            path: [part, ...issue.path].join('.'),
            message: issue.message,
          })),
        );
      }
    }

    if (issues.length > 0) return next(ApiError.validation(issues));

    req.validated = { ...req.validated, ...validated };
    next();
  };
}
