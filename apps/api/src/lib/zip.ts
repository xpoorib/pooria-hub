/**
 * Minimal, hostile-input-first ZIP reader for `.ppkg` archives.
 *
 * Mirrors the acceptance rules of POORIA's own reader (`src/zip.c`): stored
 * entries only, bounded entry count and sizes, CRC-32 verified, no traversal,
 * no symlinks, no duplicate names, no encrypted entries, local/central header
 * agreement. Archives are never extracted to disk here — entries are read into
 * memory only.
 */
import { crc32 } from './crypto.js';
import { isSafeRelativePath } from './pkgname.js';

export interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  externalAttributes: number;
}

export interface ZipLimits {
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
  maxNameBytes: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxEntries: 1024,
  maxEntryBytes: 32 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
  maxNameBytes: 512,
};

export class ZipError extends Error {}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export class ZipArchive {
  readonly entries: ZipEntry[] = [];
  private readonly byName = new Map<string, ZipEntry>();

  constructor(
    private readonly buffer: Buffer,
    private readonly limits: ZipLimits = DEFAULT_ZIP_LIMITS,
  ) {
    this.parse();
  }

  private parse(): void {
    const buf = this.buffer;
    if (buf.length < 22) throw new ZipError('archive is too small to be a ZIP file');

    const scanStart = Math.max(0, buf.length - 65_557);
    let eocd = -1;
    for (let i = buf.length - 22; i >= scanStart; i--) {
      if (buf.readUInt32LE(i) === EOCD_SIG) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipError('central directory not found');

    const entryCount = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);

    if (entryCount > this.limits.maxEntries) {
      throw new ZipError(`archive has ${entryCount} entries (limit ${this.limits.maxEntries})`);
    }
    if (cdOffset + cdSize > buf.length) throw new ZipError('central directory points outside the archive');

    let cursor = cdOffset;
    let totalUncompressed = 0;
    for (let i = 0; i < entryCount; i++) {
      if (cursor + 46 > buf.length) throw new ZipError('truncated central directory');
      if (buf.readUInt32LE(cursor) !== CEN_SIG) throw new ZipError('bad central directory signature');

      const flags = buf.readUInt16LE(cursor + 8);
      const method = buf.readUInt16LE(cursor + 10);
      const crc = buf.readUInt32LE(cursor + 16);
      const compressedSize = buf.readUInt32LE(cursor + 20);
      const uncompressedSize = buf.readUInt32LE(cursor + 24);
      const nameLen = buf.readUInt16LE(cursor + 28);
      const extraLen = buf.readUInt16LE(cursor + 30);
      const commentLen = buf.readUInt16LE(cursor + 32);
      const extAttr = buf.readUInt32LE(cursor + 38);
      const localOffset = buf.readUInt32LE(cursor + 42);

      if (nameLen === 0 || nameLen > this.limits.maxNameBytes) throw new ZipError('invalid entry name length');
      if (cursor + 46 + nameLen > buf.length) throw new ZipError('truncated entry name');
      const nameBytes = buf.subarray(cursor + 46, cursor + 46 + nameLen);
      if (nameBytes.includes(0)) throw new ZipError('entry name contains a NUL byte');
      const name = nameBytes.toString('utf8');

      if (entryCount === 1 && name === '' && uncompressedSize === 0) {
        // empty archive marker: nothing to validate
        cursor += 46 + nameLen + extraLen + commentLen;
        continue;
      }
      if (name.endsWith('/')) throw new ZipError(`directory entries are not accepted: ${name}`);
      if (name.includes('\\')) throw new ZipError(`backslash in entry name: ${name}`);
      if (!isSafeRelativePath(name)) throw new ZipError(`unsafe entry path: ${name}`);
      if (flags & 0x1) throw new ZipError(`encrypted entries are not accepted: ${name}`);
      if (method !== 0) {
        throw new ZipError(
          `entry "${name}" uses compression method ${method}; POORIA requires stored entries (repack with: zip -0)`,
        );
      }
      if ((extAttr >>> 16 & 0xf000) === 0xa000) throw new ZipError(`symlink entries are not accepted: ${name}`);
      if (uncompressedSize > this.limits.maxEntryBytes) {
        throw new ZipError(`entry "${name}" is larger than ${this.limits.maxEntryBytes} bytes`);
      }
      if (compressedSize !== uncompressedSize) {
        throw new ZipError(`stored entry "${name}" has mismatched sizes`);
      }
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > this.limits.maxTotalBytes) {
        throw new ZipError(`archive expands beyond ${this.limits.maxTotalBytes} bytes`);
      }
      if (this.byName.has(name)) throw new ZipError(`duplicate entry name: ${name}`);

      const entry: ZipEntry = {
        name,
        method,
        flags,
        crc,
        compressedSize,
        uncompressedSize,
        localHeaderOffset: localOffset,
        externalAttributes: extAttr,
      };
      this.entries.push(entry);
      this.byName.set(name, entry);
      cursor += 46 + nameLen + extraLen + commentLen;
    }
    if (this.entries.length === 0) throw new ZipError('archive is empty');
  }

  /** Reads one stored entry, verifying its local header, size and CRC-32. */
  read(name: string): Buffer {
    const entry = this.byName.get(name);
    if (!entry) throw new ZipError(`entry not found: ${name}`);
    const buf = this.buffer;
    const off = entry.localHeaderOffset;
    if (off + 30 > buf.length) throw new ZipError(`truncated local header: ${name}`);
    if (buf.readUInt32LE(off) !== LOC_SIG) throw new ZipError(`bad local header signature: ${name}`);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const localName = buf.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    if (localName !== entry.name) throw new ZipError(`local/central name mismatch: ${name}`);
    const dataStart = off + 30 + nameLen + extraLen;
    if (dataStart + entry.compressedSize > buf.length) throw new ZipError(`truncated entry data: ${name}`);
    const data = buf.subarray(dataStart, dataStart + entry.compressedSize);
    if (crc32(data) !== entry.crc) throw new ZipError(`CRC mismatch: ${name}`);
    return Buffer.from(data);
  }

  tryRead(name: string): Buffer | null {
    return this.byName.has(name) ? this.read(name) : null;
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  names(): string[] {
    return this.entries.map((e) => e.name);
  }
}
