import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { authService } from '../services/auth.service.js';
import { registerSchema, loginSchema, refreshSchema } from '../schemas/auth.schemas.js';

const validation = (res: Response, details: unknown): void => {
  res.status(400).json({ error: { code: ErrorCode.VALIDATION_ERROR, message: 'Invalid request', details } });
};

export const authController = {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.register(pool, parsed.data);
      res.status(201).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.login(pool, parsed.data);
      res.status(200).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.refresh(pool, parsed.data.refreshToken);
      res.status(200).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.logout(pool, req.user!.sub);
      res.status(200).json({ data: { ok: true } });
    } catch (e) {
      next(e);
    }
  },

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.me(
        pool,
        req.user!.providerId,
        req.user!.sub,
        req.user!.userType,
      );
      res.status(200).json({ data: { user } });
    } catch (e) {
      next(e);
    }
  },
};
