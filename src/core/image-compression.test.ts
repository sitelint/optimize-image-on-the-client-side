import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  compressFile,
  compressFiles,
  isAnimatedImage,
  isCompressibleFile
} from './image-compression';

function createPng(chunks: Array<{ type: string; data?: number[] }>): File {
  const bytes: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  for (const chunk of chunks) {
    const data = chunk.data ?? [];

    bytes.push(0, 0, 0, data.length);

    for (const character of chunk.type) {
      bytes.push(character.charCodeAt(0));
    }

    bytes.push(...data, 0, 0, 0, 0);
  }

  return new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' });
}

function createWebp(flags: number): File {
  const bytes: number[] = [
    0x52, 0x49, 0x46, 0x46, // RIFF
    22, 0, 0, 0, // size
    0x57, 0x45, 0x42, 0x50, // WEBP
    0x56, 0x50, 0x38, 0x58, // VP8X
    10, 0, 0, 0, // chunk size
    flags, 0, 0, 0, 0, 0, 0, 0, 0
  ];

  return new File([new Uint8Array(bytes)], 'image.webp', { type: 'image/webp' });
}

describe('isCompressibleFile', () => {
  it('accepts JPEG, PNG and WebP', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      assert.equal(isCompressibleFile(new File(['x'], 'image', { type })), true);
    }
  });

  it('rejects other types', () => {
    assert.equal(isCompressibleFile(new File(['x'], 'image.gif', { type: 'image/gif' })), false);
    assert.equal(isCompressibleFile(new File(['x'], 'file.pdf', { type: 'application/pdf' })), false);
  });
});

describe('isAnimatedImage', () => {
  it('detects animated PNG', async () => {
    assert.equal(await isAnimatedImage(createPng([{ type: 'acTL', data: [0, 0, 0, 1] }])), true);
  });

  it('accepts static PNG', async () => {
    assert.equal(await isAnimatedImage(createPng([{ type: 'IDAT' }])), false);
  });

  it('detects animated WebP', async () => {
    assert.equal(await isAnimatedImage(createWebp(0x02)), true);
  });

  it('accepts static WebP', async () => {
    assert.equal(await isAnimatedImage(createWebp(0x00)), false);
  });

  it('treats GIF as animated', async () => {
    const file = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])], 'image.gif', {
      type: 'image/gif'
    });

    assert.equal(await isAnimatedImage(file), true);
  });
});

describe('compressFile', () => {
  it('returns unsupported files unchanged', async () => {
    const file = new File(['x'], 'document.pdf', { type: 'application/pdf' });

    assert.equal(await compressFile(file), file);
  });

  it('returns animated files unchanged', async () => {
    const file = createPng([{ type: 'acTL', data: [0, 0, 0, 1] }]);

    assert.equal(await compressFile(file), file);
  });

  it('returns a smaller compressed file', async () => {
    const original = new File([new Uint8Array(1000)], 'image.jpg', { type: 'image/jpeg' });
    const canvasPrototype = window.HTMLCanvasElement.prototype as any;
    const originalGetContext = canvasPrototype.getContext;
    const originalToBlob = canvasPrototype.toBlob;
    const originalCreateImageBitmap = (globalThis as any).createImageBitmap;

    (globalThis as any).createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
    canvasPrototype.getContext = () => ({ drawImage() {} });
    canvasPrototype.toBlob = (callback: BlobCallback, type?: string) => {
      callback(new Blob([new Uint8Array(10)], { type: type || 'image/jpeg' }));
    };

    try {
      const result = await compressFile(original);

      assert.notEqual(result, original);
      assert.equal(result.type, 'image/jpeg');
      assert.ok(result.size < original.size);
    } finally {
      if (originalCreateImageBitmap === undefined) {
        delete (globalThis as any).createImageBitmap;
      } else {
        (globalThis as any).createImageBitmap = originalCreateImageBitmap;
      }

      canvasPrototype.getContext = originalGetContext;
      canvasPrototype.toBlob = originalToBlob;
    }
  });
});

describe('compressFiles', () => {
  it('preserves order and non-image files', async () => {
    const pdf = new File(['x'], 'document.pdf', { type: 'application/pdf' });
    const png = createPng([{ type: 'IDAT' }]);
    const result = await compressFiles([pdf, png]);

    assert.equal(result.length, 2);
    assert.equal(result[0], pdf);
    assert.equal(result[1], png);
  });
});
