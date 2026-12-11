import { BarChart3, Gauge, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { Logo } from '../components/Layout';
import { Button, ErrorMessage, Field } from '../components/ui';
import { ApiError } from '../lib/api';

/** Credentials created by the backend seed script. */
const DEMO = { email: 'demo@pulse.dev', password: 'DemoPass123!' };

const FEATURES = [
  { icon: Gauge, text: 'Millisecond redirects served from a Redis cache' },
  { icon: BarChart3, text: 'Real-time click analytics by browser, OS, referrer and country' },
  { icon: ShieldCheck, text: 'Privacy first: visitor IPs are anonymized and hashed' },
];

/**
 * Sign-in and sign-up page (same layout, `mode` switches the form).
 */
export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const authenticate = async (action: () => Promise<void>) => {
    setError(null);
    setSubmitting(true);
    try {
      await action();
      navigate('/', { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong, try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email'));
    const password = String(data.get('password'));
    void authenticate(() =>
      mode === 'login'
        ? login(email, password)
        : register(String(data.get('name')), email, password),
    );
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-[#0e3d7e] p-12 text-white lg:flex">
        <span className="text-lg font-semibold">Pulse</span>
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">
            Short links.
            <br />
            Deep insights.
          </h1>
          <ul className="mt-8 space-y-4 text-[#cce3fd]">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <Icon className="size-5 shrink-0" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-[#9dc8f7]">Enterprise URL shortener · portfolio project</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Logo />
          <h2 className="mt-8 text-2xl font-semibold tracking-tight text-ink">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {mode === 'login'
              ? 'Sign in to manage your links.'
              : 'Start shortening links in seconds.'}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <Field label="Name" name="name" required maxLength={100} autoComplete="name" />
            )}
            <Field label="E-mail" name="email" type="email" required autoComplete="email" />
            <Field
              label="Password"
              name="password"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              hint={mode === 'register' ? 'At least 8 characters.' : undefined}
            />
            {error && <ErrorMessage message={error} />}
            <Button type="submit" className="w-full" loading={submitting}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          {mode === 'login' && (
            <Button
              variant="secondary"
              className="mt-3 w-full"
              disabled={submitting}
              onClick={() => void authenticate(() => login(DEMO.email, DEMO.password))}
            >
              Explore the demo account
            </Button>
          )}

          <p className="mt-6 text-center text-sm text-ink-2">
            {mode === 'login' ? 'No account yet? ' : 'Already registered? '}
            <Link
              to={mode === 'login' ? '/register' : '/login'}
              className="font-medium text-brand-600 hover:text-brand-700"
            >
              {mode === 'login' ? 'Create one' : 'Sign in'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
