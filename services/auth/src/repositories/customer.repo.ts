import type { Db } from '../db/client.js';

export interface CustomerRow {
  id: string;
  provider_id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone: string | null;
}

export const customerRepo = {
  async findByEmail(db: Db, providerId: string, email: string): Promise<CustomerRow | null> {
    const { rows } = await db.query<CustomerRow>(
      'SELECT * FROM customer WHERE provider_id = $1 AND email = $2',
      [providerId, email],
    );
    return rows[0] ?? null;
  },

  async findById(db: Db, providerId: string, id: string): Promise<CustomerRow | null> {
    const { rows } = await db.query<CustomerRow>(
      'SELECT * FROM customer WHERE provider_id = $1 AND id = $2',
      [providerId, id],
    );
    return rows[0] ?? null;
  },

  async create(
    db: Db,
    providerId: string,
    input: { email: string; passwordHash: string; firstName: string; lastName: string },
  ): Promise<CustomerRow> {
    const { rows } = await db.query<CustomerRow>(
      `INSERT INTO customer (provider_id, email, password_hash, first_name, last_name)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [providerId, input.email, input.passwordHash, input.firstName, input.lastName],
    );
    return rows[0]!;
  },
};
