import { pool } from '../src/db/client.js';
import { hashPassword } from '../src/lib/password.js';

const main = async (): Promise<void> => {
  const existing = await pool.query("SELECT id FROM provider WHERE slug = 'demo'");
  let providerId = existing.rows[0]?.id as string | undefined;
  if (!providerId) {
    const p = await pool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo Rentals','demo','en') RETURNING id",
    );
    providerId = p.rows[0]!.id;
  }
  const hash = await hashPassword('Passw0rd!');
  await pool.query(
    `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
     VALUES ($1,'owner@demo.test',$2,'Demo','Owner','owner')
     ON CONFLICT (provider_id, email) DO NOTHING`,
    [providerId, hash],
  );
  // eslint-disable-next-line no-console
  console.log(`Seeded provider ${providerId} with owner@demo.test / Passw0rd!`);
  await pool.end();
};

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
