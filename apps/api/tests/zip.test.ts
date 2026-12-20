import { describe, expect, it } from 'vitest';
import { ZipArchive, ZipError } from '../src/lib/zip.js';
import { createZip, manifestFor } from './helpers/zip.js';

const good = () =>
  createZip([
    { name: 'pooria.json', data: manifestFor('hello') },
    { name: 'src/main.pooria', data: 'print("hi").\n' },
    { name: 'README.md', data: '# hello\n' },
  ]);

describe('zip reader', () => {
  it('reads stored entries and verifies CRCs', () => {
    const zip = new ZipArchive(good());
    expect(zip.names().sort()).toEqual(['README.md', 'pooria.json', 'src/main.pooria']);
    expect(zip.read('src/main.pooria').toString()).toContain('print');
  });

  it('rejects deflated entries (POORIA requires stored)', () => {
    expect(() => new ZipArchive(createZip([{ name: 'a.txt', data: 'x' }], { method: 8 }))).toThrow(/repack with: zip -0/);
  });

  it('rejects traversal, absolute paths and backslashes', () => {
    for (const name of ['../evil', '/etc/passwd', 'a\\b', 'C:/x']) {
      expect(() => new ZipArchive(createZip([{ name, data: 'x' }])), name).toThrow(ZipError);
    }
  });

  it('rejects duplicate names', () => {
    expect(() => new ZipArchive(createZip([{ name: 'a', data: '1' }, { name: 'a', data: '2' }]))).toThrow(/duplicate/);
  });

  it('rejects a corrupted CRC', () => {
    const buffer = good();
    // flip a byte of the first entry's data (after the 30-byte local header + name)
    const index = 30 + Buffer.byteLength('pooria.json') + 4;
    buffer[index] = buffer[index]! ^ 0xff;
    expect(() => new ZipArchive(buffer).read('pooria.json')).toThrow(/CRC mismatch/);
  });

  it('enforces entry-count limits', () => {
    const entries = Array.from({ length: 5 }, (_, index) => ({ name: `f${index}.txt`, data: 'x' }));
    expect(() => new ZipArchive(createZip(entries), { maxEntries: 3, maxEntryBytes: 1024, maxTotalBytes: 4096, maxNameBytes: 512 })).toThrow(/entries/);
  });

  it('rejects archives without a central directory', () => {
    expect(() => new ZipArchive(Buffer.alloc(64))).toThrow(/central directory not found/);
    expect(() => new ZipArchive(Buffer.alloc(4))).toThrow(/too small/);
  });
});
