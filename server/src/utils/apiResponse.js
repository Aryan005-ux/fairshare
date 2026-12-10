/**
 * Every successful response has the same shape: { success: true, data, meta? }.
 * The frontend can then read `response.data.data` everywhere without special cases.
 */
export function sendSuccess(res, data, { status = 200, meta } = {}) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}
