import { useCallback, useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import '../lib/monaco';
import { useSearchParams } from 'react-router-dom';
import { api, type ExampleMeta, type PlaygroundStatus, type RunResult } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { Badge, Tabs } from '../components/ui';

const DEFAULT_SOURCE = `# POORIA runs on its own VM, in a sandbox.
use Math.

let total be 0.
for i from 1 to 10 do
  set total to total + i.
end
print("sum 1..10 = " + to_text(total)).
print("sqrt(144) = " + to_text(Math.sqrt(144.0))).

attempt
  print([1, 2, 3][5]).
rescue e as Error
  print("caught: " + e.message).
end
`;

export default function Playground() {
  const { theme } = useTheme();
  const { t } = useI18n();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [examples, setExamples] = useState<ExampleMeta[]>([]);
  const [status, setStatus] = useState<PlaygroundStatus | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'output' | 'problems'>('output');
  const [snippetInfo, setSnippetInfo] = useState<{ slug: string; title: string; expiresAt: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const editorRef = useRef<any>(null);

  const snippetSlug = params.get('snippet');

  useEffect(() => {
    api.playgroundStatus().then((response) => setStatus(response.data)).catch(() => setStatus(null));
    api.examples().then((response) => setExamples(response.data)).catch(() => setExamples([]));
  }, []);

  useEffect(() => {
    if (!snippetSlug) return;
    api
      .snippet(snippetSlug)
      .then((response) => {
        setSource(response.data.source);
        setSnippetInfo({ slug: response.data.slug, title: response.data.title, expiresAt: response.data.expiresAt });
      })
      .catch((cause) => setError(cause.message));
  }, [snippetSlug]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  const run = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    const started = Date.now();
    try {
      const response = await api.run(source);
      setResult(response.data);
      setTab(response.data.diagnostics.length ? 'problems' : 'output');
    } catch (cause: any) {
      setError(cause.message ?? 'Execution failed.');
      setResult({
        status: 'error',
        stdout: '',
        stderr: `${cause.message}\n`,
        exitCode: null,
        durationMs: Date.now() - started,
        timedOut: false,
        truncated: false,
        diagnostics: [],
        isolation: status?.isolation ?? 'unknown',
      });
    } finally {
      setRunning(false);
    }
  }, [running, source, status?.isolation]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void run();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [run]);

  const share = async () => {
    try {
      const response = await api.createSnippet('Playground snippet', source);
      setParams({ snippet: response.data.slug });
      setSnippetInfo({ slug: response.data.slug, title: 'Playground snippet', expiresAt: response.data.expiresAt });
      setToast('Snippet link created');
    } catch (cause: any) {
      setError(cause.message);
    }
  };

  const download = () => {
    const blob = new Blob([source], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'main.pooria';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const disabled = status ? !status.enabled : false;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Playground</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Compiled and executed by the real POORIA toolchain. {status ? (
              <>
                Sandbox: <code className="code-inline">{status.isolation}</code> · {status.limits.timeoutMs} ms wall clock ·{' '}
                {status.limits.memoryMb} MiB · {status.limits.maxOutputBytes / 1024} KiB output
              </>
            ) : (
              'Loading sandbox limits…'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {snippetInfo ? (
            <Badge tone="info">snippet {snippetInfo.slug}</Badge>
          ) : null}
          {status && !status.enabled ? <Badge tone="danger">execution disabled</Badge> : null}
        </div>
      </div>

      {disabled ? (
        <div className="card mb-4 border-danger/40 p-4 text-sm">
          <strong className="text-danger">Execution is disabled on this instance.</strong> No secure sandbox is available, so public runs
          are refused rather than executed on the host. See <a className="link" href="/docs/security">the security model</a>.
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface2/60 px-3 py-2">
            <select
              aria-label={t('label.examples')}
              className="input h-8 w-auto max-w-[16rem] py-1 text-xs"
              defaultValue=""
              onChange={(event) => {
                const slug = event.target.value;
                if (!slug) return;
                api.example(slug).then((response) => setSource(response.data.code)).catch(() => undefined);
                event.target.value = '';
              }}
            >
              <option value="">{t('label.examples')}…</option>
              {examples.map((example) => (
                <option key={example.slug} value={example.slug}>
                  {example.title}
                </option>
              ))}
            </select>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button type="button" className="btn h-8 px-2 py-0 text-xs" onClick={() => setSource(DEFAULT_SOURCE)}>
                {t('action.reset')}
              </button>
              <button type="button" className="btn h-8 px-2 py-0 text-xs" onClick={share} disabled={!source.trim()}>
                {t('action.share')}
              </button>
              <button type="button" className="btn h-8 px-2 py-0 text-xs" onClick={download}>
                {t('action.download')}
              </button>
              <button
                type="button"
                className="btn btn-primary h-8 px-3 py-0 text-xs"
                onClick={() => void run()}
                disabled={running || disabled}
              >
                {running ? t('action.running') : `${t('action.run')} ⌘↵`}
              </button>
            </div>
          </div>
          <div className="h-[26rem] w-full">
            <Editor
              language="pooria"
              theme={theme === 'dark' ? 'pooria-dark' : 'pooria-light'}
              value={source}
              onChange={(value) => setSource(value ?? '')}
              onMount={(editor) => {
                editorRef.current = editor;
              }}
              options={{
                fontSize: 13,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                lineNumbersMinChars: 3,
                padding: { top: 10, bottom: 10 },
                renderLineHighlight: 'line',
                tabSize: 2,
                automaticLayout: true,
                wordWrap: 'on',
                ariaLabel: 'POORIA source editor',
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-1.5 text-[11px] text-muted">
            <span>
              {source.split('\n').length} lines · {new Blob([source]).size} bytes
              {status ? ` / ${status.limits.maxSourceBytes} max` : ''}
            </span>
            <span>{user ? `signed in as ${user.username}` : 'running anonymously'}</span>
          </div>
        </section>

        <section className="card flex flex-col overflow-hidden">
          <div className="border-b border-border bg-surface2/60 px-3 py-2">
            <Tabs
              ariaLabel="Run output"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'output', label: t('label.output') },
                { id: 'problems', label: t('label.problems'), badge: result?.diagnostics.length || undefined },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-1.5 text-[11px] text-muted">
            <span>
              {t('label.status')}: {result ? <StatusChip result={result} /> : 'idle'}
            </span>
            <span>{t('label.duration')}: {result ? `${result.durationMs} ms` : '—'}</span>
            <span>{t('label.exitCode')}: {result?.exitCode ?? '—'}</span>
            {result?.truncated ? <span className="text-warning">output truncated</span> : null}
          </div>
          <div className="min-h-[22rem] flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-6">
            {!result ? (
              <p className="text-muted">
                Press <kbd className="code-inline">Run</kbd> (or Ctrl/Cmd+Enter). A blocked module, a compile error and a timeout each
                produce a different status here — nothing is simulated.
              </p>
            ) : tab === 'output' ? (
              <>
                <pre className="whitespace-pre-wrap break-words text-fg">{result.stdout || ' '}</pre>
                {result.stderr ? (
                  <pre className="mt-2 whitespace-pre-wrap break-words text-danger">{result.stderr}</pre>
                ) : null}
                {result.status === 'timeout' ? (
                  <p className="mt-2 text-warning">Execution was killed at the time limit.</p>
                ) : null}
              </>
            ) : (
              <ul className="space-y-2">
                {result.diagnostics.length === 0 ? (
                  <li className="text-muted">No compiler diagnostics.</li>
                ) : (
                  result.diagnostics.map((diagnostic, index) => (
                    <li key={index} className="rounded border border-border p-2">
                      <div className="flex items-center gap-2">
                        <Badge tone={diagnostic.severity === 'error' ? 'danger' : 'warning'}>{diagnostic.severity}</Badge>
                        {diagnostic.line ? (
                          <span className="text-muted">
                            line {diagnostic.line}
                            {diagnostic.column ? `:${diagnostic.column}` : ''}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 whitespace-pre-wrap break-words text-fg">{diagnostic.message}</div>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
          {error ? <div className="border-t border-danger/40 px-3 py-2 text-xs text-danger">{error}</div> : null}
          {result?.jobId ? (
            <div className="border-t border-border px-3 py-1.5 text-[10px] text-muted">
              job <code>{result.jobId}</code> · isolation {result.isolation}
            </div>
          ) : null}
        </section>
      </div>

      {toast ? (
        <div role="status" className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-md border border-border bg-surface px-4 py-2 text-sm shadow-xl">
          {toast}
        </div>
      ) : null}

      <p className="mt-4 text-xs text-muted">
        Blocked in the sandbox: <code className="code-inline">Files</code>, <code className="code-inline">Net</code>,{' '}
        <code className="code-inline">HTTP</code>, <code className="code-inline">Web</code>, <code className="code-inline">API</code>,{' '}
        <code className="code-inline">DB</code>, <code className="code-inline">Binary</code> — they reach the filesystem, the network or
        native storage. Shared snippets are public and expire; never paste secrets.
      </p>
    </div>
  );
}

function StatusChip({ result }: { result: RunResult }) {
  const tone =
    result.status === 'succeeded'
      ? 'success'
      : result.status === 'timeout'
        ? 'warning'
        : result.status === 'blocked'
          ? 'info'
          : 'danger';
  return <Badge tone={tone as any}>{result.status}</Badge>;
}
