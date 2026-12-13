export interface CompressImageOptions {
  /**
   * Encode quality passed to `canvas.toBlob()`. 0..1.
   */
  quality?: number;
  /**
   * Output MIME type. Defaults to the source file type.
   */
  type?: string;
  /**
   * MIME types that may be re-encoded. Defaults to JPEG, PNG and WebP.
   */
  allowedTypes?: string[];
  /**
   * Skip animated images. Canvas would keep only the first frame.
   * Defaults to true.
   */
  skipAnimated?: boolean;
}

export const DEFAULT_COMPRESSION_QUALITY = 0.75;

export const DEFAULT_COMPRESSIBLE_TYPES: string[] = [
  'image/jpeg',
  'image/png',
  'image/webp'
];

const ANIMATION_HEADER_BYTES = 1024 * 1024;

function normalizeQuality(quality: number | undefined): number {
  if (typeof quality !== 'number' || Number.isNaN(quality)) {
    return DEFAULT_COMPRESSION_QUALITY;
  }

  return Math.min(1, Math.max(0, quality));
}

function hasBytes(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  if (offset + expected.length > bytes.length) {
    return false;
  }

  return expected.every((value: number, index: number): boolean => bytes[offset + index] === value);
}

function isPng(bytes: Uint8Array): boolean {
  return hasBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
}

function isWebp(bytes: Uint8Array): boolean {
  return (
    hasBytes(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    hasBytes(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  );
}

function isGif(bytes: Uint8Array): boolean {
  return hasBytes(bytes, 0, [0x47, 0x49, 0x46, 0x38]);
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let value = '';

  for (let i = 0; i < length; i += 1) {
    value += String.fromCharCode(bytes[offset + i]);
  }

  return value;
}

function readUint32BigEndian(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint32LittleEndian(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] +
    (bytes[offset + 1] << 8) +
    (bytes[offset + 2] << 16) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function hasPngAnimationChunk(bytes: Uint8Array): boolean {
  let offset = 8;

  while (offset + 8 <= bytes.length) {
    const length = readUint32BigEndian(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);

    if (type === 'acTL') {
      return true;
    }

    if (type === 'IDAT' || type === 'IEND') {
      return false;
    }

    offset += 12 + length;
  }

  return false;
}

function hasWebpAnimationChunk(bytes: Uint8Array): boolean {
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const type = readAscii(bytes, offset, 4);
    const length = readUint32LittleEndian(bytes, offset + 4);

    if (type === 'ANIM') {
      return true;
    }

    if (type === 'VP8X' && offset + 9 <= bytes.length) {
      return (bytes[offset + 8] & 0x02) === 0x02;
    }

    offset += 8 + length + (length % 2);
  }

  return false;
}

/**
 * Detects animated PNG, WebP and GIF files without decoding them.
 *
 * GIF is treated as animated because canvas always keeps one frame and the
 * package does not support GIF compression anyway.
 */
export async function isAnimatedImage(file: File): Promise<boolean> {
  try {
    const buffer = await file.slice(0, ANIMATION_HEADER_BYTES).arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (isPng(bytes)) {
      return hasPngAnimationChunk(bytes);
    }

    if (isWebp(bytes)) {
      return hasWebpAnimationChunk(bytes);
    }

    return isGif(bytes);
  } catch (_) {
    return false;
  }
}

export function isCompressibleFile(file: File, allowedTypes: string[] = DEFAULT_COMPRESSIBLE_TYPES): boolean {
  return (
    typeof file === 'object' &&
    file !== null &&
    typeof file.type === 'string' &&
    allowedTypes.includes(file.type)
  );
}

async function compressWithCanvas(file: File, type: string, quality: number): Promise<File | null> {
  if (typeof globalThis.createImageBitmap !== 'function' || typeof document === 'undefined') {
    return null;
  }

  let bitmap: ImageBitmap;

  try {
    bitmap = await globalThis.createImageBitmap(file);
  } catch (_) {
    return null;
  }

  try {
    const canvas: HTMLCanvasElement = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;

    const context: CanvasRenderingContext2D | null = canvas.getContext('2d');

    if (context === null) {
      return null;
    }

    context.drawImage(bitmap, 0, 0);

    const blob: Blob | null = await new Promise<Blob | null>((resolve: BlobCallback): void => {
      canvas.toBlob(resolve, type, quality);
    });

    if (blob === null || blob.type !== type) {
      return null;
    }

    return new File([blob], file.name, {
      type: blob.type,
      lastModified: file.lastModified
    });
  } catch (_) {
    return null;
  } finally {
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

/**
 * Compresses one image. Returns the original file when the file is not
 * supported, is animated, cannot be decoded, or the result would be larger.
 */
export async function compressFile(file: File, options: CompressImageOptions = {}): Promise<File> {
  const allowedTypes = options.allowedTypes ?? DEFAULT_COMPRESSIBLE_TYPES;

  if (!isCompressibleFile(file, allowedTypes)) {
    return file;
  }

  if (options.skipAnimated !== false && (await isAnimatedImage(file))) {
    return file;
  }

  const type = options.type ?? file.type;
  const compressed = await compressWithCanvas(file, type, normalizeQuality(options.quality));

  if (compressed instanceof File && compressed.size < file.size) {
    return compressed;
  }

  return file;
}

/**
 * Compresses a list of files sequentially to limit peak memory. Order and
 * non-image files are preserved.
 */
export async function compressFiles(files: Iterable<File>, options: CompressImageOptions = {}): Promise<File[]> {
  const result: File[] = [];

  for (const file of files) {
    result.push(await compressFile(file, options));
  }

  return result;
}
