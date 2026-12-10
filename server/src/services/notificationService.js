// Notifications simulées dans l'application (F-10) : enregistrées en base, aucun courriel envoyé.
import { query } from '../db/pool.js';

export async function notify(db, userId, type, payload = {}) {
  await db.query('INSERT INTO notifications (user_id, type, payload) VALUES ($1, $2, $3)', [userId, type, payload]);
}

export async function listNotifications(userId) {
  const { rows } = await query(
    `SELECT id, type, payload, read_at, created_at FROM notifications
     WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`,
    [userId],
  );
  return rows.map((r) => ({ id: r.id, type: r.type, payload: r.payload, readAt: r.read_at, createdAt: r.created_at }));
}

export async function markAllRead(userId) {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
}
