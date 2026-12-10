import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/endpoints.js';
import { queryKeys } from '../lib/queryKeys.js';
import { AuthContext } from './authContext.js';

/** null when not logged in (401), instead of treating it as an error. */
async function fetchCurrentUser() {
  try {
    return (await authApi.getMe()).user;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

/**
 * The logged-in user is stored in the TanStack Query cache under ['me'], so
 * "who am I" is fetched once on page load and updated in place on login/logout.
 * The session itself is the httpOnly cookie, which JavaScript never sees.
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { data: user, isPending } = useQuery({
    queryKey: queryKeys.me,
    queryFn: fetchCurrentUser,
    staleTime: Infinity,
  });

  const value = useMemo(() => {
    const setUser = (nextUser) => queryClient.setQueryData(queryKeys.me, nextUser);
    return {
      user: user ?? null,
      isLoading: isPending,
      setUser,
      async login(credentials) {
        const result = await authApi.login(credentials);
        setUser(result.user);
        return result.user;
      },
      async register(details) {
        const result = await authApi.register(details);
        setUser(result.user);
        return result.user;
      },
      async logout() {
        try {
          await authApi.logout();
        } finally {
          // Order matters: set the user to null on the existing ['me'] query first, so the
          // observer above re-renders. queryClient.clear() would delete that query, leaving
          // this component showing the old user (see BUG-003 in docs/BUG_LOG.md).
          setUser(null);
          // Then drop every other cached query so the next user never sees this user's data.
          queryClient.removeQueries({
            predicate: (query) => query.queryKey[0] !== queryKeys.me[0],
          });
        }
      },
    };
  }, [user, isPending, queryClient]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
