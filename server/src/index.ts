import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import { pathToFileURL } from 'url';
import { env } from './config/env.js';
import aiRouter from './routes/ai.js';
import apiRoutes from './routes/apiRoutes.js';
import authRouter from './routes/auth.js';
import dataRouter from './routes/data.js';
import demoRouter from './routes/demo.js';

export function createServerApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  const allowedOrigins = env.clientUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.nodeEnv !== 'production' || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not permitted by CORS.`));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Id'],
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const globalLimiter = rateLimit({
    windowMs: env.rateLimitWindowMs,
    max: env.rateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and try again shortly.' },
  });
  app.use('/api', globalLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CampusPilot AI API',
      timestamp: new Date().toISOString(),
    });
  });

  // Primary structured route groups
  app.use('/api/auth', authRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/demo', demoRouter);
  app.use('/api', dataRouter);

  // Legacy route compatibility (/api/dashboard, /api/events, /api/timetable, /api/planner/*, /api/assistant/*)
  app.use('/api', apiRoutes);

  // 404 handler for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
// Serve React frontend in production
if (env.nodeEnv === 'production') {
    const clientDist = path.resolve(
        path.dirname(new URL(import.meta.url).pathname),
        '../../client/dist'
    );

    app.use(express.static(clientDist));

    app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(clientDist, 'index.html'));
    });
}
  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status || 400;
    res.status(status).json({ error: err.message || 'Unexpected server error.' });
  });

  return app;
}

export const app = createServerApp();

const isEntryPoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint && env.nodeEnv !== 'test') {
  app.listen(env.port, () => {
    console.log(`CampusPilot AI API listening on http://localhost:${env.port}`);
  });
}

export default app;
