import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth.js';
import { Avatar } from '../ui/display.jsx';
import { Logo } from './Logo.jsx';

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4">
          <Link to="/" aria-label="FairShare home">
            <Logo />
          </Link>
          <nav className="flex items-center gap-1">
            <NavLink
              to="/profile"
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm ring-1 transition-colors hover:bg-white ${
                  isActive ? 'bg-white ring-brand-200' : 'ring-transparent hover:ring-slate-200'
                }`
              }
            >
              <Avatar name={user.name} size="sm" />
              <span className="hidden font-medium text-slate-700 sm:inline">{user.name}</span>
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
