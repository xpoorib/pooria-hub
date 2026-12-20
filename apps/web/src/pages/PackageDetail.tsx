import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  api,
  formatBytes,
  formatDate,
  formatNumber,
  relativeTime,
  type PackageDetail as PackageDetailType,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, CodeBlock, ErrorState, Markdown, PageHeader, Skeleton, Tabs } from '../components/ui';

type Tab = 'readme' | 'versions' | 'install';

export default function PackageDetail() {
  const { name = '' } = useParams();
  const { user } = useAuth();
  const [detail, setDetail] = useState<PackageDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('readme');
  const [copied, setCopied] = useState(false);

  const load = () => {
    setError(null);
    setDetail(null);
    api
      .packageDetail(name)
      .then((response) => setDetail(response.data))
      .catch((cause) => setError(cause.status === 404 ? `No package named “${name}” exists in this registry.` : cause.message));
  };

  useEffect(load, [name]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const latestVersion = detail.versions.find((version) => version.version === detail.latest) ?? detail.versions[0];
  const installCommand = `por install ${detail.name} --registry ${window.location.origin}/registry`;
  const isMaintainer = user && detail.owners.some((owner) => owner.username === user.username);

  return (
    <div>
      <PageHeader
        breadcrumb={[{ label: 'Packages', to: '/packages' }, { label: detail.name }]}
        title={detail.name}
        description={detail.description || 'No description provided.'}
        actions={
          <>
            {latestVersion ? (
              <a
                className="btn"
                href={`/api/v1/packages/${encodeURIComponent(detail.name)}/${encodeURIComponent(latestVersion.version)}/download`}
              >
                Download {latestVersion.version}
              </a>
            ) : null}
            {isMaintainer ? (
              <Link to={`/publish?manage=${encodeURIComponent(detail.name)}`} className="btn btn-primary">
                Manage
              </Link>
            ) : null}
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
            {detail.latest ? <Badge tone="success">v{detail.latest}</Badge> : null}
            {detail.official ? <Badge tone="primary">official</Badge> : null}
            {detail.deprecated ? <Badge tone="danger">deprecated</Badge> : null}
            <span>{detail.versionCount} versions</span>
            <span className="tabular-nums">{formatNumber(detail.downloads)} downloads</span>
            <span>updated {relativeTime(detail.updatedAt)}</span>
          </div>

          {detail.deprecated ? (
            <div className="card mb-4 border-danger/40 p-4 text-sm">
              <strong className="text-danger">Deprecated.</strong> {detail.deprecationMessage ?? 'This package is no longer maintained.'}
            </div>
          ) : null}

          <Tabs
            ariaLabel="Package sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'readme', label: 'README' },
              { id: 'versions', label: 'Versions', badge: detail.versions.length },
              { id: 'install', label: 'Install' },
            ]}
          />

          <div className="pt-5">
            {tab === 'readme' ? (
              detail.readmeHtml ? (
                <Markdown html={detail.readmeHtml} />
              ) : (
                <p className="text-sm text-muted">
                  This package ships no README. The manifest description is all the registry has.
                </p>
              )
            ) : null}

            {tab === 'versions' ? (
              <div className="overflow-x-auto">
                <table className="table-hub">
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>Published</th>
                      <th>Size</th>
                      <th>SHA-256</th>
                      <th>Downloads</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.versions.map((version) => (
                      <tr key={version.version}>
                        <td className="font-mono">{version.version}</td>
                        <td className="whitespace-nowrap text-muted">{formatDate(version.publishedAt)}</td>
                        <td className="whitespace-nowrap text-muted">{formatBytes(version.sizeBytes)}</td>
                        <td className="font-mono text-[11px] text-muted" title={version.sha256}>
                          {version.sha256.slice(0, 12)}…
                        </td>
                        <td className="tabular-nums text-muted">{version.downloads}</td>
                        <td>{version.yanked ? <Badge tone="danger">yanked</Badge> : <Badge tone="success">installable</Badge>}</td>
                        <td>
                          <a
                            className="link text-xs"
                            href={`/api/v1/packages/${encodeURIComponent(detail.name)}/${encodeURIComponent(version.version)}/download`}
                          >
                            download
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {tab === 'install' ? (
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Install from this registry</h3>
                  <CodeBlock code={`por install ${detail.name} --registry ${window.location.origin}/registry`} />
                  <button
                    type="button"
                    className="btn mt-2 text-xs"
                    onClick={() => {
                      void navigator.clipboard?.writeText(installCommand).then(() => setCopied(true));
                    }}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                {latestVersion && Object.keys(latestVersion.dependencies).length ? (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Dependencies</h3>
                    <ul className="space-y-1 text-sm">
                      {Object.entries(latestVersion.dependencies).map(([dependency, range]) => (
                        <li key={dependency} className="flex items-center gap-2">
                          <Link className="link font-mono" to={`/packages/${dependency}`}>
                            {dependency}
                          </Link>
                          <span className="text-muted">{range}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-muted">This package declares no dependencies.</p>
                )}
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Integrity</h3>
                  {latestVersion ? (
                    <p className="text-sm text-muted">
                      Verify the download manually with{' '}
                      <code className="code-inline">sha256sum {detail.name}-{latestVersion.version}.ppkg</code> — it must equal{' '}
                      <code className="code-inline break-all">{latestVersion.sha256}</code>. The download endpoint re-hashes the stored
                      archive on every request and sends the checksum in <code className="code-inline">x-checksum-sha256</code>.
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Install</h2>
            <pre className="overflow-x-auto rounded border border-border bg-[var(--code-bg)] p-2 font-mono text-[11px] text-[var(--code-fg)]">
              por install {detail.name}
            </pre>
            <p className="mt-2 text-[11px] text-muted">
              Add <code className="code-inline">--registry {window.location.origin}/registry</code> on first use.
            </p>
          </div>

          <div className="card p-4 text-sm">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Metadata</h2>
            <dl className="space-y-1.5 text-[13px]">
              <Row label="License" value={detail.license ?? '—'} />
              <Row label="POORIA" value={latestVersion?.pooria ?? '—'} />
              <Row label="Published" value={latestVersion ? formatDate(latestVersion.publishedAt) : '—'} />
              <Row label="Versions" value={String(detail.versionCount)} />
              <Row label="Downloads" value={formatNumber(detail.downloads)} />
              {detail.repository ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Repository</dt>
                  <dd className="truncate text-right">
                    <a className="link" href={detail.repository} target="_blank" rel="noreferrer noopener">
                      link
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="card p-4 text-sm">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Owners</h2>
            <ul className="space-y-1">
              {detail.owners.map((owner) => (
                <li key={owner.username} className="flex items-center justify-between">
                  <Link to={`/u/${owner.username}`} className="link text-[13px]">
                    {owner.username}
                  </Link>
                  <span className="text-[11px] uppercase text-muted">{owner.role}</span>
                </li>
              ))}
              {detail.owners.length === 0 ? <li className="text-muted">No owners recorded.</li> : null}
            </ul>
          </div>

          {detail.keywords.length ? (
            <div className="card p-4">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Keywords</h2>
              <div className="flex flex-wrap gap-1.5">
                {detail.keywords.map((keyword) => (
                  <span key={keyword} className="chip">
                    {keyword}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <ReportBox targetType="package" targetId={detail.name} />
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="truncate text-right font-mono text-[12px]">{value}</dd>
    </div>
  );
}

function ReportBox({ targetType, targetId }: { targetType: string; targetId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="card p-4 text-sm">
      {sent ? (
        <p className="text-success">Report received. Moderators will review it.</p>
      ) : open ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            api
              .report({ targetType, targetId, reason })
              .then(() => setSent(true))
              .catch((cause) => setError(cause.message));
          }}
        >
          <label className="label" htmlFor="report-reason">Report this package</label>
          <textarea
            id="report-reason"
            required
            minLength={3}
            maxLength={200}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="input h-20"
            placeholder="Why is this package a problem?"
          />
          {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
          <div className="mt-2 flex gap-2">
            <button type="submit" className="btn btn-danger text-xs">Send report</button>
            <button type="button" className="btn btn-ghost text-xs" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => setOpen(true)}>
          Report this package
        </button>
      )}
    </div>
  );
}
