import type { FastifyInstance } from 'fastify';
import { healthRoutes } from './health.js';
import { authRoutes } from './auth.js';
import { packageRoutes } from './packages.js';
import { registryRoutes } from './registry.js';
import { playgroundRoutes } from './playground.js';
import { communityRoutes } from './community.js';
import { projectRoutes } from './projects.js';
import { learnRoutes } from './learn.js';
import { docsRoutes } from './docs.js';
import { searchRoutes } from './search.js';
import { userRoutes } from './users.js';
import { adminRoutes } from './admin.js';
import { metaRoutes } from './meta.js';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(healthRoutes, { prefix: '/api/v1' });
  await app.register(authRoutes, { prefix: '/api/v1' });
  await app.register(packageRoutes, { prefix: '/api/v1' });
  await app.register(playgroundRoutes, { prefix: '/api/v1' });
  await app.register(communityRoutes, { prefix: '/api/v1' });
  await app.register(projectRoutes, { prefix: '/api/v1' });
  await app.register(learnRoutes, { prefix: '/api/v1' });
  await app.register(docsRoutes, { prefix: '/api/v1' });
  await app.register(searchRoutes, { prefix: '/api/v1' });
  await app.register(userRoutes, { prefix: '/api/v1' });
  await app.register(adminRoutes, { prefix: '/api/v1' });
  await app.register(metaRoutes, { prefix: '/api/v1' });
  await app.register(registryRoutes, { prefix: '/registry' });
}
