import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { requireString } from '../lib/http.js';
import { requireUser } from '../services/auth.js';
import {
  checkExercise,
  getLesson,
  gradeQuiz,
  learningProgress,
  listLessons,
  recordAttempt,
  requireLesson,
} from '../services/learn.js';

export const learnRoutes: FastifyPluginAsync = async (app) => {
  app.get('/learn/lessons', async (req) => {
    const query = req.query as { track?: string };
    const lessons = listLessons(app.db, req.auth.user?.id);
    return { data: query.track ? lessons.filter((l) => l.track === query.track) : lessons };
  });

  app.get('/learn/lessons/:slug', async (req) => {
    const lesson = getLesson(app.db, (req.params as { slug: string }).slug, req.auth.user?.id);
    if (!lesson) throw ApiError.notFound('Lesson not found.');
    return { data: lesson };
  });

  app.post(
    '/learn/lessons/:slug/run',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { slug } = req.params as { slug: string };
      const lesson = requireLesson(app.db, slug);
      const body = (req.body ?? {}) as { code?: string };
      const code = requireString(body.code, 'code', { max: app.config.playground.maxSourceBytes });
      if (!app.playground.enabled) {
        throw ApiError.unavailable('Code execution is disabled on this instance because no secure sandbox is available.');
      }
      const result = await app.playground.run(code);
      const passed = checkExercise(result.stdout, lesson.expected_output);
      recordAttempt(app.db, req.auth.user ?? null, lesson.id, code, passed && result.status === 'succeeded');
      return reply.send({
        data: {
          passed: passed && result.status === 'succeeded',
          expectedOutput: lesson.expected_output,
          result,
        },
      });
    },
  );

  app.post(
    '/learn/lessons/:slug/quiz',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      const { slug } = req.params as { slug: string };
      const lesson = requireLesson(app.db, slug);
      const body = (req.body ?? {}) as { answers?: unknown };
      if (!Array.isArray(body.answers)) throw ApiError.validation("'answers' must be an array of option indexes.", { field: 'answers' });
      const answers = body.answers.map((value) => Number(value));
      const grade = gradeQuiz(app.db, lesson, req.auth.user ?? null, answers);
      return { data: grade };
    },
  );

  app.get('/learn/progress', async (req) => {
    const user = requireUser(req);
    return { data: { tracks: learningProgress(app.db, user.id), lessons: listLessons(app.db, user.id) } };
  });
};
