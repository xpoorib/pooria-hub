import { useState } from 'react';
import { api, type QuizGrade, type QuizQuestion } from '../lib/api';
import { Badge } from './ui';

/**
 * Server-graded quiz: the browser only ever sees prompts and options, and the
 * explanations arrive after submission together with the correct indexes.
 */
export default function LessonQuiz({
  slug,
  questions,
  previous,
  onGraded,
}: {
  slug: string;
  questions: QuizQuestion[];
  previous: { score: number; total: number } | null;
  onGraded?: () => void;
}) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [grade, setGrade] = useState<QuizGrade | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (questions.length === 0) return null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await api.submitQuiz(slug, answers.map((value) => value ?? -1));
      setGrade(response.data);
      onGraded?.();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-5" aria-labelledby="quiz-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="quiz-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Quiz
        </h2>
        {previous ? (
          <Badge tone={previous.score === previous.total ? 'success' : 'info'}>
            last score {previous.score}/{previous.total}
          </Badge>
        ) : null}
      </div>

      <ol className="mt-4 space-y-5">
        {questions.map((question, index) => {
          const result = grade?.results.find((entry) => entry.id === question.id);
          return (
            <li key={question.id}>
              <fieldset>
                <legend className="text-sm font-medium">
                  {index + 1}. {question.prompt}
                </legend>
                <div className="mt-2 space-y-1.5">
                  {question.options.map((option, optionIndex) => {
                    const id = `${question.id}-${optionIndex}`;
                    const checked = answers[index] === optionIndex;
                    const isCorrect = result?.correctIndex === optionIndex;
                    const isWrongPick = Boolean(result && !result.correct && checked);
                    return (
                      <label
                        key={id}
                        htmlFor={id}
                        className={`flex cursor-pointer items-start gap-2 rounded border px-3 py-2 text-sm ${
                          isCorrect
                            ? 'border-success/60 bg-success/10'
                            : isWrongPick
                              ? 'border-danger/60 bg-danger/10'
                              : checked
                                ? 'border-primary/60 bg-primary/10'
                                : 'border-border'
                        }`}
                      >
                        <input
                          id={id}
                          type="radio"
                          name={question.id}
                          checked={checked}
                          disabled={Boolean(grade)}
                          onChange={() =>
                            setAnswers((current) => current.map((value, position) => (position === index ? optionIndex : value)))
                          }
                          className="mt-0.5 accent-[var(--color-primary)]"
                        />
                        <span>{option}</span>
                      </label>
                    );
                  })}
                </div>
                {result ? (
                  <p className={`mt-2 text-xs ${result.correct ? 'text-success' : 'text-muted'}`}>
                    {result.correct ? 'Correct. ' : 'Not quite. '}
                    {result.explanation}
                  </p>
                ) : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {grade ? (
          <>
            <Badge tone={grade.passed ? 'success' : 'info'}>
              score {grade.score}/{grade.total}
            </Badge>
            <button
              type="button"
              className="btn btn-ghost text-xs"
              onClick={() => {
                setGrade(null);
                setAnswers(questions.map(() => null));
              }}
            >
              Try again
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-primary text-xs"
            onClick={() => void submit()}
            disabled={busy || answers.some((value) => value === null)}
          >
            {busy ? 'Checking…' : 'Check answers'}
          </button>
        )}
        {!grade && answers.some((value) => value === null) ? (
          <span className="text-xs text-muted">Answer every question to submit.</span>
        ) : null}
      </div>
    </section>
  );
}
