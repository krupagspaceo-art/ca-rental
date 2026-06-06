import { ErrorCode } from '@car-rental/shared-types';
import type { UserType, StaffRole } from '@car-rental/shared-types';
import type { Db } from '../db/client.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signAccessToken } from '../lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../lib/refreshToken.js';
import { staffUserRepo } from '../repositories/staffUser.repo.js';
import { customerRepo } from '../repositories/customer.repo.js';
import { refreshTokenRepo } from '../repositories/refreshToken.repo.js';

export class AuthError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  userType: UserType;
  providerId: string;
}

const issueTokens = async (
  db: Db,
  user: { id: string; providerId: string; userType: UserType },
): Promise<{ accessToken: string; refreshToken: string }> => {
  const accessToken = signAccessToken({
    sub: user.id,
    providerId: user.providerId,
    userType: user.userType,
  });
  const raw = generateRefreshToken();
  await refreshTokenRepo.create(db, user.providerId, {
    userId: user.id,
    userType: user.userType,
    tokenHash: hashRefreshToken(raw),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return { accessToken, refreshToken: raw };
};

export const authService = {
  async register(
    db: Db,
    input: {
      providerId: string;
      email: string;
      password: string;
      role: 'customer' | 'staff';
      firstName: string;
      lastName: string;
    },
  ): Promise<{ userId: string }> {
    const passwordHash = await hashPassword(input.password);
    try {
      if (input.role === 'staff') {
        const row = await staffUserRepo.create(db, input.providerId, {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          role: 'staff' as StaffRole,
        });
        return { userId: row.id };
      }
      const row = await customerRepo.create(db, input.providerId, {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
      });
      return { userId: row.id };
    } catch (e) {
      const code = e instanceof Error && 'code' in e ? (e as { code: string }).code : undefined;
      if (code === '23505') {
        throw new AuthError(ErrorCode.EMAIL_ALREADY_REGISTERED, 'Email already registered', 409);
      }
      if (code === '23503') {
        // FK violation: the body referenced a provider that doesn't exist — a client error, not a 500.
        throw new AuthError(ErrorCode.VALIDATION_ERROR, 'Unknown provider', 400);
      }
      throw e;
    }
  },

  async login(
    db: Db,
    input: { providerId: string; email: string; password: string },
  ): Promise<{ accessToken: string; refreshToken: string; user: PublicUser }> {
    const staff = await staffUserRepo.findByEmail(db, input.providerId, input.email);
    const cust = staff ? null : await customerRepo.findByEmail(db, input.providerId, input.email);
    const row = staff ?? cust;
    if (!row) throw new AuthError(ErrorCode.INVALID_CREDENTIALS, 'Invalid credentials', 401);
    const ok = await verifyPassword(row.password_hash, input.password);
    if (!ok) throw new AuthError(ErrorCode.INVALID_CREDENTIALS, 'Invalid credentials', 401);

    const userType: UserType = staff ? 'staff' : 'customer';
    const tokens = await issueTokens(db, {
      id: row.id,
      providerId: row.provider_id,
      userType,
    });
    return {
      ...tokens,
      user: {
        id: row.id,
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        userType,
        providerId: row.provider_id,
      },
    };
  },

  async refresh(
    db: Db,
    rawToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const hash = hashRefreshToken(rawToken);
    const row = await refreshTokenRepo.findByHash(db, hash);
    if (!row || row.expires_at.getTime() < Date.now()) {
      throw new AuthError(ErrorCode.INVALID_TOKEN, 'Invalid token', 401);
    }
    if (row.revoked_at || row.replaced_by_token_hash) {
      // Reuse of an already-rotated token → revoke all of the user's sessions.
      // This catches the sequential-reuse threat (stolen token used later). A
      // concurrent double-use of the same token is NOT detected here (rotation
      // is non-transactional); transactional conditional-claim rotation is
      // deferred to the auth-hardening slice.
      await refreshTokenRepo.revokeChain(db, row.user_id);
      throw new AuthError(ErrorCode.INVALID_TOKEN, 'Invalid token', 401);
    }
    const tokens = await issueTokens(db, {
      id: row.user_id,
      providerId: row.provider_id,
      userType: row.user_type,
    });
    await refreshTokenRepo.markReplaced(db, hash, hashRefreshToken(tokens.refreshToken));
    return tokens;
  },

  async logout(db: Db, userId: string): Promise<void> {
    // Global logout: revokes every active session for the user (no per-device
    // session families in this slice). Per-device logout is a hardening-slice item.
    await refreshTokenRepo.revokeChain(db, userId);
  },

  async me(db: Db, providerId: string, userId: string, userType: UserType): Promise<PublicUser> {
    const row =
      userType === 'staff'
        ? await staffUserRepo.findById(db, providerId, userId)
        : await customerRepo.findById(db, providerId, userId);
    if (!row) throw new AuthError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    return {
      id: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      userType,
      providerId: row.provider_id,
    };
  },
};
