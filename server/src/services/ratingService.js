// Évaluations après trajet (US-09) : le passager note le conducteur, le conducteur note le passager.
import { query, withTransaction } from '../db/pool.js';
import { conflict, notFound } from '../errors.js';
import { checkCanRate, counterpartId, participantRole } from '../domain/ratingRules.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { getBooking } from './bookingService.js';

export async function rateBooking(viewer, bookingId, { score, comment }) {
  await withTransaction(async (client) => {
    const { rows: [b] } = await client.query(
      `SELECT b.id, b.status, b.passenger_id, b.trip_id, t.driver_id
       FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = $1`,
      [bookingId],
    );
    const role = b && participantRole({ viewerId: viewer.id, passengerId: b.passenger_id, driverId: b.driver_id });
    if (!role) throw notFound('Réservation introuvable.');

    const targetId = counterpartId({ role, passengerId: b.passenger_id, driverId: b.driver_id });
    const existing = await client.query(
      'SELECT 1 FROM ratings WHERE trip_id = $1 AND author_id = $2 AND target_id = $3',
      [b.trip_id, viewer.id, targetId],
    );
    const refusal = checkCanRate({ bookingStatus: b.status, alreadyRated: existing.rowCount > 0 });
    if (refusal) throw conflict(refusal);

    const { rows: [rating] } = await client.query(
      'INSERT INTO ratings (trip_id, author_id, target_id, score, comment) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [b.trip_id, viewer.id, targetId, score, comment || null],
    );
    await audit(client, {
      actorId: viewer.id,
      action: 'RATING_CREATED',
      entity: 'rating',
      entityId: rating.id,
      details: { bookingId: b.id, tripId: b.trip_id, targetId, score },
    });
    await notify(client, targetId, 'RATING_RECEIVED', { tripId: b.trip_id, score });
  });
  return getBooking(viewer, bookingId);
}

/** Évaluations reçues par un utilisateur : moyenne, nombre et 5 derniers commentaires. */
export async function getUserRatings(userId) {
  const [{ rows: [summary] }, { rows: comments }] = await Promise.all([
    query(
      `SELECT ROUND(AVG(score)::numeric, 1) AS average, COUNT(*)::int AS count FROM ratings WHERE target_id = $1`,
      [userId],
    ),
    query(
      `SELECT r.score, r.comment, r.created_at, a.first_name AS author
       FROM ratings r JOIN users a ON a.id = r.author_id
       WHERE r.target_id = $1 AND r.comment IS NOT NULL
       ORDER BY r.created_at DESC LIMIT 5`,
      [userId],
    ),
  ]);
  return {
    average: summary.average,
    count: summary.count,
    comments: comments.map((c) => ({ score: c.score, comment: c.comment, author: c.author, createdAt: c.created_at })),
  };
}
