import { Hono } from 'hono';
import { env } from './env.ts';
import { onError, notFound } from './errors.ts';
import { extractionsRoute } from './routes/extractions.ts';
import { submissionsRoute } from './routes/submissions.ts';
import { summaryRoute } from './routes/summary.ts';
import type { Extractor } from './gemini/client.ts';
import { GeminiExtractor } from './gemini/client.ts';
import type { SalesRepository } from './db/repository.ts';
import { DrizzleSalesRepository } from './db/repository.ts';
import { db } from './db/client.ts';

type AppDeps = {
  frontendOrigin: string;
  extractor: Extractor;
  repository: SalesRepository;
};

export function createApp(deps: AppDeps) {
  const app = new Hono();

  app.onError(onError);
  app.notFound(notFound);

  // CORS restricted to the configured front end origin.
  app.use('*', async (c, next) => {
    const origin = c.req.header('origin');
    if (origin && origin === deps.frontendOrigin) {
      c.header('Access-Control-Allow-Origin', origin);
    }
    const isPreflight =
      c.req.method === 'OPTIONS' && !!c.req.header('access-control-request-method');
    if (isPreflight) {
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type');
      return c.body(null, 204);
    }
    await next();
  });

  app.route('/sales/extractions', extractionsRoute(deps.extractor));
  app.route('/sales/submissions', submissionsRoute(deps.repository));
  app.route('/sales/daily-summary', summaryRoute(deps.repository));

  return app;
}

export function createDefaultApp() {
  return createApp({
    frontendOrigin: env.FRONTEND_ORIGIN,
    extractor: GeminiExtractor.fromEnv(),
    repository: new DrizzleSalesRepository(),
  });
}

export const app = createDefaultApp();
export default app;

