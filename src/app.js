import { catalogRoutes } from './catalog.js';
import { transactionRoutes } from './transactions.js';
import { fileURLToPath } from 'node:url';
import { generateSeed } from '../seeds/generate.js';
import swagger from 'swagger-ui-express';
import { openapi } from '../docs/openapi.js';
import express from 'express';
import cors from 'cors';
import { join } from 'node:path';
import { config, scenarios } from './config.js';
import { ApiError, openStore } from './storage/jsonStore.js';

export function identity(req, db, optional = false) {
  const id = req.get('X-User-Id');
  if (!id && optional) return undefined;
  if (!id) throw new ApiError(401, 'USER_REQUIRED', 'Supply X-User-Id.');
  const user = db.users.find(candidate => candidate.id === id);
  if (!user) throw new ApiError(401, 'USER_NOT_FOUND', 'Unknown user.');
  return user;
}

export async function createApp({ settings = config(), clock = () => new Date(), seed, save } = {}) {
  const { scenario, dataDir, origins, timezone } = settings;
  const store = await openStore({ file: join(dataDir, scenario + '.json'), scenario, clock, seed: seed ?? ((key, time) => generateSeed(key, time, timezone)), save });
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: origins, allowedHeaders: ['Content-Type', 'X-User-Id'] }));
  app.use(express.json());
  app.use('/images', express.static(fileURLToPath(new URL('../public/images/', import.meta.url))));
  app.get('/openapi.json', (_req, res) => res.json(openapi));
  app.use('/api-docs', swagger.serve, swagger.setup(openapi));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/meta', (_req, res) => res.json({
    scenario, applicationName: scenarios[scenario], currency: 'AZN', moneyScale: 100, timezone, schemaVersion: 1,
  }));
  app.use('/api', catalogRoutes({ store, scenario, clock, timezone, identity }));
  app.use('/api', transactionRoutes({ store, scenario, clock, timezone, identity }));
  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found.')));
  app.use((error, _req, res, _next) => {
    const problem = error instanceof ApiError ? error :
      error.type === 'entity.parse.failed' ? new ApiError(400, 'BAD_REQUEST', 'Malformed JSON.') :
      error.type === 'entity.too.large' ? new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Body too large.') :
      new ApiError(500, 'INTERNAL_ERROR', 'Unexpected server error.');
    res.status(problem.status).json({ error: { code: problem.code, message: problem.message, details: problem.details } });
  });
  return { app, store };
}




