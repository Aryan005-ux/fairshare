import { describe, expect, it } from 'vitest';
import { toApiRequestError } from './client.js';

const httpError = (status, data) => ({ response: { status, data } });

describe('toApiRequestError', () => {
  it("keeps the server's own error code, message and details", () => {
    const error = toApiRequestError(
      httpError(400, {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input',
          details: [{ path: 'body.x' }],
        },
      }),
    );
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid input',
      details: [{ path: 'body.x' }],
    });
  });

  // A proxy (Vite in development, Vercel in production) answers for a server that is down,
  // asleep or crashed, with no FairShare error body.
  it.each([502, 503, 504])(
    'explains a bare %i from a proxy as the server being unavailable',
    (status) => {
      const error = toApiRequestError(httpError(status, ''));
      expect(error.status).toBe(status);
      expect(error.code).toBe('SERVER_UNAVAILABLE');
      expect(error.message).toMatch(/server isn't responding/);
    },
  );

  it('keeps the API message for a 503 that the API itself sent', () => {
    const error = toApiRequestError(
      httpError(503, { error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable' } }),
    );
    expect(error).toMatchObject({ code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable' });
  });

  it('distinguishes timeouts from having no connection at all', () => {
    expect(toApiRequestError({ code: 'ECONNABORTED' })).toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
    expect(toApiRequestError({ code: 'ERR_NETWORK' })).toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
