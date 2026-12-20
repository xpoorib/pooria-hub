import crypto from 'node:crypto';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/** Monotonic-ish, URL-safe 26 character identifier (Crockford base32 ULID shape). */
export function newId(): string {
  const time = Date.now();
  let out = '';
  let t = time;
  for (let i = 0; i < 10; i++) {
    out = ALPHABET[t % 32] + out;
    t = Math.floor(t / 32);
  }
  const random = crypto.randomBytes(16);
  for (let i = 0; i < 16; i++) out += ALPHABET[random[i]! % 32];
  return out;
}

export function slugify(input: string, maxLength = 60): string {
  const slug = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug || 'item';
}
