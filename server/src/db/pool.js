import pg from 'pg';
import { config } from '../config.js';

// NUMERIC est renvoyé en chaîne par défaut : on le convertit en nombre (montants et km restent petits).
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export function query(text, params) {
  return pool.query(text, params);
}

/**
 * Exécute fn(client) dans une transaction. ROLLBACK automatique en cas d'erreur.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
