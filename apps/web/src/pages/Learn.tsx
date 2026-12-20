import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type LessonSummary } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, PageHeader, Skeleton } from '../components/ui';

const TRACKS = [
  { id: 'beginner' as const, title: 'Beginner path', blurb: 'Syntax, bindings, conditions and loops. No prior POORIA knowledge.' },
  { id: 'intermediate' as const, title: 'Intermediate path', blurb: 'Functions, collections, records, errors and the standard library.' },
];

export default function Learn() {
  const { user } = useAuth();
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null);

  useEffect(() => {
    api.lessons().then((response) => setLessons(response.data)).catch(() => setLessons([]));
  }, []);

  const completed = lessons?.filter((lesson) => lesson.completed).length ?? 0;
  const total = lessons?.length ?? 0;

  return (
    <div>
      <PageHeader
        title="Learning paths"
        description={
          <>
            Nine exercises graded by running your code on the real runtime: the expected output is compared against the sandbox result, so a
            lesson can only be completed when the program actually works.
            {user ? null : ' Sign in to keep your progress.'}
          </>
        }
        actions={
          user ? (
            <div className="card px-4 py-2 text-sm">
              <span className="tabular-nums font-semibold">{completed}</span>
              <span className="text-muted"> / {total} lessons completed</span>
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary">
              Sign in
            </Link>
          )
        }
      />

      <div className="space-y-10">
        {TRACKS.map((track) => {
          const trackLessons = (lessons ?? []).filter((lesson) => lesson.track === track.id);
          const done = trackLessons.filter((lesson) => lesson.completed).length;
          return (
            <section key={track.id}>
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{track.title}</h2>
                  <p className="text-sm text-muted">{track.blurb}</p>
                </div>
                {lessons ? (
                  <div className="text-xs text-muted tabular-nums">
                    {done}/{trackLessons.length}
                  </div>
                ) : null}
              </div>
              {!lessons ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-24" />
                  ))}
                </div>
              ) : (
                <ol className="grid gap-3 sm:grid-cols-2">
                  {trackLessons.map((lesson) => (
                    <li key={lesson.slug}>
                      <Link to={`/learn/${lesson.slug}`} className="card flex h-full items-start gap-3 p-4 transition-colors hover:border-muted">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                            lesson.completed ? 'border-success/50 text-success' : 'border-border text-muted'
                          }`}
                        >
                          {lesson.completed ? '✓' : lesson.position}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{lesson.title}</span>
                            {lesson.status === 'experimental' ? <Badge tone="warning">experimental</Badge> : null}
                          </div>
                          <p className="mt-0.5 text-[13px] text-muted">{lesson.summary}</p>
                          <div className="mt-1 text-[11px] text-muted">
                            {lesson.minutes} min{lesson.attempts ? ` · ${lesson.attempts} attempts` : ''}
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
