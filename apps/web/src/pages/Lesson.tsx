import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import '../lib/monaco';
import { Link, useParams } from 'react-router-dom';
import { api, type LessonDetail, type RunResult } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { Badge, ErrorState, Markdown, PageHeader, Skeleton } from '../components/ui';
import LessonQuiz from '../components/LessonQuiz';

export default function LessonPage() {
  const { slug = '' } = useParams();
  const { theme } = useTheme();
  const { user } = useAuth();
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ passed: boolean; expectedOutput: string | null; result: RunResult } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api
      .lesson(slug)
      .then((response) => {
        setLesson(response.data);
        setCode(response.data.progress.lastCode ?? response.data.starterCode);
        setResult(null);
      })
      .catch((cause) => setError(cause.message));
  }, [slug]);

  if (error) return <ErrorState message={error} />;
  if (!lesson) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const submit = async () => {
    setRunning(true);
    setError(null);
    try {
      const response = await api.runLesson(slug, code);
      setResult(response.data);
    } catch (cause: any) {
      setError(cause.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <PageHeader
        breadcrumb={[{ label: 'Learn', to: '/learn' }, { label: lesson.title }]}
        title={lesson.title}
        description={lesson.summary}
        actions={
          <>
            <Badge tone={lesson.status === 'stable' ? 'success' : 'warning'}>{lesson.status}</Badge>
            {lesson.progress.status === 'completed' ? <Badge tone="primary">completed</Badge> : null}
            <Link to="/learn" className="btn text-xs">
              All lessons
            </Link>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <article className="min-w-0">
          <Markdown html={lesson.contentHtml} />
          <div className="card mt-6 border-primary/40 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Exercise</div>
            <p className="mt-1 text-sm">{lesson.exercise}</p>
          </div>
        </article>

        <section className="min-w-0">
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface2/60 px-3 py-2">
              <span className="text-xs text-muted">{lesson.starterCode === code ? 'Starter code' : 'Your code'}</span>
              <div className="flex gap-2">
                <button type="button" className="btn h-8 px-2 py-0 text-xs" onClick={() => setCode(lesson.starterCode)}>
                  Reset
                </button>
                {user ? (
                  <button type="button" className="btn h-8 px-2 py-0 text-xs" onClick={() => setCode(lesson.solution ?? code)} disabled={!lesson.solution}>
                    Solution
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary h-8 px-3 py-0 text-xs" onClick={submit} disabled={running}>
                  {running ? 'Running…' : 'Run checks'}
                </button>
              </div>
            </div>
            <div className="h-72">
              <Editor
                language="pooria"
                theme={theme === 'dark' ? 'pooria-dark' : 'pooria-light'}
                value={code}
                onChange={(value) => setCode(value ?? '')}
                options={{
                  fontSize: 13,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  padding: { top: 10, bottom: 10 },
                  tabSize: 2,
                  ariaLabel: 'Exercise editor',
                }}
              />
            </div>
          </div>

          {error ? <ErrorState message={error} /> : null}

          <div className="mt-6">
            <LessonQuiz
              slug={slug}
              questions={lesson.quiz}
              previous={lesson.quizResult}
              onGraded={() => {
                api.lesson(slug).then((response) => setLesson(response.data)).catch(() => undefined);
              }}
            />
          </div>

          {result ? (
            <div className={`card mt-3 border-l-4 p-4 ${result.passed ? 'border-l-success' : 'border-l-danger'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={result.passed ? 'success' : 'danger'}>{result.passed ? 'passed' : 'not yet'}</Badge>
                <span className="text-xs text-muted">
                  exit {result.result.exitCode ?? '—'} · {result.result.durationMs} ms
                </span>
              </div>
              {result.expectedOutput ? (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-muted">Expected output</summary>
                  <pre className="mt-2 overflow-x-auto rounded border border-border bg-[var(--code-bg)] p-2 font-mono text-[12px] text-[var(--code-fg)]">
{result.expectedOutput}
                  </pre>
                </details>
              ) : null}
              <div className="mt-3">
                <div className="text-xs uppercase tracking-wide text-muted">Your output</div>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-border bg-[var(--code-bg)] p-2 font-mono text-[12px] text-[var(--code-fg)]">
{result.result.stdout || '(nothing on stdout)'}
                </pre>
                {result.result.stderr ? (
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-danger/40 p-2 font-mono text-[12px] text-danger">
{result.result.stderr}
                  </pre>
                ) : null}
              </div>
              {!user ? <p className="mt-2 text-xs text-muted">Sign in to save progress.</p> : null}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
