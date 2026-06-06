import { randomBytes, createHmac } from 'node:crypto';
import { config } from '../config.js';

export const generateRefreshToken = (): string => randomBytes(32).toString('hex');

export const hashRefreshToken = (raw: string): string =>
  createHmac('sha256', config.REFRESH_TOKEN_PEPPER).update(raw).digest('hex');
