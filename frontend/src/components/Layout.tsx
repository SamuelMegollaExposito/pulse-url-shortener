import { Activity, LogOut } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { Button } from './ui';

/** Brand mark used in the header and on the auth pages. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-ink">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-500 text-white">
        <Activity className="size-5" aria-hidden />
      </span>
      Pulse
    </span>
  );
}

/** Authenticated application shell: top bar + page outlet. */
export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-black/10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="Dashboard">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right text-sm sm:block">
              <p className="font-medium text-ink">{user?.name}</p>
              <p className="text-xs text-ink-2">{user?.email}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={logout}>
              <LogOut className="size-4" aria-hidden />
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
