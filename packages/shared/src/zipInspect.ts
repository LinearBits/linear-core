/**
 * Reads a ZIP's central directory without inflating anything, so an office
 * document or workbook can be vetted before a single byte is decompressed: how
 * many entries it holds, how big they claim to be, and whether they are
 * encrypted or use unsupported compression.
 */

const EOCD_SIGNATURE = 0x06054b50;
const EOCD64_LOCATOR_SIGNATURE = 0x07064b50;
const EOCD64_SIGNATURE = 0x06064b50;
const CENTRAL_SIGNATURE = 0x02014b50;

const EOCD_MIN_SIZE = 22;
const EOCD64_LOCATOR_SIZE = 20;
const CENTRAL_FIXED_SIZE = 46;
/** The comment that can sit after the end record, so the scan knows where to stop. */
const MAX_COMMENT_SIZE = 0xffff;
const UNKNOWN_32 = 0xffffffff;
const UNKNOWN_16 = 0xffff;

/** Flag bits 0 and 6: traditional password and strong encryption. */
const ENCRYPTED_FLAGS = 0b1000001;
const UTF8_NAME_FLAG = 0x800;

export interface ZipDirEntry {
  readonly name: string;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  /** 0 = stored, 8 = deflate. */
  readonly method: number;
  readonly encrypted: boolean;
}

export interface ZipDirectory {
  readonly entries: ZipDirEntry[];
  readonly totalCompressed: number;
  readonly totalUncompressed: number;
}

export interface ZipLimits {
  readonly maxEntries: number;
  readonly maxTotalBytes: number;
  readonly maxEntryBytes: number;
  /** Uncompressed / compressed ratio ceiling once totalUncompressed exceeds ratioFloorBytes. */
  readonly maxRatio: number;
  /** Small archives skip the ratio check; XML compresses very well and legitimately. */
  readonly ratioFloorBytes: number;
}

export interface ZipCheckOptions {
  readonly requireNonEmpty?: boolean;
  readonly checkEncryption?: boolean;
  readonly checkMethod?: boolean;
}

export type ZipInspectionErrorCode =
  | 'NOT_A_ZIP'
  | 'CORRUPT'
  | 'EMPTY'
  | 'TOO_MANY_ENTRIES'
  | 'ENCRYPTED'
  | 'UNSUPPORTED_METHOD'
  | 'ENTRY_TOO_LARGE'
  | 'TOTAL_TOO_LARGE'
  | 'RATIO_EXCEEDED';

export class ZipInspectionError extends Error {
  readonly code: ZipInspectionErrorCode;
  readonly entryCount: number | undefined;

  constructor(code: ZipInspectionErrorCode, message?: string, entryCount?: number) {
    super(message ?? code);
    this.name = 'ZipInspectionError';
    this.code = code;
    this.entryCount = entryCount;
  }
}

function readU64(view: DataView, offset: number): number {
  const low = view.getUint32(offset, true);
  const high = view.getUint32(offset + 4, true);
  return high * 0x100000000 + low;
}

function findEocd(view: DataView): number {
  const start = Math.max(0, view.byteLength - (EOCD_MIN_SIZE + MAX_COMMENT_SIZE));
  for (let at = view.byteLength - EOCD_MIN_SIZE; at >= start; at -= 1) {
    if (view.getUint32(at, true) !== EOCD_SIGNATURE) continue;
    const commentLength = view.getUint16(at + 20, true);
    if (at + EOCD_MIN_SIZE + commentLength === view.byteLength) return at;
  }
  return -1;
}

interface DirectoryBounds {
  offset: number;
  size: number;
  count: number;
}

function directoryBounds(view: DataView, eocd: number): DirectoryBounds {
  let count = view.getUint16(eocd + 10, true);
  let size = view.getUint32(eocd + 12, true);
  let offset = view.getUint32(eocd + 16, true);

  const needsZip64 = count === UNKNOWN_16 || size === UNKNOWN_32 || offset === UNKNOWN_32;
  const locator = eocd - EOCD64_LOCATOR_SIZE;
  if (locator >= 0 && view.getUint32(locator, true) === EOCD64_LOCATOR_SIGNATURE) {
    const zip64 = readU64(view, locator + 8);
    if (
      zip64 >= 0 &&
      zip64 + 56 <= view.byteLength &&
      view.getUint32(zip64, true) === EOCD64_SIGNATURE
    ) {
      count = readU64(view, zip64 + 32);
      size = readU64(view, zip64 + 40);
      offset = readU64(view, zip64 + 48);
      return { offset, size, count };
    }
  }
  if (needsZip64) throw new ZipInspectionError('NOT_A_ZIP');
  return { offset, size, count };
}

function zip64Sizes(
  view: DataView,
  extraStart: number,
  extraLength: number,
  wanted: { uncompressed: boolean; compressed: boolean },
): { uncompressedSize?: number | undefined; compressedSize?: number | undefined } {
  let at = extraStart;
  const end = extraStart + extraLength;
  while (at + 4 <= end) {
    const id = view.getUint16(at, true);
    const size = view.getUint16(at + 2, true);
    if (at + 4 + size > end) break;
    if (id === 0x0001) {
      let field = at + 4;
      const out: { uncompressedSize?: number | undefined; compressedSize?: number | undefined } =
        {};
      if (wanted.uncompressed && field + 8 <= at + 4 + size) {
        out.uncompressedSize = readU64(view, field);
        field += 8;
      }
      if (wanted.compressed && field + 8 <= at + 4 + size) {
        out.compressedSize = readU64(view, field);
      }
      return out;
    }
    at += 4 + size;
  }
  return {};
}

