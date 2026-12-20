import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { PageHeader } from '../components/ui';

export default function Register() {
  const { register, session } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', password: '', displayName: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session && session.registrationOpen === false) {
    return <p className="py-16 text-center text-sm text-muted">Registration is disabled on this instance.</p>;
  }

  return (
    <div className="mx-auto max-w-sm">
      <PageHeader title={t('nav.register')} description="A username, an email, and a strong password. No email verification is sent by default." />
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await register({ ...form, displayName: form.displayName || undefined });
            navigate('/');
          } catch (cause: any) {
            setError(cause.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input id="username" className="input" autoComplete="username" pattern="[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} required />
          <p className="mt-1 text-[11px] text-muted">3–32 characters: lowercase letters, digits, hyphen, underscore.</p>
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" className="input" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" autoComplete="new-password" minLength={10} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
          <p className="mt-1 text-[11px] text-muted">At least 10 characters using three of: lowercase, uppercase, digits, symbols.</p>
        </div>
        <div>
          <label className="label" htmlFor="displayName">Display name (optional)</label>
          <input id="displayName" className="input" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Creating account…' : t('nav.register')}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        Already registered?{' '}
        <Link to="/login" className="link">
          Log in
        </Link>
      </p>
    </div>
  );
}
