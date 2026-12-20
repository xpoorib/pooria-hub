import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { api, type DocNavItem, type DocPage as DocPageType } from '../lib/api';
import { EmptyState, ErrorState, Markdown, Skeleton } from '../components/ui';

const GROUP_ORDER = ['Start', 'Language', 'Platform', 'Reference', 'Guides'];

export default function Docs() {
  const { slug } = useParams();
  const [nav, setNav] = useState<DocNavItem[] | null>(null);
  const [docVersion, setDocVersion] = useState<{ current: string; versions: string[] }>({ current: '', versions: [] });
  const [page, setPage] = useState<DocPageType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api
      .docs()
      .then((response) => {
        setNav(response.data.pages);
        setDocVersion({ current: response.data.version, versions: response.data.versions });
      })
      .catch((cause) => setError(cause.message));
  }, []);

  useEffect(() => {
    if (!slug) {
      setPage(null);
      return;
    }
    setError(null);
    setPage(null);
    api
      .doc(slug)
      .then((response) => setPage(response.data))
      .catch((cause) => setError(cause.message));
  }, [slug]);

  const groups = useMemo(() => {
    if (!nav) return [];
    const filtered = filter.trim()
      ? nav.filter((item) => `${item.title} ${item.summary}`.toLowerCase().includes(filter.toLowerCase()))
      : nav;
    const map = new Map<string, DocNavItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return [...map.entries()].sort(
      (a, b) => (GROUP_ORDER.indexOf(a[0]) + 1 || 99) - (GROUP_ORDER.indexOf(b[0]) + 1 || 99),
    );
  }, [nav, filter]);

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <label htmlFor="docs-filter" className="sr-only">
          Filter documentation
        </label>
        <input
          id="docs-filter"
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter pages"
          className="input mb-4 text-xs"
        />
        <div className="mb-3 rounded border border-line bg-surface px-2 py-1.5 text-[11px] text-muted">
          <span className="font-medium text-fg">POORIA {docVersion.current || '…'}</span>
          {docVersion.versions.length > 1 ? ` · ${docVersion.versions.length} versions` : ' · current release'}
        </div>
        <nav aria-label="Documentation" className="space-y-5">
          {!nav
            ? Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-6" />)
            : groups.map(([group, items]) => (
                <div key={group}>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{group}</div>
                  <ul className="space-y-0.5">
                    {items.map((item) => (
                      <li key={item.slug}>
                        <NavLink
                          to={`/docs/${item.slug}`}
                          className={({ isActive }) =>
                            `block rounded px-2 py-1 text-[13px] transition-colors ${
                              isActive ? 'bg-surface2 font-medium text-fg' : 'text-muted hover:text-fg'
                            }`
                          }
                        >
                          {item.title}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
        </nav>
      </aside>

      <div className="min-w-0">
        {error ? <ErrorState message={error} /> : null}

        {!slug && !error ? (
          <div>
            <header className="mb-6 border-b border-border pb-4">
              <h1 className="text-2xl font-semibold tracking-tight">Documentation</h1>
              <p className="mt-1 max-w-3xl text-sm text-muted">
                Written against POORIA 0.1 and verified in this repository: code samples are executed by{' '}
                <code className="code-inline">npm run verify:content</code>. Unsupported and experimental behaviour is labelled.
              </p>
            </header>
            <div className="grid gap-3 sm:grid-cols-2">
              {(nav ?? []).slice(0, 12).map((item) => (
                <Link key={item.slug} to={`/docs/${item.slug}`} className="card p-4 transition-colors hover:border-muted">
                  <div className="text-[11px] uppercase tracking-wide text-muted">{item.group}</div>
                  <div className="mt-0.5 font-medium">{item.title}</div>
                  <p className="mt-1 text-[13px] text-muted">{item.summary}</p>
                </Link>
              ))}
            </div>
            {nav && nav.length === 0 ? <EmptyState title="No documentation found" /> : null}
          </div>
        ) : null}

        {slug && !page && !error ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-64" />
          </div>
        ) : null}

        {page ? (
          <article>
            <header className="mb-5 border-b border-border pb-4">
              <div className="text-[11px] uppercase tracking-wide text-muted">{page.group}</div>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{page.title}</h1>
              <p className="mt-1 text-sm text-muted">{page.summary}</p>
            </header>
            {page.headings.length > 2 ? (
              <nav aria-label="On this page" className="mb-6 rounded-lg border border-border bg-surface p-3 text-xs">
                <div className="mb-1 font-semibold uppercase tracking-wide text-muted">On this page</div>
                <ul className="space-y-0.5">
                  {page.headings.map((heading) => (
                    <li key={heading.id} className={heading.level === 3 ? 'pl-3' : ''}>
                      <a className="text-muted hover:text-fg" href={`#${heading.id}`}>
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            <Markdown html={page.html} />
            <footer className="mt-8 border-t border-border pt-3 text-xs text-muted">
              Last updated {new Date(page.updatedAt).toLocaleDateString()} ·{' '}
              <Link className="link" to="/docs">
                All documentation
              </Link>
            </footer>
          </article>
        ) : null}
      </div>
    </div>
  );
}