function decodeName(bytes: Uint8Array, start: number, length: number, utf8: boolean): string {
  const slice = bytes.subarray(start, start + length);
  return new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(slice);
}

/**
 * Parses the ZIP central directory without inflating entries. Enforces `maxEntries`
 * (when provided) before iterating/allocating entry objects.
 */
export function readZipDirectory(buffer: ArrayBuffer, maxEntries?: number): ZipDirectory {
  if (buffer.byteLength < EOCD_MIN_SIZE) throw new ZipInspectionError('NOT_A_ZIP');
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const eocd = findEocd(view);
  if (eocd < 0) throw new ZipInspectionError('NOT_A_ZIP');

  const bounds = directoryBounds(view, eocd);
  if (
    bounds.offset < 0 ||
    bounds.size < 0 ||
    bounds.offset + bounds.size > buffer.byteLength ||
    bounds.count < 0
  ) {
    throw new ZipInspectionError('CORRUPT');
  }
  if (maxEntries !== undefined && bounds.count > maxEntries) {
    throw new ZipInspectionError('TOO_MANY_ENTRIES', undefined, bounds.count);
  }

  const entries: ZipDirEntry[] = [];
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let at = bounds.offset;
  const end = bounds.offset + bounds.size;

  for (let index = 0; index < bounds.count; index += 1) {
    if (at + CENTRAL_FIXED_SIZE > end) {
      throw new ZipInspectionError('CORRUPT');
    }
    if (view.getUint32(at, true) !== CENTRAL_SIGNATURE) {
      throw new ZipInspectionError('NOT_A_ZIP');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    let compressedSize = view.getUint32(at + 20, true);
    let uncompressedSize = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const nameStart = at + CENTRAL_FIXED_SIZE;
    const extraStart = nameStart + nameLength;
    if (extraStart + extraLength + commentLength > end) {
      throw new ZipInspectionError('CORRUPT');
    }
    if (uncompressedSize === UNKNOWN_32 || compressedSize === UNKNOWN_32) {
      const wide = zip64Sizes(view, extraStart, extraLength, {
        uncompressed: uncompressedSize === UNKNOWN_32,
        compressed: compressedSize === UNKNOWN_32,
      });
      if (wide.uncompressedSize !== undefined) uncompressedSize = wide.uncompressedSize;
      if (wide.compressedSize !== undefined) compressedSize = wide.compressedSize;
    }
    entries.push({
      name: decodeName(bytes, nameStart, nameLength, (flags & UTF8_NAME_FLAG) !== 0),
      compressedSize,
      uncompressedSize,
      method,
      encrypted: (flags & ENCRYPTED_FLAGS) !== 0,
    });
    totalCompressed += compressedSize;
    totalUncompressed += uncompressedSize;
    at = extraStart + extraLength + commentLength;
  }

  return { entries, totalCompressed, totalUncompressed };
}

/** Validates a parsed central directory against size, ratio, count, encryption, and method limits. */
export function checkZipDirectory(
  directory: ZipDirectory,
  limits: ZipLimits,
  options: ZipCheckOptions = {},
): void {
  const { requireNonEmpty = true, checkEncryption = true, checkMethod = true } = options;
  if (requireNonEmpty && directory.entries.length === 0) {
    throw new ZipInspectionError('EMPTY');
  }
  if (directory.entries.length > limits.maxEntries) {
    throw new ZipInspectionError('TOO_MANY_ENTRIES', undefined, directory.entries.length);
  }
  if (checkEncryption && directory.entries.some((entry) => entry.encrypted)) {
    throw new ZipInspectionError('ENCRYPTED');
  }
  if (
    checkMethod &&
    directory.entries.some((entry) => entry.method !== 0 && entry.method !== 8)
  ) {
    throw new ZipInspectionError('UNSUPPORTED_METHOD');
  }
  if (directory.entries.some((entry) => entry.uncompressedSize > limits.maxEntryBytes)) {
    throw new ZipInspectionError('ENTRY_TOO_LARGE');
  }
  if (directory.totalUncompressed > limits.maxTotalBytes) {
    throw new ZipInspectionError('TOTAL_TOO_LARGE');
  }
  if (
    directory.totalUncompressed > limits.ratioFloorBytes &&
    directory.totalCompressed > 0 &&
    directory.totalUncompressed / directory.totalCompressed > limits.maxRatio
  ) {
    throw new ZipInspectionError('RATIO_EXCEEDED');
  }
}

/** Reads and vets a ZIP central directory in one step. */
export function inspectZipArchive(
  buffer: ArrayBuffer,
  limits: ZipLimits,
  options?: ZipCheckOptions,
): ZipDirectory {
  const directory = readZipDirectory(buffer, limits.maxEntries);
  checkZipDirectory(directory, limits, options);
  return directory;
}
