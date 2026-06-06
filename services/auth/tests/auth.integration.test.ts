import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import request from 'supertest';
import { testPool, truncateAll } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
let providerId: string;

const register = (body: Record<string, unknown>) =>
  request(app).post('/api/v1/auth/register').send(body);

const baseStaff = () => ({
  providerId,
  email: 'staff@demo.test',
  password: 'Passw0rd!',
  role: 'staff',
  firstName: 'Sam',
  lastName: 'Staff',
});

beforeAll(async () => {
  // Start from a clean slate so the suite is repeatable across runs — a leftover
  // 'demo-it' provider from a prior run would otherwise violate the unique slug.
  await truncateAll();
  const { rows } = await testPool.query<{ id: string }>(
    "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo','demo-it','en') RETURNING id",
  );
  providerId = rows[0]!.id;
});

beforeEach(async () => {
  await truncateAll();
  const { rows } = await testPool.query<{ id: string }>(
    "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo','demo-it','en') RETURNING id",
  );
  providerId = rows[0]!.id;
});

describe('POST /register', () => {
  it('registers a staff user (201)', async () => {
    const res = await register(baseStaff());
    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBeDefined();
  });

  it('rejects duplicate email (409)', async () => {
    await register(baseStaff());
    const res = await register(baseStaff());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('rejects invalid payload (400)', async () => {
    const res = await register({ ...baseStaff(), password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /login', () => {
  beforeEach(async () => {
    await register(baseStaff());
  });

  it('logs in with correct credentials (200)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.userType).toBe('staff');
  });

  it('rejects wrong password (401)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'nope12345' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects unknown email (401)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'ghost@demo.test', password: 'Passw0rd!' });
    expect(res.status).toBe(401);
  });
});

describe('GET /me', () => {
  it('returns the user with a valid token (200) and 401 without', async () => {
    await register(baseStaff());
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    const token = login.body.data.accessToken as string;

    const ok = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.email).toBe('staff@demo.test');

    const noAuth = await request(app).get('/api/v1/auth/me');
    expect(noAuth.status).toBe(401);
  });
});

describe('POST /refresh', () => {
  it('rotates the refresh token and detects reuse', async () => {
    await register(baseStaff());
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    const oldRefresh = login.body.data.refreshToken as string;

    const first = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: oldRefresh });
    expect(first.status).toBe(200);
    expect(first.body.data.refreshToken).not.toBe(oldRefresh);

    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: oldRefresh });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('POST /logout', () => {
  it('requires auth (401 without token)', async () => {
    const res = await request(app).post('/api/v1/auth/logout');
    expect(res.status).toBe(401);
  });
});
