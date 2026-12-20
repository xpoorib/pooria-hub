import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type SnippetSummary } from '../lib/api';
import { Badge, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui';

export default function Snippets() {
  const [items, setItems] = useState<SnippetSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .snippets()
      .then((response) => setItems(response.data))
      .catch((cause) => setError(cause.message));
  }, []);

  if (error) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shared snippets"
        description="Playground programs shared by the community. Every snippet opens in the real POORIA runtime and expires automatically."
        actions={
          <Link to="/playground" className="btn btn-primary text-xs">
            Open playground
          </Link>
        }
      />
      {!items ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No snippets yet"
          description="Run something in the playground and press Share to publish the first one."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((snippet) => (
            <li key={snippet.slug} className="card flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/playground?snippet=${snippet.slug}`} className="text-sm font-medium hover:underline">
                  {snippet.title}
                </Link>
                <Badge tone="neutral">{snippet.views} views</Badge>
              </div>
              <pre className="overflow-hidden rounded border border-border bg-[var(--code-bg)] p-2 font-mono text-[11px] text-[var(--code-fg)]">
{snippet.preview}
              </pre>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                {snippet.author ? <span>@{snippet.author}</span> : <span>anonymous</span>}
                <span>· {new Date(snippet.createdAt).toLocaleDateString()}</span>
                {snippet.expiresAt ? <span>· expires {new Date(snippet.expiresAt).toLocaleDateString()}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
