import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { PageHeader } from '../components/ui';

export default function Login() {
  const { login, session } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="mx-auto max-w-sm">
      <PageHeader title={t('nav.login')} description="Use the username or email you registered with." />
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await login(identifier, password);
            navigate('/');
          } catch (cause: any) {
            setError(cause.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="identifier">Username or email</label>
          <input id="identifier" className="input" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : t('nav.login')}
        </button>
      </form>

      {session?.githubOAuth ? (
        <a className="btn mt-3 w-full" href="/api/v1/auth/github">
          Continue with GitHub
        </a>
      ) : null}

      <p className="mt-4 text-center text-sm text-muted">
        No account?{' '}
        <Link to="/register" className="link">
          Create one
        </Link>
      </p>
      <p className="mt-2 text-center text-xs text-muted">
        Passwords are hashed with scrypt; sessions are random 256-bit tokens stored as hashes.
      </p>
    </div>
  );
}
