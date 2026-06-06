import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { testPool, truncateAll } from './helpers/db.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/lib/jwt.js';

const app = createApp();

describe('tenant isolation', () => {
  let providerA: string;
  let providerB: string;
  let userBId: string;

  beforeEach(async () => {
    await truncateAll();
    const a = await testPool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('A','a','en') RETURNING id",
    );
    const b = await testPool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('B','b','en') RETURNING id",
    );
    providerA = a.rows[0]!.id;
    providerB = b.rows[0]!.id;
    const u = await testPool.query<{ id: string }>(
      `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
       VALUES ($1,'b@b.com','x','B','User','staff') RETURNING id`,
      [providerB],
    );
    userBId = u.rows[0]!.id;
  });

  it("provider A's token cannot read provider B's user via /me", async () => {
    const token = signAccessToken({ sub: userBId, providerId: providerA, userType: 'staff' });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('USER_NOT_FOUND');
  });
});
