// Réservations (F-05, F-06, F-07). Toute écriture se fait dans une transaction qui verrouille
// d'abord la ligne du trajet (SELECT … FOR UPDATE) : deux acceptations simultanées pour la
// dernière place sont traitées l'une après l'autre, et la seconde voit qu'il ne reste rien.

import { query, withTransaction } from '../db/pool.js';
import { conflict, notFound } from '../errors.js';
import { ACTION_TO_STATUS, checkCanRequest, planTransition } from '../domain/bookingRules.js';
import { ACTIVE_STATUSES, SEAT_HOLDING_STATUSES } from '../domain/bookingStateMachine.js';
import { statusForSeats } from '../domain/tripRules.js';
import { serializeTrip } from '../domain/privacy.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { TRIP_SELECT } from './tripService.js';

const BOOKING_WITH_TRIP = `
  SELECT b.id AS booking_id, b.status AS booking_status, b.late_cancellation, b.passenger_id,
         b.created_at AS booking_created_at, b.updated_at AS booking_updated_at,
         p.first_name AS passenger_first_name, p.last_name AS passenger_last_name, p.phone AS passenger_phone,
         pr.average AS passenger_rating_avg, pr.count AS passenger_rating_count,
         x.*
  FROM bookings b
  JOIN users p ON p.id = b.passenger_id
  JOIN (${TRIP_SELECT}) x ON x.id = b.trip_id
  LEFT JOIN LATERAL (
    SELECT ROUND(AVG(score)::numeric, 1) AS average, COUNT(*)::int AS count FROM ratings WHERE target_id = b.passenger_id
  ) pr ON TRUE`;

async function loadHistory(bookingIds) {
  if (bookingIds.length === 0) return new Map();
  const { rows } = await query(
    `SELECT h.booking_id, h.from_status, h.to_status, h.at, u.first_name AS actor_first_name
     FROM booking_history h LEFT JOIN users u ON u.id = h.actor_id
     WHERE h.booking_id = ANY($1::int[]) ORDER BY h.at, h.id`,
    [bookingIds],
  );
  const byBooking = new Map(bookingIds.map((id) => [id, []]));
  for (const r of rows) {
    byBooking.get(r.booking_id).push({ from: r.from_status, to: r.to_status, at: r.at, actor: r.actor_first_name });
  }
  return byBooking;
}

/** Notes déjà données par l'utilisateur sur ces trajets, indexées par « trajet:personne notée ». */
async function loadMyRatings(viewerId, rows) {
  const tripIds = [...new Set(rows.map((r) => r.id))];
  if (tripIds.length === 0) return new Map();
  const { rows: ratings } = await query(
    'SELECT trip_id, target_id, score FROM ratings WHERE author_id = $1 AND trip_id = ANY($2::int[])',
    [viewerId, tripIds],
  );
  return new Map(ratings.map((r) => [`${r.trip_id}:${r.target_id}`, r.score]));
}

/** Le passager n'est entièrement visible par le conducteur qu'une fois sa demande acceptée (F-08). */
function serializePassenger(row) {
  const full = SEAT_HOLDING_STATUSES.includes(row.booking_status) || row.booking_status === 'COMPLETED';
  return {
    id: row.passenger_id,
    firstName: row.passenger_first_name,
    lastName: full ? row.passenger_last_name : `${row.passenger_last_name.charAt(0)}.`,
    ...(full ? { phone: row.passenger_phone ?? null } : {}),
    rating: { average: row.passenger_rating_avg ?? null, count: row.passenger_rating_count ?? 0 },
  };
}

function serializeBooking(row, viewer, history, myRatings = new Map()) {
  const isPassenger = viewer.id === row.passenger_id;
  const ratedPerson = isPassenger ? row.driver_id : row.passenger_id;
  return {
    id: row.booking_id,
    status: row.booking_status,
    lateCancellation: row.late_cancellation,
    createdAt: row.booking_created_at,
    updatedAt: row.booking_updated_at,
    trip: serializeTrip(row, { viewer, viewerBookingStatus: isPassenger ? row.booking_status : undefined }),
    passenger: serializePassenger(row),
    history: history ?? [],
    myRating: myRatings.get(`${row.id}:${ratedPerson}`) ?? null,
  };
}

async function recordTransition(client, { bookingId, from, to, actorId, tripId, details = {} }) {
  await client.query(
    'INSERT INTO booking_history (booking_id, from_status, to_status, actor_id) VALUES ($1, $2, $3, $4)',
    [bookingId, from, to, actorId],
  );
  await audit(client, {
    actorId,
    action: `BOOKING_${to}`,
    entity: 'booking',
    entityId: bookingId,
    details: { tripId, from, to, ...details },
  });
}

