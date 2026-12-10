import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { queryKeys } from './queryKeys.js';

/**
 * One place to react to an expired session: any request that comes back 401 clears the
 * cached user, and ProtectedRoute then redirects to the login page.
 */
export function createQueryClient() {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retry only failures that might be temporary (network down, server 5xx), never 4xx.
        retry: (failureCount, error) =>
          (error.status === 0 || error.status >= 500) && failureCount < 2,
      },
    },
  });

  function handleError(error) {
    if (error?.status !== 401) return;
    const wasLoggedIn = Boolean(queryClient.getQueryData(queryKeys.me));
    queryClient.setQueryData(queryKeys.me, null);
    if (wasLoggedIn) toast.error('Your session has expired. Please log in again.');
  }

  return queryClient;
}
