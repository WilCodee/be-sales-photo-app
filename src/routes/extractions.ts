import { Hono } from 'hono';
import { createPhotoGuard, type PhotoFile } from '../http/photo.ts';
import type { Extractor } from '../gemini/client.ts';

export function extractionsRoute(extractor: Extractor) {
  const app = new Hono();
  const photoGuard = createPhotoGuard();

  app.post('', async (c) => {
    const formData = await c.req.formData();
    const file = formData.get('photo') as unknown as PhotoFile | undefined;
    const photo = await photoGuard(file);
    const { rows } = await extractor.extract({ bytes: photo.bytes, mimeType: photo.mimeType });
    return c.json({ extractionId: crypto.randomUUID(), rows }, 200);
  });

  return app;
}
