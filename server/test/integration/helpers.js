// Prépare une base de test propre. DATABASE_URL doit pointer vers une base JETABLE (voir README).
import { pool } from '../../src/db/pool.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';

export async function resetDatabase() {
  await migrate();
  await pool.query(`TRUNCATE audit_events, notifications, reports, ratings, booking_history, bookings,
                    trips, recurring_schedules, vehicles, user_roles, users, zones RESTART IDENTITY CASCADE`);
  await seed();
}

export async function closeDatabase() {
  await pool.end();
}

/** ISO d'une date dans `hours` heures. */
export const inHours = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();
