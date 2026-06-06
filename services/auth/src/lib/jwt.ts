import jwt from 'jsonwebtoken';
import type { UserType } from '@car-rental/shared-types';
import { config } from '../config.js';

export interface AccessClaims {
  sub: string;
  providerId: string;
  userType: UserType;
}

export const signAccessToken = (claims: AccessClaims): string =>
  // config types JWT_ACCESS_TTL as a plain string; SignOptions wants number | StringValue
  jwt.sign(claims, config.JWT_ACCESS_SECRET, {
    expiresIn: config.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
  });

export const verifyAccessToken = (token: string): AccessClaims => {
  const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET);
  if (typeof decoded === 'string') throw new Error('Invalid token payload');
  const { sub, providerId, userType } = decoded as jwt.JwtPayload & AccessClaims;
  if (!sub || !providerId) throw new Error('Invalid token claims');
  if (userType !== 'staff' && userType !== 'customer') throw new Error('Invalid token claims');
  return { sub, providerId, userType };
};
