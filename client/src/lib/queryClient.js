import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { queryKeys } from './queryKeys.js';

/**
 * Ends the session in the cache: sets the user to null, then removes every other cached
 * response so the next person to log in on this tab never sees this user's data.
 * Order matters: ['me'] is updated in place rather than removed, so components watching it
 * re-render (see BUG-003 in docs/BUG_LOG.md). Used by logout and by session expiry.
 */
export function clearSession(queryClient) {
  queryClient.setQueryData(queryKeys.me, null);
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKeys.me[0] });
}

/**
 * One place to react to an expired session: any request that comes back 401 clears the
 * session, and ProtectedRoute then redirects to the login page.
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
    clearSession(queryClient);
    if (wasLoggedIn) toast.error('Your session has expired. Please log in again.');
  }

  return queryClient;
}
