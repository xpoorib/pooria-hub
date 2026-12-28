import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health', async () => {
    let dbOk = true;
    try {
      app.db.get('SELECT 1 AS ok');
    } catch {
      dbOk = false;
    }
    const porInstalled = Boolean(app.config.pooriaBinary && (app.config.pooriaBinary === 'por' || fs.existsSync(app.config.pooriaBinary)));
    let porVersion: string | null = null;
    if (porInstalled) {
      try {
        const { stdout } = await execFileAsync(app.config.pooriaBinary === 'por' ? 'por' : app.config.pooriaBinary!, ['version'], {
          timeout: 3000,
        });
        porVersion = stdout.trim();
      } catch {
        porVersion = null;
      }
    }
    return {
      status: dbOk ? 'ok' : 'degraded',
      version: '0.1.0',
      time: new Date().toISOString(),
      checks: {
        database: dbOk ? 'ok' : 'fail',
        pooriaRuntime: porInstalled ? 'ok' : 'missing',
        pooriaVersion: porVersion,
        playground: app.config.playground.enabled ? app.config.playground.isolation : 'disabled',
      },
    };
  });

  app.get('/version', async () => ({
    data: {
      api: 'v1',
      hub: '0.1.0',
      pooria: '0.1.0',
      openapi: '/api/v1/openapi.json',
    },
  }));
};
