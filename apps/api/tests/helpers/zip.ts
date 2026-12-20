/** Builds deterministic, stored-only ZIP archives for package tests. */
import { crc32 } from '../../src/lib/crypto.js';

export interface ZipInput {
  name: string;
  data: Buffer | string;
}

export function createZip(entries: ZipInput[], overrides: Partial<Record<'method' | 'rawName', number | string>> = {}): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const name = Buffer.from((overrides.rawName as string) ?? entry.name, 'utf8');
    const crc = crc32(data);
    const method = (overrides.method as number) ?? 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0x21, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0x21, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + data.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, eocd]);
}

export function manifestFor(name: string, version = '1.0.0', extra: Record<string, unknown> = {}) {
  return JSON.stringify({ name, version, description: `${name} test package`, license: 'MIT', ...extra });
}

export function packageZip(
  name: string,
  version = '1.0.0',
  options: { deps?: Record<string, string>; readme?: string; files?: Record<string, string>; extraManifest?: Record<string, unknown> } = {},
): Buffer {
  const entries: ZipInput[] = [
    { name: 'pooria.json', data: manifestFor(name, version, { dependencies: options.deps, ...options.extraManifest }) },
    { name: 'src/main.pooria', data: `print("hello from ${name}").\n` },
  ];
  if (options.readme) entries.push({ name: 'README.md', data: options.readme });
  for (const [file, content] of Object.entries(options.files ?? {})) entries.push({ name: file, data: content });
  return createZip(entries);
}
