import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { AuthError } from '../services/auth.service.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
  if (err instanceof AuthError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // Log only curated fields — a raw pg error carries the failing SQL and bound
  // params (password_hash, email), which must never reach logs (CLAUDE.md §13).
  const message = err instanceof Error ? err.message : String(err);
  const code = err instanceof Error && 'code' in err ? (err as { code: unknown }).code : undefined;
  // eslint-disable-next-line no-console
  console.error('Unhandled error', { message, code });
  res.status(500).json({ error: { code: ErrorCode.INTERNAL_ERROR, message: 'Internal error' } });
};
