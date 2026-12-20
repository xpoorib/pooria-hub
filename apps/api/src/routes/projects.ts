import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { paginated, pagination, requireString, optionalString, stringList, httpUrl } from '../lib/http.js';
import { requireUser } from '../services/auth.js';
import { createProject, deleteProject, getProject, listProjects, updateProject } from '../services/projects.js';

function parseProjectInput(body: Record<string, unknown>) {
  const screenshotsRaw = stringList(body.screenshots, 'screenshots', 6, 500);
  const screenshots = screenshotsRaw.map((url, index) => {
    const valid = httpUrl(url, `screenshots[${index}]`);
    if (!valid) throw ApiError.validation('Screenshots must be absolute http(s) URLs.', { field: 'screenshots' });
    return valid;
  });
  return {
    name: requireString(body.name, 'name', { min: 2, max: 80 }),
    description: requireString(body.description, 'description', { min: 20, max: 2000 }),
    repoUrl: httpUrl(optionalString(body.repoUrl, 'repoUrl', 300), 'repoUrl'),
    homepage: httpUrl(optionalString(body.homepage, 'homepage', 300), 'homepage'),
    screenshots,
    technologies: stringList(body.technologies, 'technologies', 12, 32),
    tags: stringList(body.tags, 'tags', 8, 24),
    pooriaVersion: optionalString(body.pooriaVersion, 'pooriaVersion', 40),
  };
}

export const projectRoutes: FastifyPluginAsync = async (app) => {
  app.get('/projects', async (req) => {
    const query = req.query as Record<string, string>;
    const p = pagination(query);
    const { items, total } = listProjects(app.db, {
      q: query.q,
      tag: query.tag,
      technology: query.technology,
      featured: query.featured === 'true',
      author: query.author,
      sort: query.sort,
      limit: p.limit,
      offset: p.offset,
    });
    return paginated(items, p, total);
  });

  app.get('/projects/:slug', async (req) => {
    const project = getProject(app.db, (req.params as { slug: string }).slug);
    if (!project) throw ApiError.notFound('Project not found.');
    return { data: project };
  });

  app.post('/projects', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parseProjectInput((req.body ?? {}) as Record<string, unknown>);
    const row = createProject(app.db, user, input);
    return reply.status(201).send({ data: getProject(app.db, row.id) });
  });

  app.patch('/projects/:slug', async (req) => {
    const user = requireUser(req);
    const project = getProject(app.db, (req.params as { slug: string }).slug);
    if (!project) throw ApiError.notFound('Project not found.');
    const input = parseProjectInput({ ...project, ...(req.body as any) });
    const row = updateProject(app.db, user, project.id, input);
    return { data: getProject(app.db, row.id) };
  });

  app.delete('/projects/:slug', async (req) => {
    const user = requireUser(req);
    const project = getProject(app.db, (req.params as { slug: string }).slug);
    if (!project) throw ApiError.notFound('Project not found.');
    deleteProject(app.db, user, project.id);
    return { data: { ok: true } };
  });
};
