import { describe, expect, it } from 'vitest';
import { readZipDirectory, ZipInspectionError } from './zipInspect';

function eocdDeclaringEntries(count: number, dirSize: number): ArrayBuffer {
  const buf = new ArrayBuffer(dirSize + 22);
  const view = new DataView(buf);
  const eocd = dirSize;
  view.setUint32(eocd, 0x06054b50, true);
  view.setUint16(eocd + 10, count, true);
  view.setUint32(eocd + 12, dirSize, true);
  view.setUint32(eocd + 16, 0, true);
  return buf;
}

describe('readZipDirectory maxEntries pre-check', () => {
  it('rejects archives claiming more than maxEntries before parsing central directory headers', () => {
    // 1000 claimed entries inside a buffer with invalid header bytes at offset 0:
    // if maxEntries is checked upfront, TOO_MANY_ENTRIES wins before header parsing throws NOT_A_ZIP.
    const buffer = eocdDeclaringEntries(1000, 5000);
    expect(() => readZipDirectory(buffer, 512)).toThrow(ZipInspectionError);
    try {
      readZipDirectory(buffer, 512);
    } catch (err) {
      expect(err).toBeInstanceOf(ZipInspectionError);
      expect((err as ZipInspectionError).code).toBe('TOO_MANY_ENTRIES');
      expect((err as ZipInspectionError).entryCount).toBe(1000);
    }
  });
});
