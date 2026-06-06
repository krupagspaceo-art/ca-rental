import type { Db } from '../db/client.js';

export interface ProviderRow {
  id: string;
  name: string;
  slug: string;
  default_locale: string;
}

export const providerRepo = {
  async findById(db: Db, id: string): Promise<ProviderRow | null> {
    const { rows } = await db.query<ProviderRow>(
      'SELECT id, name, slug, default_locale FROM provider WHERE id = $1',
      [id],
    );
    return rows[0] ?? null;
  },
};
