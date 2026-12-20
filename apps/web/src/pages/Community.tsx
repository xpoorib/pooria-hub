import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, relativeTime, type DiscussionSummary, type Pagination } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, Badge, EmptyState, ErrorState, PageHeader, PaginationBar, Skeleton } from '../components/ui';

const SORTS = [
  { id: 'recent', label: 'Newest' },
  { id: 'active', label: 'Recently active' },
  { id: 'unanswered', label: 'Unanswered' },
  { id: 'top', label: 'Most replies' },
];

const STATUS_TONE: Record<string, 'success' | 'primary' | 'neutral'> = {
  answered: 'success',
  open: 'neutral',
  closed: 'primary',
};

export default function Community() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<DiscussionSummary[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [categories, setCategories] = useState<{ name: string; count: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState(params.get('q') ?? '');

  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'recent';
  const page = Number(params.get('page') ?? 1);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    setError(null);
    setItems(null);
    api
      .discussions({ category, sort, page, q: params.get('q') ?? '' })
      .then((response) => {
        setItems(response.data);
        setPagination(response.pagination);
      })
      .catch((cause) => setError(cause.message));
  }, [category, sort, page, params]);

  useEffect(() => {
    api.discussionCategories().then((response) => setCategories(response.data)).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (term !== (params.get('q') ?? '')) update({ q: term });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  return (
    <div>
      <PageHeader
        title="Community"
        description="Questions, bug reports, feature proposals and showcases. Markdown is sanitised, reports are rate limited, and moderators have a queue."
        actions={
          <Link to="/community/new" className="btn btn-primary">
            Start a discussion
          </Link>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
        <div>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Search discussions"
              aria-label="Search discussions"
              className="input"
            />
            <select value={sort} onChange={(event) => update({ sort: event.target.value })} className="input sm:w-48" aria-label="Sort discussions">
              {SORTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            <button type="button" className={`chip ${category === '' ? 'border-primary text-primary' : ''}`} onClick={() => update({ category: '' })}>
              all
            </button>
            {categories.map((entry) => (
              <button
                key={entry.name}
                type="button"
                className={`chip ${category === entry.name ? 'border-primary text-primary' : ''}`}
                onClick={() => update({ category: entry.name })}
              >
                {entry.name} <span className="opacity-70">{entry.count}</span>
              </button>
            ))}
          </div>

          {error ? <ErrorState message={error} /> : null}
          {!error && !items ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-20" />)}</div>
          ) : null}
          {items && items.length === 0 ? (
            <EmptyState
              title="No discussions yet"
              description="Ask the first question or propose a change."
              action={
                <Link to="/community/new" className="btn btn-primary mt-3">
                  Start a discussion
                </Link>
              }
            />
          ) : null}

          {items && items.length > 0 ? (
            <ul className="space-y-3">
              {items.map((discussion) => (
                <li key={discussion.id} className="card p-4 transition-colors hover:border-muted">
                  <div className="flex items-start gap-3">
                    <Avatar name={discussion.author.username} url={discussion.author.avatarUrl} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {discussion.pinned ? <Badge tone="primary">pinned</Badge> : null}
                        <Link to={`/community/${discussion.id}`} className="font-medium hover:underline">
                          {discussion.title}
                        </Link>
                        {discussion.status !== 'open' ? <Badge tone={STATUS_TONE[discussion.status]}>{discussion.status}</Badge> : null}
                        {discussion.locked ? <Badge tone="warning">locked</Badge> : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] text-muted">{discussion.excerpt}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span>{discussion.category}</span>
                        <span>by {discussion.author.username}</span>
                        <span>{relativeTime(discussion.createdAt)}</span>
                        <span>{discussion.commentCount} replies</span>
                        <span>{discussion.views} views</span>
                        {Object.entries(discussion.reactions).map(([kind, count]) => (
                          <span key={kind}>
                            {kind} {count}
                          </span>
                        ))}
                        {discussion.tags.map((tag) => (
                          <span key={tag} className="chip">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {pagination ? (
            <PaginationBar page={pagination.page} totalPages={pagination.totalPages} onChange={(next) => update({ page: String(next) })} />
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Categories</h2>
            <ul className="space-y-1 text-sm">
              {[
                ['questions', 'How do I …?'],
                ['general', 'General discussion'],
                ['bugs', 'Bug reports'],
                ['features', 'Feature requests'],
                ['showcase', 'Code and projects'],
              ].map(([id, label]) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => update({ category: id })}
                    className={`w-full rounded px-2 py-1 text-left text-[13px] hover:bg-surface2 ${category === id ? 'bg-surface2 font-medium' : 'text-muted'}`}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-4 text-xs text-muted">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide">Rules</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>No secrets or personal data in code samples.</li>
              <li>Post package bugs with the version and a minimal program.</li>
              <li>Moderators can lock, pin and remove content; every action is audited.</li>
            </ul>
            {!user ? (
              <p className="mt-3">
                <Link className="link" to="/login">
                  Sign in
                </Link>{' '}
                to post.
              </p>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
