import express from 'express';
import { authRoutes } from './routes/auth.routes.js';
import { errorHandler } from './middleware/error.js';

export const createApp = (): express.Express => {
  const app = express();
  app.use(express.json());
  app.get('/health', (_req, res) => res.json({ data: { ok: true } }));
  app.use('/api/v1/auth', authRoutes);
  app.use(errorHandler);
  return app;
};
