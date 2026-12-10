import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { PageSpinner } from '../ui/feedback.jsx';

/** Pages that need a logged-in user. Remembers where the user was going for after login. */
export function ProtectedRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <PageSpinner label="Loading your account" />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

/**
 * Login/register: a logged-in user is sent on instead. This also runs the moment a login
 * succeeds (the user appears in the cache), so it must go to the same place the login page
 * does: the page the user was originally trying to open, if any.
 */
export function PublicOnlyRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <PageSpinner label="Loading" />;
  if (user) return <Navigate to={location.state?.from ?? '/'} replace />;
  return <Outlet />;
}
