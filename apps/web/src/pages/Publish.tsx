import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatBytes, formatNumber, type PackageSummary } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, CodeBlock, PageHeader, Skeleton } from '../components/ui';

const PACK_INSTRUCTIONS = `# in your package directory
por publish                        # writes dist/<name>-<version>.ppkg + .sha256
por validate dist/*.ppkg           # the same checks the registry runs

# upload the .ppkg above, then users install with:
por install <name> --registry <this-host>/registry`;

export default function Publish() {
  const { user, loading } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{ name: string; version: string; sha256: string; created: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<PackageSummary[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadMine = () => {
    if (!user) return;
    api.myPackages().then((response) => setMine(response.data)).catch(() => setMine([]));
  };

  useEffect(loadMine, [user]);

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold">Sign in to publish packages</h1>
        <p className="mt-1 text-sm text-muted">Publishing requires an account so versions have an owner and history.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link to="/login" className="btn btn-primary">Log in</Link>
          <Link to="/register" className="btn">Create account</Link>
        </div>
      </div>
    );
  }

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const response = await api.publish(file);
      setResult(response.data);
      setFile(null);
      loadMine();
    } catch (cause: any) {
      setError(cause.message + (cause.details?.problems ? `\n${cause.details.problems.join('\n')}` : ''));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Publish a package"
        description="Upload the archive produced by por publish. The registry validates the manifest, the ZIP profile and the checksum, stores the bytes, and serves them back to the real client — package code is never executed."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div>
          <div
            className="card flex flex-col items-center justify-center gap-2 border-dashed p-10 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const dropped = event.dataTransfer.files?.[0];
              if (dropped) setFile(dropped);
            }}
          >
            <div aria-hidden className="text-3xl">⬆</div>
            <p className="text-sm font-medium">Drop a <code className="code-inline">.ppkg</code> archive here</p>
            <p className="text-xs text-muted">Stored (uncompressed) ZIP entries, pooria.json at the root, ≤ 32 MiB.</p>
            <input
              ref={inputRef}
              type="file"
              accept=".ppkg,application/zip"
              className="sr-only"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <button type="button" className="btn mt-2" onClick={() => inputRef.current?.click()}>
              Choose file
            </button>
            {file ? (
              <div className="mt-3 text-sm">
                <span className="font-mono">{file.name}</span> <span className="text-muted">({formatBytes(file.size)})</span>
              </div>
            ) : null}
            <button type="button" className="btn btn-primary mt-2" onClick={upload} disabled={!file || uploading}>
              {uploading ? 'Validating and publishing…' : 'Publish'}
            </button>
          </div>

          {error ? <pre className="card mt-4 whitespace-pre-wrap border-danger/40 p-4 text-sm text-danger">{error}</pre> : null}

          {result ? (
            <div className="card mt-4 border-success/40 p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="success">{result.created ? 'new package' : 'new version'}</Badge>
                <span className="font-mono">{result.name}@{result.version}</span>
              </div>
              <p className="mt-2 break-all text-xs text-muted">sha256 {result.sha256}</p>
              <div className="mt-2 flex gap-3 text-xs">
                <Link className="link" to={`/packages/${result.name}`}>View package</Link>
                <a className="link" href={`/api/v1/packages/${result.name}/${result.version}/download`}>Download archive</a>
              </div>
            </div>
          ) : null}

          <section className="mt-8">
            <h2 className="mb-3 text-base font-semibold">Your packages</h2>
            {!mine ? (
              <Skeleton className="h-24" />
            ) : mine.length === 0 ? (
              <p className="text-sm text-muted">You have not published any packages yet.</p>
            ) : (
              <ul className="space-y-2">
                {mine.map((pkg) => (
                  <li key={pkg.name} className="card flex flex-wrap items-center gap-2 p-3 text-sm">
                    <Link className="font-mono font-medium hover:underline" to={`/packages/${pkg.name}`}>{pkg.name}</Link>
                    <span className="text-xs text-muted">{pkg.latest ?? 'unreleased'}</span>
                    <span className="text-xs text-muted tabular-nums">{formatNumber(pkg.downloads)} downloads</span>
                    <div className="ml-auto flex gap-2">
                      <button
                        type="button"
                        className="btn text-xs"
                        onClick={() =>
                          api
                            .verifyPackage(pkg.name)
                            .then((response) => setNotice(`${pkg.name}: ${response.data.ok ? 'all archives verified' : 'integrity problem detected'}`))
                            .catch((cause) => setNotice(cause.message))
                        }
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        className="btn text-xs"
                        onClick={() => {
                          const message = window.prompt('Deprecation message (leave empty to un-deprecate)');
                          api
                            .deprecate(pkg.name, message && message.trim() ? message.trim() : null)
                            .then(() => {
                              setNotice(`${pkg.name} updated`);
                              loadMine();
                            })
                            .catch((cause) => setNotice(cause.message));
                        }}
                      >
                        Deprecate
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {notice ? <p className="mt-2 text-xs text-success">{notice}</p> : null}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">How to pack</h2>
            <CodeBlock code={PACK_INSTRUCTIONS} />
          </div>
          <div className="card p-4 text-xs text-muted">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide">Checks performed</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li><code className="code-inline">pooria.json</code> at the archive root, parsed with the same rules as <code className="code-inline">por</code>.</li>
              <li>Name/version validity; duplicate versions rejected.</li>
              <li>ZIP profile: stored entries, no symlinks, no traversal, size limits, CRC on read.</li>
              <li>Declared dependencies must exist and satisfy the range.</li>
              <li>SHA-256 recomputed after writing to disk.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
