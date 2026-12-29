import { ApiError, ERROR_STATUS } from '../errors.ts';

const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const JPEG_MAGIC = new Uint8Array([0xff, 0xd8, 0xff]);

export interface Photo {
  bytes: Uint8Array;
  mimeType: string;
}

export type PhotoFile = {
  name: string;
  type: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

function fail(code: 'unreadable_photo' | 'unsupported_media_type' | 'payload_too_large', message: string): never {
  throw new ApiError({ status: ERROR_STATUS[code], code, message });
}

async function readBytes(file: PhotoFile): Promise<Uint8Array> {
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && JPEG_MAGIC.every((b, i) => bytes[i] === b);
}

// createPhotoGuard returns a validator that enforces the POST /sales/extractions
// photo validation table for a single `photo` part:
//
//   - missing / not-a-file          -> 422 unreadable_photo
//   - declared MIME != image/jpeg   -> 415 unsupported_media_type
//   - empty or over-limit (4 MB)    -> 413 payload_too_large
//   - missing JPEG magic bytes      -> 422 unreadable_photo
//
// It returns the photo bytes in memory (arrayBuffer only), with no disk or temp files.
export function createPhotoGuard() {
  return async (file: PhotoFile | undefined): Promise<Photo> => {
    if (!file || typeof file.arrayBuffer !== 'function') {
      fail('unreadable_photo', 'The photo could not be read as a sales page.');
    }

    if (file.size <= 0) {
      fail('payload_too_large', 'The photo is larger than 4 MB. Try a smaller photo.');
    }

    const declaredType = (file.type ?? '').toLowerCase();
    if (declaredType !== 'image/jpeg') {
      fail('unsupported_media_type', 'Send the photo as a JPEG image.');
    }

    const bytes = await readBytes(file);

    if (bytes.length > PHOTO_MAX_BYTES) {
      fail('payload_too_large', 'The photo is larger than 4 MB. Try a smaller photo.');
    }

    if (!isJpeg(bytes)) {
      fail('unreadable_photo', 'The photo could not be read as a sales page.');
    }

    return { bytes, mimeType: 'image/jpeg' };
  };
}
