import { createDefaultApp } from './index.ts';
import { env } from './env.ts';
import { serve } from '@hono/node-server';

serve({
  fetch: createDefaultApp().fetch,
  port: env.PORT,
});

console.log(`http://localhost:${env.PORT}`);
