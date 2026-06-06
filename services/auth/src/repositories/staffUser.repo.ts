import type { Db } from '../db/client.js';
import type { StaffRole } from '@car-rental/shared-types';

export interface StaffUserRow {
  id: string;
  provider_id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: StaffRole;
}

export const staffUserRepo = {
  async findByEmail(db: Db, providerId: string, email: string): Promise<StaffUserRow | null> {
    const { rows } = await db.query<StaffUserRow>(
      'SELECT * FROM staff_user WHERE provider_id = $1 AND email = $2',
      [providerId, email],
    );
    return rows[0] ?? null;
  },

  async findById(db: Db, providerId: string, id: string): Promise<StaffUserRow | null> {
    const { rows } = await db.query<StaffUserRow>(
      'SELECT * FROM staff_user WHERE provider_id = $1 AND id = $2',
      [providerId, id],
    );
    return rows[0] ?? null;
  },

  async create(
    db: Db,
    providerId: string,
    input: { email: string; passwordHash: string; firstName: string; lastName: string; role: StaffRole },
  ): Promise<StaffUserRow> {
    const { rows } = await db.query<StaffUserRow>(
      `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [providerId, input.email, input.passwordHash, input.firstName, input.lastName, input.role],
    );
    return rows[0]!;
  },
};
