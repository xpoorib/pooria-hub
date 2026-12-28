import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatNumber, relativeTime, type HomeData } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Badge, CodeBlock, ErrorState, Skeleton } from '../components/ui';

const QUICK_START = `# build the language
git clone https://github.com/xpoorib/pooria-language
cd pooria-language && make

# run a program
echo 'print("Hello, POORIA!").' > hello.pooria
./por run hello.pooria`;

const HELLO = `print("Hello, POORIA!").

let total be 0.
for i from 1 to 10 do
  set total to total + i.
end
print("sum 1..10 = " + to_text(total)).`;

export default function Home() {
  const { t } = useI18n();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = () => {
    setError(null);
    api
      .home()
      .then((response) => setData(response.data))
      .catch((cause) => setError(cause.message));
  };

  useEffect(load, []);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }

  const stats = data?.stats;

  return (
    <div className="space-y-14">
      <section className="grid gap-8 pt-4 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Badge tone="primary">POORIA 0.1.0</Badge>
            <Badge tone="success">verified runtime</Badge>
            <Badge tone="warning">pre-1.0</Badge>
          </div>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {t('home.tagline')}
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-7 text-muted">{t('home.subtitle')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/playground" className="btn btn-primary">
              Open the playground
            </Link>
            <Link to="/docs/getting-started" className="btn">
              Read the docs
            </Link>
            <Link to="/packages" className="btn btn-ghost">
              Browse packages
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
            <span>
              <code className="code-inline">por run hello.pooria</code> compiles to verified bytecode
            </span>
            <span>one implicit conversion: Int → Num</span>
            <span>15 stdlib modules</span>
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-muted">
            <span>A real program, executed on the real VM</span>
            <Link className="link" to="/docs/examples">
              more examples
            </Link>
          </div>
          <CodeBlock code={HELLO} />
          <pre className="mt-2 rounded-lg border border-border bg-surface px-4 py-3 font-mono text-[13px] text-muted">
{`$ por run hello.pooria
Hello, POORIA!
sum 1..10 = 55`}
          </pre>
        </div>
      </section>

      <section aria-labelledby="stats-heading">
        <h2 id="stats-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          {t('home.stats')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {!stats
            ? Array.from({ length: 7 }).map((_, index) => <Skeleton key={index} className="h-20" />)
            : [
                ['packages', stats.packages],
                ['versions', stats.versions],
                ['downloads', stats.downloads],
                ['developers', stats.developers],
                ['discussions', stats.discussions],
                ['projects', stats.projects],
                ['lessons', stats.lessons],
              ].map(([label, value]) => (
                <div key={String(label)} className="card px-4 py-3">
                  <div className="text-2xl font-semibold tabular-nums">{formatNumber(Number(value))}</div>
                  <div className="text-xs capitalize text-muted">{String(label)}</div>
                </div>
              ))}
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Counts are read from this instance's database; GitHub stars and releases come from the GitHub API and are marked unavailable
          when the API cannot be reached.
        </p>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Featured packages</h2>
            <Link to="/packages" className="text-xs text-muted hover:text-fg">
              All packages →
            </Link>
          </div>
          <div className="divide-y divide-border">
            {!data
              ? Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="my-3 h-14" />)
              : data.featuredPackages.map((pkg) => (
                  <Link key={pkg.name} to={`/packages/${pkg.name}`} className="block py-3 first:pt-0 last:pb-0 hover:bg-surface2/40">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{pkg.name}</span>
                      <span className="text-xs text-muted">{pkg.latest ?? 'no release'}</span>
                      {pkg.official ? <Badge tone="primary">official</Badge> : null}
                      {pkg.deprecated ? <Badge tone="danger">deprecated</Badge> : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{pkg.description}</p>
                  </Link>
                ))}
            {data && data.featuredPackages.length === 0 ? (
              <p className="py-6 text-sm text-muted">No packages yet. Publish the first one.</p>
            ) : null}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-base font-semibold">Latest language release</h2>
          {!data ? (
            <Skeleton className="mt-3 h-24" />
          ) : data.latestRelease.available ? (
            <div className="mt-2 space-y-2 text-sm">
              <a href={data.latestRelease.url ?? '#'} target="_blank" rel="noreferrer noopener" className="link font-mono">
                {data.latestRelease.tag}
              </a>
              {data.latestRelease.publishedAt ? (
                <div className="text-xs text-muted">published {relativeTime(data.latestRelease.publishedAt)}</div>
              ) : null}
              {data.latestRelease.assets.length ? (
                <ul className="space-y-1 text-xs text-muted">
                  {data.latestRelease.assets.slice(0, 4).map((asset) => (
                    <li key={asset.name}>
                      <a className="link" href={asset.url} rel="noreferrer noopener" target="_blank">
                        {asset.name}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="mt-2 text-sm text-muted">
              <p>No release data available right now.</p>
              <p className="mt-1 text-xs">{data.latestRelease.error ?? 'GitHub did not respond.'}</p>
              <a
                className="mt-2 inline-block text-xs link"
                href={`https://github.com/${data.repository.repo}/releases`}
                target="_blank"
                rel="noreferrer noopener"
              >
                Check GitHub directly
              </a>
            </div>
          )}
          <div className="mt-4 border-t border-border pt-3 text-xs text-muted">
            <div className="flex items-center justify-between">
              <span>Repository</span>
              <a className="link" href={data?.repository.url ?? '#'} target="_blank" rel="noreferrer noopener">
                {data?.repository.repo ?? '—'}
              </a>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span>Stars / forks</span>
              <span className="tabular-nums">
                {data?.repository.available ? `${formatNumber(data.repository.stars ?? 0)} / ${formatNumber(data.repository.forks ?? 0)}` : 'unavailable'}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span>Playground sandbox</span>
              <span className="font-mono">{data?.playground.isolation ?? '…'}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5">
          <h2 className="text-base font-semibold">{t('home.quickstart')}</h2>
          <p className="mt-1 text-xs text-muted">Build the toolchain, then run a program. Ten seconds on a laptop.</p>
          <div className="mt-3 overflow-hidden rounded-lg border border-border">
            <pre className="overflow-x-auto bg-[var(--code-bg)] p-3 font-mono text-[12px] leading-5 text-[var(--code-fg)]">{QUICK_START}</pre>
          </div>
          <button
            type="button"
            className="btn mt-3 w-full text-xs"
            onClick={() => {
              void navigator.clipboard?.writeText(QUICK_START).then(() => setCopied(true));
            }}
          >
            {copied ? 'Copied' : 'Copy commands'}
          </button>
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Community</h2>
            <Link to="/community" className="text-xs text-muted hover:text-fg">
              All discussions →
            </Link>
          </div>
          <ul className="space-y-3">
            {!data
              ? Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-10" />)
              : data.discussions.slice(0, 4).map((discussion) => (
                  <li key={discussion.id}>
                    <Link to={`/community/${discussion.id}`} className="text-sm hover:underline">
                      {discussion.title}
                    </Link>
                    <div className="text-[11px] text-muted">
                      {discussion.category} · {discussion.commentCount} replies · {relativeTime(discussion.createdAt)}
                    </div>
                  </li>
                ))}
          </ul>
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Project showcase</h2>
            <Link to="/projects" className="text-xs text-muted hover:text-fg">
              All projects →
            </Link>
          </div>
          <ul className="space-y-3">
            {!data
              ? Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-10" />)
              : data.projects.map((project) => (
                  <li key={project.id}>
                    <Link to={`/projects/${project.slug}`} className="text-sm font-medium hover:underline">
                      {project.name}
                    </Link>
                    <p className="line-clamp-2 text-[12px] text-muted">{project.description}</p>
                  </li>
                ))}
          </ul>
        </div>
      </section>

      <section className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Ecosystem status</h2>
          <Link to="/ecosystem" className="text-xs text-muted hover:text-fg">
            Full directory →
          </Link>
        </div>
        <p className="mt-1 text-sm text-muted">
          Components are labelled <Badge tone="success">available</Badge> only when their behaviour is verified in this repository.
          Experimental parts are called experimental, and unbuilt products are listed as planned or unavailable.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <Link to="/docs/versions" className="chip hover:text-fg">Language 0.1.0 — available</Link>
          <Link to="/docs/framework" className="chip hover:text-fg">Web / API / DB — experimental</Link>
          <Link to="/publish" className="chip hover:text-fg">Registry — available</Link>
          <Link to="/playground" className="chip hover:text-fg">Playground — available</Link>
        </div>
      </section>
    </div>
  );
}
