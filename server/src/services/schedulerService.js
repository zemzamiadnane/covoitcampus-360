// Tâches planifiées (F-10 et fin de cycle de vie). Lancées toutes les 5 minutes par src/index.js,
// et appelables directement dans les tests. Chaque tâche est idempotente : la relancer ne crée
// ni rappel en double ni transition en double.

import { query, withTransaction } from '../db/pool.js';
import { COMPLETION_DELAY_HOURS } from '../domain/tripRules.js';
import { audit } from './auditService.js';

/** Rappel aux passagers acceptés ou confirmés, 1 h avant le départ (une seule fois par réservation). */
export async function sendDepartureReminders() {
  const { rowCount } = await query(
    `INSERT INTO notifications (user_id, type, payload)
     SELECT b.passenger_id, 'DEPARTURE_REMINDER', jsonb_build_object('bookingId', b.id, 'tripId', t.id)
     FROM bookings b
     JOIN trips t ON t.id = b.trip_id
     WHERE b.status IN ('ACCEPTED', 'CONFIRMED')
       AND t.status IN ('PUBLISHED', 'FULL')
       AND t.depart_at > now()
       AND t.depart_at <= now() + interval '1 hour'
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.type = 'DEPARTURE_REMINDER' AND n.user_id = b.passenger_id
           AND (n.payload->>'bookingId')::int = b.id
       )`,
  );
  return rowCount;
}

/**
 * Trajets partis depuis plus de 2 h : le trajet passe à Terminé et les réservations confirmées
 * passent à Effectuée (transition « système »). Ce sont elles qui alimentent les km partagés.
 */
export async function completeFinishedTrips() {
  return withTransaction(async (client) => {
    const { rows: trips } = await client.query(
      `SELECT id FROM trips
       WHERE status IN ('PUBLISHED', 'FULL') AND depart_at < now() - make_interval(hours => $1)
       FOR UPDATE SKIP LOCKED`,
      [COMPLETION_DELAY_HOURS],
    );
    if (trips.length === 0) return 0;
    const ids = trips.map((t) => t.id);

    const { rows: done } = await client.query(
      `UPDATE bookings SET status = 'COMPLETED', updated_at = now()
       WHERE trip_id = ANY($1::int[]) AND status = 'CONFIRMED'
       RETURNING id, trip_id`,
      [ids],
    );
    for (const b of done) {
      await client.query(
        `INSERT INTO booking_history (booking_id, from_status, to_status, actor_id) VALUES ($1, 'CONFIRMED', 'COMPLETED', NULL)`,
        [b.id],
      );
      await audit(client, {
        actorId: null,
        action: 'BOOKING_COMPLETED',
        entity: 'booking',
        entityId: b.id,
        details: { tripId: b.trip_id, from: 'CONFIRMED', to: 'COMPLETED', by: 'system' },
      });
    }

    await client.query(`UPDATE trips SET status = 'COMPLETED', updated_at = now() WHERE id = ANY($1::int[])`, [ids]);
    for (const id of ids) {
      await audit(client, { actorId: null, action: 'TRIP_COMPLETED', entity: 'trip', entityId: id, details: { by: 'system' } });
    }
    return ids.length;
  });
}

export async function runScheduledJobs() {
  const reminders = await sendDepartureReminders();
  const completedTrips = await completeFinishedTrips();
  return { reminders, completedTrips };
}
