import { Pool } from 'pg';
import { config } from '../config.js';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? config.DATABASE_URL,
});

export type Db = Pool;
