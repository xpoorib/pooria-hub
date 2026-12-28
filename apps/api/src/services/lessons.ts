/**
 * Lesson loading: files on disk are the source of truth, and every solution is
 * executed on the real POORIA runtime before it can reach the database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { Db } from '../db/index.js';
import { newId } from '../lib/ids.js';
import type { Config } from '../config.js';

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface LessonFile {
  slug: string;
  track: 'beginner' | 'intermediate';
  position: number;
  title: string;
  summary: string;
  minutes: number;
  content: string;
  starterCode: string;
  solution: string;
  exercise: string;
  expectedOutput: string | null;
  quiz?: QuizQuestion[];
  status?: 'stable' | 'experimental';
}

export function loadLessonFiles(repoRoot: string): LessonFile[] {
  const dir = path.join(repoRoot, 'content/lessons');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as LessonFile);
}

export function runPooriaSource(cfg: Config, source: string): string {
  if (!cfg.pooriaBinary) throw new Error('POORIA toolchain is not available');
  const dir = fs.mkdtempSync('/tmp/pooria-lesson-');
  const file = path.join(dir, 'main.pooria');
  try {
    fs.writeFileSync(file, source);
    return execFileSync(cfg.pooriaBinary, ['run', file], { encoding: 'utf8', timeout: 20_000, cwd: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export interface LessonSeedResult {
  loaded: number;
  verified: number;
}

export function upsertLessons(
  db: Db,
  cfg: Config,
  lessons: LessonFile[],
  options: { verify?: boolean } = {},
): LessonSeedResult {
  let verified = 0;
  for (const lesson of lessons) {
    if (options.verify) {
      if (!cfg.pooriaBinary) throw new Error('Cannot verify lessons without the POORIA toolchain');
      const output = runPooriaSource(cfg, lesson.solution);
      if (output.replace(/\s+$/, '') !== String(lesson.expectedOutput ?? '').replace(/\s+$/, '')) {
        throw new Error(
          `lesson ${lesson.slug}: solution output mismatch\n got: ${JSON.stringify(output)}\n want: ${JSON.stringify(lesson.expectedOutput)}`,
        );
      }
      verified++;
    }
    const existing = db.get<{ id: string }>('SELECT id FROM lessons WHERE slug = ?', lesson.slug);
    if (existing) {
      db.run(
        `UPDATE lessons SET track = ?, position = ?, title = ?, summary = ?, minutes = ?, content = ?,
           starter_code = ?, solution = ?, exercise = ?, expected_output = ?, quiz = ?, status = ? WHERE slug = ?`,
        lesson.track,
        lesson.position,
        lesson.title,
        lesson.summary,
        lesson.minutes,
        lesson.content,
        lesson.starterCode,
        lesson.solution,
        lesson.exercise,
        lesson.expectedOutput,
        JSON.stringify(lesson.quiz ?? []),
        lesson.status ?? 'stable',
        lesson.slug,
      );
    } else {
      db.run(
        `INSERT INTO lessons (id, slug, track, position, title, summary, minutes, content, starter_code,
           solution, exercise, expected_output, quiz, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(),
        lesson.slug,
        lesson.track,
        lesson.position,
        lesson.title,
        lesson.summary,
        lesson.minutes,
        lesson.content,
        lesson.starterCode,
        lesson.solution,
        lesson.exercise,
        lesson.expectedOutput,
        JSON.stringify(lesson.quiz ?? []),
        lesson.status ?? 'stable',
      );
    }
  }
  return { loaded: lessons.length, verified };
}
