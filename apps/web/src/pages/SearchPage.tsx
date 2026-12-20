import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, relativeTime } from '../lib/api';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui';

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const [results, setResults] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (q.length < 2) return;
    setError(null);
    setResults(null);
    api
      .search(q)
      .then((response) => setResults(response.data))
      .catch((cause) => setError(cause.message));
  }, [q]);

  return (
    <div>
      <PageHeader title={`Search: “${q}”`} description="Packages, discussions, projects, documentation and lessons in one query." />

      {q.length < 2 ? <EmptyState title="Type at least two characters" /> : null}
      {error ? <ErrorState message={error} /> : null}
      {!results && q.length >= 2 && !error ? <Skeleton className="h-48" /> : null}

      {results ? (
        <div className="space-y-8">
          <Section title="Packages" count={results.packages.length}>
            {results.packages.map((pkg: any) => (
              <Link key={pkg.name} to={`/packages/${pkg.name}`} className="block rounded px-2 py-1.5 hover:bg-surface2">
                <span className="font-mono text-sm font-medium">{pkg.name}</span>
                <span className="ml-2 text-xs text-muted">{pkg.latest}</span>
                <p className="text-[13px] text-muted">{pkg.description}</p>
              </Link>
            ))}
          </Section>
          <Section title="Documentation" count={results.docs.length}>
            {results.docs.map((doc: any) => (
              <Link key={doc.slug} to={`/docs/${doc.slug}`} className="block rounded px-2 py-1.5 hover:bg-surface2">
                <span className="text-sm font-medium">{doc.title}</span>
                <p className="line-clamp-2 text-[13px] text-muted">{doc.excerpt}</p>
              </Link>
            ))}
          </Section>
          <Section title="Discussions" count={results.discussions.length}>
            {results.discussions.map((discussion: any) => (
              <Link key={discussion.id} to={`/community/${discussion.id}`} className="block rounded px-2 py-1.5 hover:bg-surface2">
                <span className="text-sm font-medium">{discussion.title}</span>
                <span className="ml-2 text-[11px] text-muted">{relativeTime(discussion.createdAt)}</span>
              </Link>
            ))}
          </Section>
          <Section title="Projects" count={results.projects.length}>
            {results.projects.map((project: any) => (
              <Link key={project.id} to={`/projects/${project.slug}`} className="block rounded px-2 py-1.5 hover:bg-surface2">
                <span className="text-sm font-medium">{project.name}</span>
                <p className="line-clamp-1 text-[13px] text-muted">{project.description}</p>
              </Link>
            ))}
          </Section>
          <Section title="Lessons" count={results.lessons.length}>
            {results.lessons.map((lesson: any) => (
              <Link key={lesson.slug} to={`/learn/${lesson.slug}`} className="block rounded px-2 py-1.5 hover:bg-surface2">
                <span className="text-sm font-medium">{lesson.title}</span>
                <span className="ml-2 text-[11px] uppercase text-muted">{lesson.track}</span>
              </Link>
            ))}
          </Section>
          {results.total === 0 ? <EmptyState title="No results" description="Try a different term — the search covers names and bodies, not fuzzy matches." /> : null}
        </div>
      ) : null}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
        {title} <span className="text-xs font-normal">({count})</span>
      </h2>
      <div className="card divide-y divide-border p-2">{children}</div>
    </section>
  );
}
