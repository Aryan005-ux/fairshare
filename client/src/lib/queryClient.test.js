import { describe, expect, it, vi } from 'vitest';
import { QueryObserver } from '@tanstack/react-query';
import { ApiRequestError } from '../api/client.js';
import { createQueryClient } from './queryClient.js';

/** Runs one query through the app's real query client and reports how many attempts it made. */
async function attemptsUntilSettled(error) {
  const queryClient = createQueryClient();
  // Retry immediately instead of waiting 1s, 2s… so the test stays fast.
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  });
  const queryFn = vi.fn().mockRejectedValue(error);
  const observer = new QueryObserver(queryClient, { queryKey: ['probe'], queryFn });

  await new Promise((resolve) => {
    const unsubscribe = observer.subscribe((result) => {
      if (result.status === 'error') {
        unsubscribe();
        resolve();
      }
    });
  });
  return queryFn.mock.calls.length;
}

const apiError = (status) => new ApiRequestError({ status, code: 'X', message: 'x' });

describe('query retry policy', () => {
  it.each([400, 401, 403, 404, 409])(
    'does not retry a %i: asking again gives the same answer',
    async (status) => {
      expect(await attemptsUntilSettled(apiError(status))).toBe(1);
    },
  );

  it.each([0, 500, 503])('retries a %i up to twice: it may be temporary', async (status) => {
    expect(await attemptsUntilSettled(apiError(status))).toBe(3);
  });
});
