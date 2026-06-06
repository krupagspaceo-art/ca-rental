import type { MigrationBuilder } from 'node-pg-migrate';

export const up = (pgm: MigrationBuilder): void => {
  pgm.createExtension('pgcrypto', { ifNotExists: true });
  pgm.createExtension('citext', { ifNotExists: true });

  pgm.createTable('provider', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'text', notNull: true },
    slug: { type: 'text', notNull: true, unique: true },
    default_locale: { type: 'text', notNull: true, check: "default_locale in ('en','ar')" },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('staff_user', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: {
      type: 'uuid',
      notNull: true,
      references: 'provider(id)',
      onDelete: 'CASCADE',
    },
    email: { type: 'citext', notNull: true },
    password_hash: { type: 'text', notNull: true },
    first_name: { type: 'text', notNull: true },
    last_name: { type: 'text', notNull: true },
    role: { type: 'text', notNull: true, check: "role in ('owner','admin','staff')" },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('staff_user', 'staff_user_provider_email_uk', {
    unique: ['provider_id', 'email'],
  });

  pgm.createTable('customer', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: {
      type: 'uuid',
      notNull: true,
      references: 'provider(id)',
      onDelete: 'CASCADE',
    },
    email: { type: 'citext', notNull: true },
    password_hash: { type: 'text', notNull: true },
    first_name: { type: 'text', notNull: true },
    last_name: { type: 'text', notNull: true },
    phone: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('customer', 'customer_provider_email_uk', {
    unique: ['provider_id', 'email'],
  });

  pgm.createTable('refresh_token', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    user_type: { type: 'text', notNull: true, check: "user_type in ('staff','customer')" },
    provider_id: { type: 'uuid', notNull: true },
    token_hash: { type: 'text', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_at: { type: 'timestamptz' },
    replaced_by_token_hash: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

export const down = (pgm: MigrationBuilder): void => {
  pgm.dropTable('refresh_token');
  pgm.dropTable('customer');
  pgm.dropTable('staff_user');
  pgm.dropTable('provider');
};
