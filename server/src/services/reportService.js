// Signalements et modération (US-10). Un signalement vise l'autre personne d'une réservation ;
// l'administrateur le classe ou suspend le compte visé. Une suspension prend effet immédiatement :
// les rôles et la suspension sont relus en base à chaque requête (middleware auth).
import { query, withTransaction } from '../db/pool.js';
import { conflict, notFound } from '../errors.js';
import { counterpartId, participantRole, REPORTABLE_STATUSES } from '../domain/ratingRules.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';

export async function createReport(viewer, bookingId, { reason }) {
  return withTransaction(async (client) => {
    const { rows: [b] } = await client.query(
      `SELECT b.id, b.status, b.passenger_id, b.trip_id, t.driver_id
       FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = $1`,
      [bookingId],
    );
    const role = b && participantRole({ viewerId: viewer.id, passengerId: b.passenger_id, driverId: b.driver_id });
    if (!role) throw notFound('Réservation introuvable.');
    if (!REPORTABLE_STATUSES.includes(b.status)) {
      throw conflict("Un signalement n'est possible qu'après l'acceptation de la réservation.");
    }

    const targetId = counterpartId({ role, passengerId: b.passenger_id, driverId: b.driver_id });
    const open = await client.query(
      `SELECT 1 FROM reports WHERE reporter_id = $1 AND target_id = $2 AND trip_id = $3 AND status = 'OPEN'`,
      [viewer.id, targetId, b.trip_id],
    );
    if (open.rowCount > 0) throw conflict('Vous avez déjà un signalement en cours pour cette personne et ce trajet.');

    const { rows: [report] } = await client.query(
      'INSERT INTO reports (reporter_id, target_id, trip_id, reason) VALUES ($1, $2, $3, $4) RETURNING id, status, created_at',
      [viewer.id, targetId, b.trip_id, reason],
    );
    await audit(client, {
      actorId: viewer.id,
      action: 'REPORT_CREATED',
      entity: 'report',
      entityId: report.id,
      details: { targetId, tripId: b.trip_id, bookingId: b.id },
    });
    return { id: report.id, status: report.status, createdAt: report.created_at };
  });
}

/** Liste pour l'administrateur : signalements ouverts d'abord. */
export async function listReports({ status }) {
  const params = [];
  let where = '';
  if (status) {
    params.push(status);
    where = 'WHERE r.status = $1';
  }
  const { rows } = await query(
    `SELECT r.id, r.status, r.reason, r.created_at, r.trip_id,
            rep.id AS reporter_id, rep.first_name AS reporter_first, rep.last_name AS reporter_last,
            tgt.id AS target_id, tgt.first_name AS target_first, tgt.last_name AS target_last,
            tgt.is_suspended AS target_suspended,
            (SELECT COUNT(*)::int FROM reports r2 WHERE r2.target_id = r.target_id) AS target_report_count,
            (SELECT ROUND(AVG(score)::numeric, 1) FROM ratings ra WHERE ra.target_id = r.target_id) AS target_rating,
            oz.name AS origin, dz.name AS destination, t.depart_at
     FROM reports r
     JOIN users rep ON rep.id = r.reporter_id
     JOIN users tgt ON tgt.id = r.target_id
     LEFT JOIN trips t ON t.id = r.trip_id
     LEFT JOIN zones oz ON oz.id = t.origin_zone_id
     LEFT JOIN zones dz ON dz.id = t.dest_zone_id
     ${where}
     ORDER BY (r.status = 'OPEN') DESC, r.created_at DESC
     LIMIT 100`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    reason: r.reason,
    createdAt: r.created_at,
    reporter: { id: r.reporter_id, name: `${r.reporter_first} ${r.reporter_last}` },
    target: {
      id: r.target_id,
      name: `${r.target_first} ${r.target_last}`,
      suspended: r.target_suspended,
      reportCount: r.target_report_count,
      rating: r.target_rating,
    },
    trip: r.trip_id ? { id: r.trip_id, origin: r.origin, destination: r.destination, departAt: r.depart_at } : null,
  }));
}

/** Classer (dismiss) ou suspendre le compte visé (suspend). */
export async function resolveReport(admin, reportId, action) {
  await withTransaction(async (client) => {
    const { rows: [report] } = await client.query('SELECT * FROM reports WHERE id = $1 FOR UPDATE', [reportId]);
    if (!report) throw notFound('Signalement introuvable.');
    if (report.status !== 'OPEN') throw conflict('Ce signalement est déjà traité.');

    if (action === 'suspend') {
      const { rowCount: isAdmin } = await client.query(
        `SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'ADMIN'`,
        [report.target_id],
      );
      if (isAdmin) throw conflict('Un compte administrateur ne peut pas être suspendu depuis cette page.');
      await client.query('UPDATE users SET is_suspended = TRUE, updated_at = now() WHERE id = $1', [report.target_id]);
      await audit(client, {
        actorId: admin.id,
        action: 'USER_SUSPENDED',
        entity: 'user',
        entityId: report.target_id,
        details: { reportId },
      });
    }

    const status = action === 'suspend' ? 'RESOLVED' : 'DISMISSED';
    await client.query('UPDATE reports SET status = $2 WHERE id = $1', [reportId, status]);
    await audit(client, {
      actorId: admin.id,
      action: action === 'suspend' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED',
      entity: 'report',
      entityId: reportId,
      details: { targetId: report.target_id },
    });
    await notify(client, report.reporter_id, 'REPORT_HANDLED', { reportId, outcome: status });
  });
  const all = await listReports({});
  return all.find((r) => r.id === Number(reportId));
}

export async function reactivateUser(admin, userId) {
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      'UPDATE users SET is_suspended = FALSE, updated_at = now() WHERE id = $1 AND is_suspended',
      [userId],
    );
    if (rowCount === 0) throw notFound('Aucun compte suspendu avec cet identifiant.');
    await audit(client, { actorId: admin.id, action: 'USER_REACTIVATED', entity: 'user', entityId: userId });
  });
  return { id: userId, suspended: false };
}
