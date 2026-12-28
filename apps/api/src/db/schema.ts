/**
 * Database schema and migrations.
 *
 * Storage choice: `node:sqlite` (SQLite) behind a small adapter. The POORIA
 * native store (PooriaDB, `lib/DB.pooria`) was evaluated and rejected for the
 * platform database because it has no queries, no secondary indexes and
 * permits only one writer per process — see docs/POORIA_CAPABILITIES.md.
 * The adapter boundary keeps a future PooriaDB backend feasible.
 *
 * Every migration is applied inside a transaction and recorded via
 * `PRAGMA user_version`, so startup is idempotent.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: /* sql */ `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','moderator','admin')),
        display_name TEXT,
        bio TEXT,
        website TEXT,
        github TEXT,
        avatar_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        password_reset_hash TEXT,
        password_reset_expires TEXT,
        disabled_at TEXT,
        failed_logins INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        ip_hash TEXT,
        user_agent TEXT,
        revoked_at TEXT
      );
      CREATE INDEX sessions_user_idx ON sessions(user_id);

      CREATE TABLE packages (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        homepage TEXT,
        repository TEXT,
        license TEXT,
        keywords TEXT NOT NULL DEFAULT '[]',
        categories TEXT NOT NULL DEFAULT '[]',
        owner_id TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        downloads INTEGER NOT NULL DEFAULT 0,
        featured INTEGER NOT NULL DEFAULT 0,
        deprecated INTEGER NOT NULL DEFAULT 0,
        deprecation_message TEXT,
        -- official packages are mirrored from the upstream POORIA registry tree
        official INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE package_versions (
        id TEXT PRIMARY KEY,
        package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        version TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        archive_path TEXT NOT NULL,
        manifest TEXT NOT NULL,
        readme TEXT,
        dependencies TEXT NOT NULL DEFAULT '{}',
        pooria TEXT,
        published_by TEXT REFERENCES users(id),
        published_at TEXT NOT NULL,
        yanked INTEGER NOT NULL DEFAULT 0,
        downloads INTEGER NOT NULL DEFAULT 0,
        UNIQUE (package_id, version)
      );
      CREATE INDEX package_versions_pkg_idx ON package_versions(package_id);

      CREATE TABLE package_owners (
        package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','maintainer')),
        added_at TEXT NOT NULL,
        PRIMARY KEY (package_id, user_id)
      );

      CREATE TABLE downloads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        version TEXT NOT NULL,
        at TEXT NOT NULL,
        ip_hash TEXT,
        source TEXT NOT NULL DEFAULT 'api'
      );
      CREATE INDEX downloads_pkg_idx ON downloads(package_id, at);

      CREATE TABLE discussions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        category TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
        views INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0,
        locked INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        deleted_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX discussions_cat_idx ON discussions(category, created_at DESC);

      CREATE TABLE comments (
        id TEXT PRIMARY KEY,
        discussion_id TEXT NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id),
        parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        deleted_at TEXT,
        deleted_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX comments_disc_idx ON comments(discussion_id, created_at);

      CREATE TABLE reactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_type TEXT NOT NULL CHECK (target_type IN ('discussion','comment','project')),
        target_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (user_id, target_type, target_id, kind)
      );
      CREATE INDEX reactions_target_idx ON reactions(target_type, target_id);

      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id),
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        repo_url TEXT,
        homepage TEXT,
        screenshots TEXT NOT NULL DEFAULT '[]',
        technologies TEXT NOT NULL DEFAULT '[]',
        tags TEXT NOT NULL DEFAULT '[]',
        pooria_version TEXT,
        featured INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL DEFAULT '{}',
        read_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

      CREATE TABLE reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT REFERENCES users(id),
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        details TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        resolved_by TEXT,
        resolution_note TEXT
      );
      CREATE INDEX reports_status_idx ON reports(status, created_at DESC);

      CREATE TABLE lessons (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        track TEXT NOT NULL CHECK (track IN ('beginner','intermediate')),
        position INTEGER NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        minutes INTEGER NOT NULL DEFAULT 10,
        content TEXT NOT NULL,
        starter_code TEXT NOT NULL,
        solution TEXT NOT NULL,
        exercise TEXT NOT NULL,
        expected_output TEXT,
        status TEXT NOT NULL DEFAULT 'stable' CHECK (status IN ('stable','experimental'))
      );

      CREATE TABLE progress (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('started','completed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_code TEXT,
        completed_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, lesson_id)
      );

      CREATE TABLE playground_jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id),
        source TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed','timeout','error')),
        stdout TEXT NOT NULL DEFAULT '',
        stderr TEXT NOT NULL DEFAULT '',
        diagnostics TEXT NOT NULL DEFAULT '[]',
        exit_code INTEGER,
        duration_ms INTEGER,
        truncated INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        finished_at TEXT
      );
      CREATE INDEX playground_jobs_created_idx ON playground_jobs(created_at DESC);

      CREATE TABLE snippets (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        source TEXT NOT NULL,
        author_id TEXT REFERENCES users(id),
        views INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT
      );

      CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        metadata TEXT NOT NULL DEFAULT '{}',
        ip_hash TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);

      CREATE TABLE github_cache (
        key TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE packages_fts USING fts5(
        name, description, keywords, content='packages', content_rowid='rowid', tokenize='unicode61'
      );
      CREATE TRIGGER packages_ai AFTER INSERT ON packages BEGIN
        INSERT INTO packages_fts(rowid, name, description, keywords)
        VALUES (new.rowid, new.name, new.description, new.keywords);
      END;
      CREATE TRIGGER packages_ad AFTER DELETE ON packages BEGIN
        INSERT INTO packages_fts(packages_fts, rowid, name, description, keywords)
        VALUES ('delete', old.rowid, old.name, old.description, old.keywords);
      END;
      CREATE TRIGGER packages_au AFTER UPDATE ON packages BEGIN
        INSERT INTO packages_fts(packages_fts, rowid, name, description, keywords)
        VALUES ('delete', old.rowid, old.name, old.description, old.keywords);
        INSERT INTO packages_fts(rowid, name, description, keywords)
        VALUES (new.rowid, new.name, new.description, new.keywords);
      END;

      CREATE VIRTUAL TABLE discussions_fts USING fts5(
        title, body, content='discussions', content_rowid='rowid', tokenize='unicode61'
      );
      CREATE TRIGGER discussions_ai AFTER INSERT ON discussions BEGIN
        INSERT INTO discussions_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;
      CREATE TRIGGER discussions_ad AFTER DELETE ON discussions BEGIN
        INSERT INTO discussions_fts(discussions_fts, rowid, title, body)
        VALUES ('delete', old.rowid, old.title, old.body);
      END;
      CREATE TRIGGER discussions_au AFTER UPDATE ON discussions BEGIN
        INSERT INTO discussions_fts(discussions_fts, rowid, title, body)
        VALUES ('delete', old.rowid, old.title, old.body);
        INSERT INTO discussions_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;
    `,
  },
  {
    version: 2,
    name: 'lesson_quizzes',
    sql: `
      ALTER TABLE lessons ADD COLUMN quiz TEXT NOT NULL DEFAULT '[]';

      CREATE TABLE quiz_attempts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        score INTEGER NOT NULL,
        total INTEGER NOT NULL,
        answers TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX quiz_attempts_user_idx ON quiz_attempts(user_id, lesson_id, created_at DESC);
    `,
  },
];
