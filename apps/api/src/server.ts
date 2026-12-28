import 'dotenv/config';
import { buildApp } from './app.js';
import { cleanupPlaygroundDirs } from './services/playground/runner.js';

const app = await buildApp();

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  try {
    await app.close();
  } finally {
    process.exit(0);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  cleanupPlaygroundDirs(app.config);
  await app.listen({ host: app.config.host, port: app.config.pooriat });
  app.log.info(
    {
      isolation: app.config.playground.isolation,
      por: app.config.pooriaBinary,
      dataDir: app.config.dataDir,
    },
    'POORIA Hub API ready',
  );
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
