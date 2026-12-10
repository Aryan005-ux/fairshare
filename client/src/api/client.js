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

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const body = error.response.data?.error ?? {};
      throw new ApiRequestError({
        status: error.response.status,
        code: body.code ?? 'HTTP_ERROR',
        message: body.message ?? 'Something went wrong. Please try again.',
        details: body.details,
      });
    }
    if (error.code === 'ECONNABORTED') {
      throw new ApiRequestError({
        status: 0,
        code: 'TIMEOUT',
        message: 'The server took too long to respond. Please try again.',
      });
    }
    throw new ApiRequestError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: "Can't reach the server. Check your connection and try again.",
    });
  },
);

/** Returns the `data` field of the standard { success, data, meta } envelope. */
export const data = (response) => response.data.data;
