import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/useAuth';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LinkAnalyticsPage } from './pages/LinkAnalyticsPage';

/** Renders children only for signed-in users; otherwise redirects to `/login`. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <Spinner label="Restoring session" />;
  return user ? children : <Navigate to="/login" replace />;
}

/** Keeps signed-in users away from the auth pages. */
function GuestOnly({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <Spinner label="Restoring session" />;
  return user ? <Navigate to="/" replace /> : children;
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-5xl font-semibold text-brand-500">404</p>
      <p className="mt-2 text-ink-2">This page does not exist.</p>
      <Link to="/" className="mt-4 inline-block font-medium text-brand-600">
        Go to the dashboard
      </Link>
    </div>
  );
}

/** Client-side routes. */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <AuthPage mode="login" />
            </GuestOnly>
          }
        />
        <Route
          path="/register"
          element={
            <GuestOnly>
              <AuthPage mode="register" />
            </GuestOnly>
          }
        />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="links/:id" element={<LinkAnalyticsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
