import { query } from '../db/pool.js';

/**
 * Journalise une action sensible (F-12). `db` = pool ou client de transaction,
 * pour que l'événement soit annulé avec le reste si la transaction échoue.
 */
export async function audit(db, { actorId, action, entity, entityId = null, details = {} }) {
  await db.query(
    'INSERT INTO audit_events (actor_id, action, entity, entity_id, details) VALUES ($1, $2, $3, $4, $5)',
    [actorId, action, entity, entityId, details],
  );
}

export async function listAuditEvents({ page, pageSize = 20 }) {
  const offset = (page - 1) * pageSize;
  const [{ rows }, { rows: [count] }] = await Promise.all([
    query(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.at,
              u.id AS actor_id, u.first_name AS actor_first_name, u.last_name AS actor_last_name
       FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.at DESC, a.id DESC
       LIMIT $1 OFFSET $2`,
      [pageSize, offset],
    ),
    query('SELECT COUNT(*)::int AS total FROM audit_events'),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      details: r.details,
      at: r.at,
      actor: r.actor_id ? { id: r.actor_id, name: `${r.actor_first_name} ${r.actor_last_name}` } : null,
    })),
    page,
    pageSize,
    total: count.total,
  };
}