/** Demande d'une place (US-03). La place n'est prise qu'à l'acceptation du conducteur. */
export async function requestBooking(viewer, tripId) {
  const bookingId = await withTransaction(async (client) => {
    const { rows: [trip] } = await client.query(
      'SELECT id, driver_id, status, depart_at, seats_available FROM trips WHERE id = $1 FOR UPDATE',
      [tripId],
    );
    if (!trip) throw notFound('Trajet introuvable.');

    const refusal = checkCanRequest({ trip, viewerId: viewer.id });
    if (refusal) throw conflict(refusal);

    const existing = await client.query(
      'SELECT 1 FROM bookings WHERE trip_id = $1 AND passenger_id = $2 AND status = ANY($3::text[])',
      [tripId, viewer.id, ACTIVE_STATUSES],
    );
    if (existing.rowCount > 0) throw conflict('Vous avez déjà une demande en cours pour ce trajet.');

    const { rows: [booking] } = await client.query(
      'INSERT INTO bookings (trip_id, passenger_id) VALUES ($1, $2) RETURNING id',
      [tripId, viewer.id],
    );
    await recordTransition(client, { bookingId: booking.id, from: null, to: 'REQUESTED', actorId: viewer.id, tripId });
    await notify(client, trip.driver_id, 'BOOKING_REQUESTED', { bookingId: booking.id, tripId });
    return booking.id;
  });
  return getBooking(viewer, bookingId);
}

/** Changement de statut (US-04, US-06) : accept, refuse, confirm, cancel, complete, no-show. */
export async function transitionBooking(viewer, bookingId, action) {
  const to = ACTION_TO_STATUS[action];

  await withTransaction(async (client) => {
    const { rows: [ref] } = await client.query('SELECT trip_id FROM bookings WHERE id = $1', [bookingId]);
    if (!ref) throw notFound('Réservation introuvable.');

    // Ordre des verrous toujours identique (trajet, puis réservation) pour éviter les interblocages.
    const { rows: [trip] } = await client.query(
      'SELECT id, driver_id, status, depart_at, seats_available FROM trips WHERE id = $1 FOR UPDATE',
      [ref.trip_id],
    );
    const { rows: [booking] } = await client.query(
      'SELECT id, passenger_id, status FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId],
    );

    let actor = null;
    if (viewer.id === trip.driver_id) actor = 'driver';
    else if (viewer.id === booking.passenger_id) actor = 'passenger';
    if (!actor) throw notFound('Réservation introuvable.'); // ne pas révéler l'existence

    const plan = planTransition({ from: booking.status, to, actor, trip });
    if (plan.error) throw conflict(plan.error);

    if (plan.seatDelta !== 0) {
      const seats = trip.seats_available + plan.seatDelta;
      await client.query('UPDATE trips SET seats_available = $2, status = $3, updated_at = now() WHERE id = $1', [
        trip.id,
        seats,
        statusForSeats(trip.status, seats),
      ]);
    }
    await client.query(
      'UPDATE bookings SET status = $2, late_cancellation = (late_cancellation OR $3), updated_at = now() WHERE id = $1',
      [booking.id, to, plan.lateCancellation],
    );
    await recordTransition(client, {
      bookingId: booking.id,
      from: booking.status,
      to,
      actorId: viewer.id,
      tripId: trip.id,
      details: plan.lateCancellation ? { lateCancellation: true } : {},
    });

    const recipient = actor === 'driver' ? booking.passenger_id : trip.driver_id;
    await notify(client, recipient, `BOOKING_${to}`, { bookingId: booking.id, tripId: trip.id });
  });

  return getBooking(viewer, bookingId);
}

export async function getBooking(viewer, bookingId) {
  const { rows: [row] } = await query(`${BOOKING_WITH_TRIP} WHERE b.id = $1`, [bookingId]);
  const allowed = row && (row.passenger_id === viewer.id || row.driver_id === viewer.id || viewer.roles.includes('ADMIN'));
  if (!allowed) throw notFound('Réservation introuvable.');
  const [history, myRatings] = await Promise.all([loadHistory([row.booking_id]), loadMyRatings(viewer.id, [row])]);
  return serializeBooking(row, viewer, history.get(row.booking_id), myRatings);
}

/** Mes réservations comme passager (US-05), avec l'historique des statuts. */
export async function listMyBookings(viewer) {
  const { rows } = await query(`${BOOKING_WITH_TRIP} WHERE b.passenger_id = $1 ORDER BY x.depart_at DESC, b.id DESC`, [
    viewer.id,
  ]);
  const [history, myRatings] = await Promise.all([loadHistory(rows.map((r) => r.booking_id)), loadMyRatings(viewer.id, rows)]);
  return rows.map((row) => serializeBooking(row, viewer, history.get(row.booking_id), myRatings));
}

/** Demandes reçues sur un de mes trajets (conducteur) ou sur n'importe quel trajet (admin). */
export async function listTripBookings(viewer, tripId) {
  const { rows: [trip] } = await query('SELECT driver_id FROM trips WHERE id = $1', [tripId]);
  if (!trip || (trip.driver_id !== viewer.id && !viewer.roles.includes('ADMIN'))) {
    throw notFound('Trajet introuvable.');
  }
  const { rows } = await query(`${BOOKING_WITH_TRIP} WHERE b.trip_id = $1 ORDER BY b.created_at ASC`, [tripId]);
  const [history, myRatings] = await Promise.all([loadHistory(rows.map((r) => r.booking_id)), loadMyRatings(viewer.id, rows)]);
  return rows.map((row) => {
    const b = serializeBooking(row, viewer, history.get(row.booking_id), myRatings);
    delete b.trip; // le conducteur connaît déjà son trajet
    return b;
  });
}
