import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { verifyAccessToken, type AccessClaims } from '../lib/jwt.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessClaims;
    }
  }
}

export const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: { code: ErrorCode.INVALID_TOKEN, message: 'Missing token' } });
    return;
  }
  try {
    req.user = verifyAccessToken(header.slice('Bearer '.length));
    next();
  } catch {
    res.status(401).json({ error: { code: ErrorCode.INVALID_TOKEN, message: 'Invalid token' } });
  }
};
