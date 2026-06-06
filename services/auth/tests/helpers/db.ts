import { Pool } from 'pg';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/car_rental_test';
process.env.DATABASE_URL = url; // ensure config + client use the test DB

export const testPool = new Pool({ connectionString: url });

export const truncateAll = async (): Promise<void> => {
  await testPool.query(
    'TRUNCATE refresh_token, customer, staff_user, provider RESTART IDENTITY CASCADE',
  );
};
