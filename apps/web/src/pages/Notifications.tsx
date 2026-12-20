import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type NotificationItem } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui';

const TITLES: Record<string, string> = {
  comment: 'New reply',
  reaction: 'New reaction',
  mention: 'You were mentioned',
  report: 'Your report was reviewed',
  package: 'Package activity',
};

function describe(item: NotificationItem): { title: string; body: string; href: string | null } {
  const payload = item.payload as { discussionId?: string; title?: string; username?: string; kind?: string; slug?: string; package?: string };
  const href = payload.discussionId
    ? `/community/${payload.discussionId}`
    : payload.slug
      ? `/packages/${payload.slug}`
      : payload.package
        ? `/packages/${payload.package}`
        : null;
  const title = TITLES[item.kind] ?? item.kind;
  const body = payload.title ?? payload.package ?? payload.slug ?? (payload.username ? `from @${payload.username}` : '');
  return { title, body, href };
}

export default function Notifications() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    api
      .notifications()
      .then((response) => setItems(response.data))
      .catch((cause) => setError(cause.message));
  }, [user]);

  const markAll = async () => {
    setBusy(true);
    try {
      await api.markNotificationsRead();
      setItems((current) => (current ?? []).map((item) => ({ ...item, read: true })));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Replies, reactions and moderation outcomes for your account."
        actions={
          <button type="button" className="btn btn-ghost text-xs" onClick={() => void markAll()} disabled={busy || !items?.some((item) => !item.read)}>
            Mark all read
          </button>
        }
      />
      {!user ? (
        <EmptyState title="Sign in to see notifications" description="Notifications are stored per account." />
      ) : !items ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState title="Nothing yet" description="You will be notified when someone replies to your discussions or reacts to your work." />
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const { title, body, href } = describe(item);
            const content = (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{title}</span>
                {item.read ? null : <Badge tone="primary">new</Badge>}
                <span className="text-xs text-muted">{new Date(item.createdAt).toLocaleString()}</span>
              </div>
            );
            return (
              <li key={item.id} className={`card p-4 ${item.read ? '' : 'border-l-2 border-l-primary'}`}>
                {href ? (
                  <Link to={href} className="block hover:opacity-90">
                    {content}
                    {body ? <p className="mt-1 text-sm text-muted">{body}</p> : null}
                  </Link>
                ) : (
                  <>
                    {content}
                    {body ? <p className="mt-1 text-sm text-muted">{body}</p> : null}
                  </>
                )}
                {item.read ? null : (
                  <button
                    type="button"
                    className="mt-2 text-xs text-muted underline hover:text-fg"
                    onClick={() => {
                      void api.markNotificationsRead(item.id).then(() =>
                        setItems((current) => (current ?? []).map((row) => (row.id === item.id ? { ...row, read: true } : row))),
                      );
                    }}
                  >
                    Mark read
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
