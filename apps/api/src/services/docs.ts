import fs from 'node:fs';
import path from 'node:path';
import { extractHeadings, renderMarkdown, type Heading } from '../lib/markdown.js';

export interface DocPage {
  slug: string;
  version: string;
  title: string;
  group: string;
  order: number;
  summary: string;
  markdown: string;
  html: string;
  headings: Heading[];
  updatedAt: string;
}

export interface DocNavItem {
  slug: string;
  title: string;
  group: string;
  summary: string;
}

const FRONT_MATTER_RE = /^---\n([\s\S]*?)\n---\n/;

function parseFrontMatter(raw: string): { meta: Record<string, string>; body: string } {
  const match = FRONT_MATTER_RE.exec(raw);
  if (!match) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const line of match[1]!.split('\n')) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { meta, body: raw.slice(match[0].length) };
}

/**
 * Documentation is loaded from content/docs/*.md at boot (no DB required).
 *
 * Pages are versioned by the POORIA release they document. `content/docs/VERSION`
 * names the current version and an optional `content/docs/versions.json` lists
 * every published version (newest first); older versions live in
 * `content/docs/versions/<version>/*.md`. Requests for a version that is not
 * published get a 404 listing what is available instead of silently serving
 * current text as if it described an older runtime.
 */
export class DocStore {
  private pages = new Map<string, DocPage>();
  private readonly version: string;
  private readonly published: string[];

  constructor(private readonly dir: string, fallbackVersion = '0.1.0') {
    const versionFile = path.join(dir, 'VERSION');
    this.version =
      (fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : '') || fallbackVersion;
    const versionsFile = path.join(dir, 'versions.json');
    const listed: string[] = fs.existsSync(versionsFile)
      ? (JSON.parse(fs.readFileSync(versionsFile, 'utf8')) as string[])
      : [this.version];
    this.published = [...new Set([this.version, ...listed])].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    ).reverse();
    this.load();
  }

  get currentVersion(): string {
    return this.version;
  }

  versions(): string[] {
    return [...this.published];
  }

  hasVersion(version: string): boolean {
    return this.published.includes(version);
  }

  load(): void {
    this.pages.clear();
    if (!fs.existsSync(this.dir)) return;
    const files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const raw = fs.readFileSync(path.join(this.dir, file), 'utf8');
      const { meta, body } = parseFrontMatter(raw);
      const slug = (meta.slug ?? file.replace(/\.md$/, '')).trim();
      const page: DocPage = {
        slug,
        version: this.version,
        title: meta.title ?? slug,
        group: meta.group ?? 'Guides',
        order: Number(meta.order ?? 100),
        summary: meta.summary ?? '',
        markdown: body,
        html: renderMarkdown(body),
        headings: extractHeadings(body),
        updatedAt: fs.statSync(path.join(this.dir, file)).mtime.toISOString(),
      };
      this.pages.set(slug, page);
    }
  }

  list(): DocNavItem[] {
    return [...this.pages.values()]
      .sort((a, b) => (a.group === b.group ? a.order - b.order : a.group.localeCompare(b.group)))
      .map((page) => ({ slug: page.slug, title: page.title, group: page.group, summary: page.summary }));
  }

  get(slug: string): DocPage | null {
    return this.pages.get(slug) ?? null;
  }

  search(query: string, limit = 10): { slug: string; title: string; excerpt: string }[] {
    const q = query.toLowerCase();
    const results: { slug: string; title: string; excerpt: string; score: number }[] = [];
    for (const page of this.pages.values()) {
      const titleHit = page.title.toLowerCase().includes(q);
      const bodyIndex = page.markdown.toLowerCase().indexOf(q);
      if (!titleHit && bodyIndex < 0) continue;
      const excerpt =
        bodyIndex >= 0
          ? page.markdown
              .slice(Math.max(0, bodyIndex - 80), bodyIndex + 160)
              .replace(/\s+/g, ' ')
              .trim()
          : page.summary;
      results.push({ slug: page.slug, title: page.title, excerpt, score: (titleHit ? 10 : 0) + (bodyIndex >= 0 ? 3 : 0) });
    }
    return results.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score, ...rest }) => {
      void score;
      return rest;
    });
  }
}
