import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Badge, ErrorState, PageHeader, Skeleton } from '../components/ui';

interface Component {
  name: string;
  slug: string;
  status: 'available' | 'experimental' | 'planned' | 'unavailable';
  kind: string;
  summary: string;
  repository: string | null;
  evidence: string;
  version: string | null;
}

const TONE = {
  available: 'success',
  experimental: 'warning',
  planned: 'info',
  unavailable: 'danger',
} as const;

const LEGEND = [
  ['available', 'Verified in this repository: built, executed and covered by tests.'],
  ['experimental', 'Real but incomplete or pre-1.0; documented limits apply.'],
  ['planned', 'Designed, not built. No functionality is claimed.'],
  ['unavailable', 'No implementation and no committed plan.'],
];

export default function Ecosystem() {
  const [components, setComponents] = useState<Component[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');

  useEffect(() => {
    api
      .ecosystem()
      .then((response) => setComponents(response.data.components as Component[]))
      .catch((cause) => setError(cause.message));
  }, []);

  if (error) return <ErrorState message={error} />;

  const visible = (components ?? []).filter((component) => filter === 'all' || component.status === filter);

  return (
    <div>
      <PageHeader
        title="Ecosystem directory"
        description="Every POORIA component, its real status, and the evidence behind the label. Nothing here is marked available without being built and exercised."
      />

      <div className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {LEGEND.map(([status, meaning]) => (
          <div key={status} className="card p-3 text-xs">
            <Badge tone={TONE[status as keyof typeof TONE]}>{status}</Badge>
            <p className="mt-1.5 text-muted">{meaning}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {['all', 'available', 'experimental', 'planned', 'unavailable'].map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`chip ${filter === status ? 'border-primary text-primary' : ''}`}
          >
            {status}
          </button>
        ))}
      </div>

      {!components ? (
        <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-32" />)}</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((component) => (
            <article key={component.slug} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">{component.name}</h2>
                <Badge tone={TONE[component.status]}>{component.status}</Badge>
                <span className="text-[11px] uppercase tracking-wide text-muted">{component.kind}</span>
                {component.version ? <span className="text-[11px] text-muted">v{component.version}</span> : null}
              </div>
              <p className="mt-1.5 text-[13px] text-muted">{component.summary}</p>
              <p className="mt-2 border-t border-border pt-2 text-[12px] text-muted">
                <span className="font-medium text-fg">Evidence: </span>
                {component.evidence}
              </p>
              {component.repository ? (
                <a className="mt-1 inline-block text-xs link" href={component.repository} target="_blank" rel="noreferrer noopener">
                  {component.repository.replace('https://github.com/', 'github.com/')}
                </a>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
