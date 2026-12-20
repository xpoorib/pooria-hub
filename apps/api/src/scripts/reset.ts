import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config.js';

// Development helper: wipe local state (database + stored archives).
const config = loadConfig();
const dbPath = path.join(config.dataDir, 'hub.db');
for (const suffix of ['', '-wal', '-shm']) {
  fs.rmSync(`${dbPath}${suffix}`, { force: true });
}
fs.rmSync(path.join(config.dataDir, 'packages'), { recursive: true, force: true });
fs.rmSync(path.join(config.dataDir, 'playground'), { recursive: true, force: true });
console.log(`reset ${config.dataDir}`);
