import { describe, expect, it } from 'vitest';
import { createPhotoGuard, type PhotoFile } from './photo.ts';

function makeFile(opts: {
  name?: string;
  type?: string;
  size?: number;
  arrayBuffer?: ArrayBuffer;
}): PhotoFile {
  return {
    name: opts.name ?? 'photo.jpg',
    type: opts.type ?? 'image/jpeg',
    size: opts.size ?? 1000,
    arrayBuffer: async () => opts.arrayBuffer ?? new ArrayBuffer(1000),
  } as unknown as PhotoFile;
}

describe('POST /sales/extractions photo validation', () => {
  it('missing photo part → 422 unreadable_photo', async () => {
    const guard = createPhotoGuard();
    await expect(guard(undefined as unknown as PhotoFile)).rejects.toMatchObject({
      code: 'unreadable_photo',
      status: 422,
    });
  });

  it('not-a-file part → 422 unreadable_photo', async () => {
    const guard = createPhotoGuard();
    await expect(guard('not a file' as unknown as PhotoFile)).rejects.toMatchObject({
      code: 'unreadable_photo',
      status: 422,
    });
  });

  it('non-JPEG MIME → 415 unsupported_media_type', async () => {
    const guard = createPhotoGuard();
    await expect(guard(makeFile({ type: 'image/png' }))).rejects.toMatchObject({
      code: 'unsupported_media_type',
      status: 415,
    });
  });

  it('empty file → 413 payload_too_large', async () => {
    const guard = createPhotoGuard();
    await expect(guard(makeFile({ size: 0 }))).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
  });

  it('missing JPEG magic bytes → 422 unreadable_photo', async () => {
    const guard = createPhotoGuard();
    const file = makeFile({ arrayBuffer: new ArrayBuffer(4) });
    await expect(guard(file)).rejects.toMatchObject({ code: 'unreadable_photo', status: 422 });
  });

  it('valid JPEG returns bytes and image/jpeg via arrayBuffer only', async () => {
    const guard = createPhotoGuard();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    const file = makeFile({ arrayBuffer: bytes.buffer });
    const photo = await guard(file);
    expect(photo.mimeType).toBe('image/jpeg');
    expect(photo.bytes).toEqual(bytes);
  });
});
