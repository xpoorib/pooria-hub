import { nowIso, type Db } from '../db/index.js';

export function audit(
  db: Db,
  entry: {
    actorId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
    ipHash?: string | null;
  },
): void {
  db.run(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    entry.actorId ?? null,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    JSON.stringify(entry.metadata ?? {}),
    entry.ipHash ?? null,
    nowIso(),
  );
}
