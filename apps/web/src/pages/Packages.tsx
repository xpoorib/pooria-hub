import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatNumber, relativeTime, type PackageSummary, type Pagination } from '../lib/api';
import { Badge, EmptyState, ErrorState, PageHeader, PaginationBar, Skeleton } from '../components/ui';

const SORTS = [
  { id: 'recent', label: 'Recently updated' },
  { id: 'downloads', label: 'Most downloaded' },
  { id: 'name', label: 'Name (A–Z)' },
  { id: 'relevance', label: 'Relevance' },
];

export default function Packages() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<PackageSummary[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [categories, setCategories] = useState<{ name: string; count: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState(params.get('q') ?? '');

  const q = params.get('q') ?? '';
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

  const load = useCallback(() => {
    setError(null);
    setItems(null);
    api
      .packages({ q, category, sort, page, perPage: 20 })
      .then((response) => {
        setItems(response.data);
        setPagination(response.pagination);
      })
      .catch((cause) => setError(cause.message));
  }, [q, category, sort, page]);

  useEffect(load, [load]);
  useEffect(() => {
    api.packageCategories().then((r) => setCategories(r.data)).catch(() => setCategories([]));
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (term !== q) update({ q: term });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  return (
    <div>
      <PageHeader
        title="Package registry"
        description={
          <>
            Packages are published as <code className="code-inline">.ppkg</code> archives with a SHA-256 checksum. The same data is served
            to the real client at <code className="code-inline">/registry</code>, so{' '}
            <code className="code-inline">por install &lt;name&gt; --registry &lt;this host&gt;/registry</code> works unchanged.
          </>
        }
        actions={
          <Link to="/publish" className="btn btn-primary">
            Publish a package
          </Link>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Search by name, description or keyword"
          aria-label="Search packages"
          className="input sm:max-w-md"
        />
        <select value={sort} onChange={(event) => update({ sort: event.target.value })} className="input sm:w-56" aria-label="Sort packages">
          {SORTS.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => update({ category: '' })}
          className={`chip ${category === '' ? 'border-primary text-primary' : ''}`}
        >
          all
        </button>
        {categories.map((entry) => (
          <button
            key={entry.name}
            type="button"
            onClick={() => update({ category: entry.name })}
            className={`chip ${category === entry.name ? 'border-primary text-primary' : ''}`}
          >
            {entry.name} <span className="opacity-70">{entry.count}</span>
          </button>
        ))}
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {!error && !items ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      ) : null}

      {items && items.length === 0 ? (
        <EmptyState
          title="No packages match that search"
          description={q ? `Nothing published matches “${q}”.` : 'The registry is empty. Publish the first package.'}
          action={
            <Link to="/publish" className="btn mt-3">
              Publish a package
            </Link>
          }
        />
      ) : null}

      {items && items.length > 0 ? (
        <ul className="space-y-3">
          {items.map((pkg) => (
            <li key={pkg.name} className="card p-4 transition-colors hover:border-muted">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/packages/${pkg.name}`} className="font-mono text-base font-semibold hover:underline">
                      {pkg.name}
                    </Link>
                    {pkg.latest ? <span className="text-xs text-muted">{pkg.latest}</span> : <Badge tone="warning">unreleased</Badge>}
                    {pkg.official ? <Badge tone="primary">official</Badge> : null}
                    {pkg.deprecated ? <Badge tone="danger" title={pkg.deprecationMessage ?? ''}>deprecated</Badge> : null}
                  </div>
                  <p className="mt-1 max-w-3xl text-sm text-muted">{pkg.description || 'No description provided.'}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <span>{pkg.versionCount} versions</span>
                    <span className="tabular-nums">{formatNumber(pkg.downloads)} downloads</span>
                    <span>updated {relativeTime(pkg.updatedAt)}</span>
                    <span>by {pkg.owner}</span>
                  </div>
                  {pkg.keywords.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {pkg.keywords.slice(0, 6).map((keyword) => (
                        <span key={keyword} className="chip">
                          {keyword}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2 text-xs">
                  {pkg.repository ? (
                    <a className="link" href={pkg.repository} target="_blank" rel="noreferrer noopener">
                      repository
                    </a>
                  ) : null}
                  <Link to={`/packages/${pkg.name}`} className="btn text-xs">
                    View
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {pagination ? <PaginationBar page={pagination.page} totalPages={pagination.totalPages} onChange={(next) => update({ page: String(next) })} /> : null}
    </div>
  );
}
