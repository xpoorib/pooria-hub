import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { PageHeader } from '../components/ui';

export default function Settings() {
  const { user, loading, refresh } = useAuth();
  const [profile, setProfile] = useState({ displayName: '', bio: '', website: '', github: '' });
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [sessions, setSessions] = useState<any[]>([]);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setProfile({
      displayName: user.displayName ?? '',
      bio: user.bio ?? '',
      website: user.website ?? '',
      github: user.github ?? '',
    });
    fetch('/api/v1/auth/sessions', { credentials: 'same-origin' })
      .then((response) => response.json())
      .then((payload) => setSessions(payload.data ?? []))
      .catch(() => setSessions([]));
  }, [user]);

  if (!loading && !user) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Sign in to manage your account</h1>
        <Link to="/login" className="btn btn-primary mt-4">Log in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Account settings" description={user ? `Signed in as ${user.username} (${user.role}).` : ''} />

      <section className="card mb-6 p-5">
        <h2 className="mb-3 text-base font-semibold">Profile</h2>
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setError(null);
            try {
              await api.updateMe({
                displayName: profile.displayName || null,
                bio: profile.bio || null,
                website: profile.website || null,
                github: profile.github || null,
              });
              await refresh();
              setProfileNotice('Profile saved.');
            } catch (cause: any) {
              setError(cause.message);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="displayName">Display name</label>
              <input id="displayName" className="input" value={profile.displayName} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="github">GitHub handle</label>
              <input id="github" className="input" value={profile.github} onChange={(event) => setProfile({ ...profile, github: event.target.value })} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="website">Website</label>
            <input id="website" type="url" className="input" value={profile.website} onChange={(event) => setProfile({ ...profile, website: event.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="bio">Bio</label>
            <textarea id="bio" className="input h-20" maxLength={500} value={profile.bio} onChange={(event) => setProfile({ ...profile, bio: event.target.value })} />
          </div>
          {profileNotice ? <p className="text-sm text-success">{profileNotice}</p> : null}
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button type="submit" className="btn btn-primary text-sm">Save profile</button>
        </form>
      </section>

      <section className="card mb-6 p-5">
        <h2 className="mb-3 text-base font-semibold">Password</h2>
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setError(null);
            setPasswordNotice(null);
            if (passwords.next !== passwords.confirm) {
              setError('The new passwords do not match.');
              return;
            }
            try {
              await api.changePassword(passwords.current, passwords.next);
              setPasswords({ current: '', next: '', confirm: '' });
              setPasswordNotice('Password changed. Other sessions were revoked.');
            } catch (cause: any) {
              setError(cause.message);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="current">Current</label>
              <input id="current" type="password" className="input" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="next">New</label>
              <input id="next" type="password" className="input" autoComplete="new-password" minLength={10} value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm</label>
              <input id="confirm" type="password" className="input" autoComplete="new-password" minLength={10} value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} required />
            </div>
          </div>
          {passwordNotice ? <p className="text-sm text-success">{passwordNotice}</p> : null}
          <button type="submit" className="btn text-sm">Change password</button>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 text-base font-semibold">Active sessions</h2>
        <ul className="space-y-1 text-sm">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center gap-2 border-b border-border/60 py-1.5 last:border-0">
              <span className="font-mono text-xs">{session.id.slice(0, 10)}…</span>
              {session.current ? <span className="chip border-primary text-primary">this device</span> : null}
              {session.revoked ? <span className="chip">revoked</span> : null}
              <span className="text-xs text-muted">last seen {new Date(session.lastSeenAt).toLocaleString()}</span>
              <span className="truncate text-xs text-muted">{session.userAgent}</span>
              {!session.revoked && !session.current ? (
                <button
                  type="button"
                  className="btn btn-danger ml-auto text-xs"
                  onClick={async () => {
                    await fetch(`/api/v1/auth/sessions/${session.id}`, {
                      method: 'DELETE',
                      headers: { 'x-csrf-token': document.cookie.match(/ph_csrf=([^;]+)/)?.[1] ?? '' },
                    });
                    setSessions(sessions.map((entry) => (entry.id === session.id ? { ...entry, revoked: true } : entry)));
                  }}
                >
                  Revoke
                </button>
              ) : null}
            </li>
          ))}
          {sessions.length === 0 ? <li className="text-muted">No sessions found.</li> : null}
        </ul>
      </section>
    </div>
  );
}
