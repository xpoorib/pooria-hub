import type { FastifyRequest } from 'fastify';
import { ApiError } from './errors.js';

export interface Pagination {
  page: number;
  perPage: number;
  offset: number;
  limit: number;
}

const MAX_PER_PAGE = 100;

export function pagination(query: unknown, defaultPerPage = 20): Pagination {
  const q = (query ?? {}) as Record<string, unknown>;
  const page = clampInt(q.page, 1, 1, 100_000);
  const perPage = clampInt(q.perPage ?? q.per_page ?? q.limit, defaultPerPage, 1, MAX_PER_PAGE);
  return { page, perPage, offset: (page - 1) * perPage, limit: perPage };
}

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function pageMeta(p: Pagination, total: number) {
  return {
    page: p.page,
    perPage: p.perPage,
    total,
    totalPages: Math.max(1, Math.ceil(total / p.perPage)),
  };
}

export function ok<T>(data: T, extra: Record<string, unknown> = {}) {
  return { data, ...extra };
}

export function paginated<T>(items: T[], p: Pagination, total: number) {
  return { data: items, pagination: pageMeta(p, total) };
}

export function clientIp(req: FastifyRequest): string {
  return req.ip || '0.0.0.0';
}

export function bearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1]!.trim() : null;
}

export function requireString(value: unknown, field: string, opts: { min?: number; max?: number } = {}): string {
  if (typeof value !== 'string') throw ApiError.validation(`'${field}' must be a string`, { field });
  const trimmed = value.trim();
  const min = opts.min ?? 1;
  const max = opts.max ?? 10_000;
  if (trimmed.length < min) throw ApiError.validation(`'${field}' is too short`, { field, min });
  if (trimmed.length > max) throw ApiError.validation(`'${field}' is too long`, { field, max });
  return trimmed;
}

export function optionalString(value: unknown, field: string, max = 2048): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw ApiError.validation(`'${field}' must be a string`, { field });
  const trimmed = value.trim();
  if (trimmed.length > max) throw ApiError.validation(`'${field}' is too long`, { field, max });
  return trimmed || null;
}

export function httpUrl(value: string | null, field: string): string | null {
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw ApiError.validation(`'${field}' must be an absolute URL`, { field });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw ApiError.validation(`'${field}' must use http or https`, { field });
  }
  return parsed.toString();
}

export function stringList(value: unknown, field: string, maxItems = 12, maxLength = 32): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw ApiError.validation(`'${field}' must be an array of strings`, { field });
  if (value.length > maxItems) throw ApiError.validation(`'${field}' accepts at most ${maxItems} items`, { field });
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw ApiError.validation(`'${field}' must be an array of strings`, { field });
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxLength) throw ApiError.validation(`'${field}' items are too long`, { field });
    out.push(trimmed);
  }
  return Array.from(new Set(out));
}
