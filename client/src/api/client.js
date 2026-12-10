import axios from 'axios';

/**
 * Every failed request becomes an ApiRequestError with the server's error shape
 * ({ code, message, details }), so components handle errors one way only.
 */
export class ApiRequestError extends Error {
  constructor({ status, code, message, details }) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Same-origin '/api': Vite's dev proxy (and Vercel's rewrite in production) forwards it
// to Express, so the session cookie is first-party and no backend URL is hard-coded.
export const api = axios.create({ baseURL: '/api', withCredentials: true, timeout: 15_000 });

// Gateway errors with no FairShare error body come from a proxy in front of the API
// (Vite in development, Vercel in production) when the server is down, asleep or crashed.
const PROXY_UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/** Turns any axios failure into an ApiRequestError the UI can show as-is. */
export function toApiRequestError(error) {
  if (error.response) {
    const { status, data: responseBody } = error.response;
    const body = responseBody?.error;
    if (body) {
      return new ApiRequestError({
        status,
        code: body.code ?? 'HTTP_ERROR',
        message: body.message ?? 'Something went wrong. Please try again.',
        details: body.details,
      });
    }
    if (PROXY_UNAVAILABLE_STATUSES.has(status)) {
      return new ApiRequestError({
        status,
        code: 'SERVER_UNAVAILABLE',
        message: "FairShare's server isn't responding right now. Please try again in a moment.",
      });
    }
    return new ApiRequestError({
      status,
      code: 'HTTP_ERROR',
      message: 'Something went wrong. Please try again.',
    });
  }
  if (error.code === 'ECONNABORTED') {
    return new ApiRequestError({
      status: 0,
      code: 'TIMEOUT',
      message: 'The server took too long to respond. Please try again.',
    });
  }
  return new ApiRequestError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: "Can't reach the server. Check your connection and try again.",
  });
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    throw toApiRequestError(error);
  },
);

/** Returns the `data` field of the standard { success, data, meta } envelope. */
export const data = (response) => response.data.data;
