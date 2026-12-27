import { readFile } from 'node:fs/promises';
import pg from 'pg';
import type { PoolClient } from 'pg';

const databaseUrl = process.env.DATABASE_URL;
const postgresUser = process.env.POSTGRES_USER;
const postgresPassword = process.env.POSTGRES_PASSWORD;

export const pool = new pg.Pool(databaseUrl
  ? { connectionString: databaseUrl }
  : {
    host: process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT || 55432),
    database: process.env.POSTGRES_DB || 'coach_portal',
    user: postgresUser,
    password: postgresPassword,
  });

pool.on('error', (error) => console.error('Ошибка соединения с PostgreSQL:', error.message));

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError as Error;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function initializeDatabase(): Promise<void> {
  if (!databaseUrl && (!postgresUser || !postgresPassword)) {
    throw new Error('Укажите POSTGRES_USER и POSTGRES_PASSWORD или DATABASE_URL в .env.');
  }

  const [schema, demo] = await Promise.all([
    readFile(new URL('../../db/schema.sql', import.meta.url), 'utf8'),
    readFile(new URL('../../db/demo.sql', import.meta.url), 'utf8'),
  ]);

  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(170017)');
    await client.query(schema);
    const marker = await client.query(`
      INSERT INTO app_seeds (name) VALUES ('demo-v1')
      ON CONFLICT DO NOTHING RETURNING name
    `);
    if (marker.rowCount) await client.query(demo);
  });
}
