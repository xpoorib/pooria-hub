import { nowIso, type Db } from '../db/index.js';
import { ApiError } from '../lib/errors.js';
import { renderMarkdown } from '../lib/markdown.js';
import type { PublicUser } from './auth.js';
import { newId } from '../lib/ids.js';

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface QuizPublicQuestion {
  id: string;
  prompt: string;
  options: string[];
}

export interface LessonRow {
  id: string;
  slug: string;
  track: 'beginner' | 'intermediate';
  position: number;
  title: string;
  summary: string;
  minutes: number;
  content: string;
  starter_code: string;
  solution: string;
  exercise: string;
  expected_output: string | null;
  quiz: string;
  status: 'stable' | 'experimental';
}

function parseQuiz(raw: string | null | undefined): QuizQuestion[] {
  try {
    const parsed = JSON.parse(raw ?? '[]');
    return Array.isArray(parsed) ? (parsed as QuizQuestion[]) : [];
  } catch {
    return [];
  }
}

/** Answers and explanations never leave the server before submission. */
function publicQuiz(questions: QuizQuestion[]): QuizPublicQuestion[] {
  return questions.map((question) => ({ id: question.id, prompt: question.prompt, options: question.options }));
}

function latestQuizAttempt(db: Db, userId: string, lessonId: string) {
  const row = db.get<{ score: number; total: number; answers: string; created_at: string }>(
    'SELECT score, total, answers, created_at FROM quiz_attempts WHERE user_id = ? AND lesson_id = ? ORDER BY created_at DESC LIMIT 1',
    userId,
    lessonId,
  );
  return row ? { score: row.score, total: row.total, answers: JSON.parse(row.answers), submittedAt: row.created_at } : null;
}

export interface QuizGrade {
  score: number;
  total: number;
  passed: boolean;
  results: { id: string; correct: boolean; correctIndex: number; explanation: string }[];
}

export function gradeQuiz(
  db: Db,
  lesson: LessonRow,
  user: PublicUser | null,
  answers: number[],
): QuizGrade {
  const questions = parseQuiz(lesson.quiz);
  if (questions.length === 0) throw ApiError.notFound('This lesson has no quiz.');
  if (answers.length !== questions.length) {
    throw ApiError.validation(`'answers' must contain exactly ${questions.length} entries.`, { field: 'answers' });
  }
  const results = questions.map((question, index) => {
    const given = answers[index];
    if (!Number.isInteger(given) || given < 0 || given >= question.options.length) {
      throw ApiError.validation(`answer ${index + 1} is not a valid option index.`, { field: 'answers' });
    }
    return {
      id: question.id,
      correct: given === question.answer,
      correctIndex: question.answer,
      explanation: question.explanation,
    };
  });
  const score = results.filter((result) => result.correct).length;
  const total = questions.length;
  if (user) {
    db.run(
      `INSERT INTO quiz_attempts (id, user_id, lesson_id, score, total, answers, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      user.id,
      lesson.id,
      score,
      total,
      JSON.stringify(answers),
      nowIso(),
    );
  }
  return { score, total, passed: score === total, results };
}

export function listLessons(db: Db, userId?: string | null) {
  const lessons = db.all<LessonRow>('SELECT * FROM lessons ORDER BY track, position');
  const progress = userId
    ? db.all<{ lesson_id: string; status: string; attempts: number }>(
        'SELECT lesson_id, status, attempts FROM progress WHERE user_id = ?',
        userId,
      )
    : [];
  const progressMap = new Map(progress.map((p) => [p.lesson_id, p]));
  return lessons.map((lesson) => ({
    slug: lesson.slug,
    track: lesson.track,
    position: lesson.position,
    title: lesson.title,
    summary: lesson.summary,
    minutes: lesson.minutes,
    status: lesson.status,
    quizQuestions: parseQuiz(lesson.quiz).length,
    completed: progressMap.get(lesson.id)?.status === 'completed',
    started: Boolean(progressMap.get(lesson.id)),
    attempts: progressMap.get(lesson.id)?.attempts ?? 0,
  }));
}

export function getLesson(db: Db, slug: string, userId?: string | null) {
  const lesson = db.get<LessonRow>('SELECT * FROM lessons WHERE slug = ?', slug);
  if (!lesson) return null;
  const progress = userId
    ? db.get<{ status: string; attempts: number; last_code: string | null }>(
        'SELECT status, attempts, last_code FROM progress WHERE user_id = ? AND lesson_id = ?',
        userId,
        lesson.id,
      )
    : undefined;
  return {
    slug: lesson.slug,
    track: lesson.track,
    position: lesson.position,
    title: lesson.title,
    summary: lesson.summary,
    minutes: lesson.minutes,
    status: lesson.status,
    content: lesson.content,
    contentHtml: renderMarkdown(lesson.content),
    starterCode: lesson.starter_code,
    exercise: lesson.exercise,
    expectedOutput: lesson.expected_output,
    solution: progress?.status === 'completed' ? lesson.solution : null,
    quiz: publicQuiz(parseQuiz(lesson.quiz)),
    quizResult: userId ? latestQuizAttempt(db, userId, lesson.id) : null,
    progress: progress
      ? { status: progress.status, attempts: progress.attempts, lastCode: progress.last_code }
      : { status: 'not_started', attempts: 0, lastCode: null },
  };
}

export function recordAttempt(
  db: Db,
  user: PublicUser | null,
  lessonId: string,
  code: string,
  completed: boolean,
): void {
  if (!user) return;
  const now = nowIso();
  const existing = db.get<{ attempts: number }>(
    'SELECT attempts FROM progress WHERE user_id = ? AND lesson_id = ?',
    user.id,
    lessonId,
  );
  if (existing) {
    db.run(
      `UPDATE progress SET status = ?, attempts = attempts + 1, last_code = ?, completed_at = ?, updated_at = ?
       WHERE user_id = ? AND lesson_id = ?`,
      completed ? 'completed' : 'started',
      code.slice(0, 64 * 1024),
      completed ? now : null,
      now,
      user.id,
      lessonId,
    );
  } else {
    db.run(
      `INSERT INTO progress (user_id, lesson_id, status, attempts, last_code, completed_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)`,
      user.id,
      lessonId,
      completed ? 'completed' : 'started',
      code.slice(0, 64 * 1024),
      completed ? now : null,
      now,
    );
  }
}

export function learningProgress(db: Db, userId: string) {
  const rows = db.all<{ track: string; total: number; completed: number }>(
    `SELECT l.track AS track, COUNT(*) AS total,
       SUM(CASE WHEN p.status = 'completed' THEN 1 ELSE 0 END) AS completed
     FROM lessons l LEFT JOIN progress p ON p.lesson_id = l.id AND p.user_id = ?
     GROUP BY l.track`,
    userId,
  );
  return rows.map((row) => ({
    track: row.track,
    total: Number(row.total),
    completed: Number(row.completed ?? 0),
  }));
}

export function getLessonById(db: Db, id: string): LessonRow | undefined {
  return db.get<LessonRow>('SELECT * FROM lessons WHERE id = ?', id);
}

export function normalizeOutput(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\s+$/g, '');
}

export function checkExercise(actual: string, expected: string | null): boolean {
  if (!expected) return false;
  return normalizeOutput(actual) === normalizeOutput(expected);
}

export function requireLesson(db: Db, slug: string): LessonRow {
  const lesson = db.get<LessonRow>('SELECT * FROM lessons WHERE slug = ?', slug);
  if (!lesson) throw ApiError.notFound('Lesson not found.');
  return lesson;
}
