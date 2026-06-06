import type { Db } from '../db/client.js';
import type { UserType } from '@car-rental/shared-types';

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  user_type: UserType;
  provider_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_hash: string | null;
}

export const refreshTokenRepo = {
  async create(
    db: Db,
    providerId: string,
    input: { userId: string; userType: UserType; tokenHash: string; expiresAt: Date },
  ): Promise<void> {
    await db.query(
      `INSERT INTO refresh_token (provider_id, user_id, user_type, token_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [providerId, input.userId, input.userType, input.tokenHash, input.expiresAt],
    );
  },

  async findByHash(db: Db, tokenHash: string): Promise<RefreshTokenRow | null> {
    const { rows } = await db.query<RefreshTokenRow>(
      'SELECT * FROM refresh_token WHERE token_hash = $1',
      [tokenHash],
    );
    return rows[0] ?? null;
  },

  async markReplaced(db: Db, oldHash: string, newHash: string): Promise<void> {
    await db.query(
      'UPDATE refresh_token SET replaced_by_token_hash = $2, updated_at = now() WHERE token_hash = $1',
      [oldHash, newHash],
    );
  },

  async revokeChain(db: Db, userId: string): Promise<void> {
    await db.query(
      'UPDATE refresh_token SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
  },
};
