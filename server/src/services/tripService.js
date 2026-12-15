import { config } from '../config.js';
import { query, withTransaction } from '../db/pool.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { estimatedRoadKm } from '../domain/distance.js';
import { checkCanCancelTrip, checkTripRules } from '../domain/tripRules.js';
import { serializeTrip } from '../domain/privacy.js';
import { ACTIVE_STATUSES, isLateCancellation } from '../domain/bookingStateMachine.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';

export const PAGE_SIZE = 10;

export const TRIP_SELECT = `
  SELECT t.*,
         oz.name AS origin_name, dz.name AS dest_name,
         u.first_name AS driver_first_name, u.last_name AS driver_last_name,
         u.phone AS driver_phone, u.email AS driver_email,
         u.pref_non_smoker, u.pref_luggage, u.pref_pets,
         v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.plate AS vehicle_plate
  FROM trips t
  JOIN zones oz ON oz.id = t.origin_zone_id
  JOIN zones dz ON dz.id = t.dest_zone_id
  JOIN users u ON u.id = t.driver_id
  JOIN vehicles v ON v.id = t.vehicle_id`;

export async function listZones() {
  const { rows } = await query('SELECT id, name FROM zones ORDER BY name');
  return rows;
}

export async function createTrip(viewer, input) {
  const { rows: [vehicle] } = await query('SELECT id, seats FROM vehicles WHERE owner_id = $1', [viewer.id]);
  if (!vehicle) throw conflict('Déclarez d\'abord votre véhicule dans votre profil.');

  const { rows: zones } = await query('SELECT id, center_lat, center_lng FROM zones WHERE id = ANY($1::int[])', [
    [input.originZoneId, input.destZoneId],
  ]);
  const origin = zones.find((z) => z.id === input.originZoneId);
  const dest = zones.find((z) => z.id === input.destZoneId);
  const zoneErrors = [];
  if (!origin) zoneErrors.push({ field: 'originZoneId', message: "Zone d'origine inconnue." });
  if (!dest) zoneErrors.push({ field: 'destZoneId', message: 'Zone de destination inconnue.' });
  if (zoneErrors.length) throw badRequest('Certaines données sont invalides.', zoneErrors);

  const ruleErrors = checkTripRules({
    departAt: input.departAt,
    originZoneId: input.originZoneId,
    destZoneId: input.destZoneId,
    seatsOffered: input.seatsOffered,
    vehicleSeats: vehicle.seats,
  });
  if (ruleErrors.length) throw badRequest('Le trajet ne respecte pas les règles de publication.', ruleErrors);

  const distanceKm = estimatedRoadKm(
    { lat: origin.center_lat, lng: origin.center_lng },
    { lat: dest.center_lat, lng: dest.center_lng },
  );

  const tripId = await withTransaction(async (client) => {
    const { rows: [trip] } = await client.query(
      `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                          seats_offered, seats_available, contribution, distance_km, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10)
       RETURNING id`,
      [
        viewer.id,
        vehicle.id,
        input.originZoneId,
        input.destZoneId,
        input.meetingPoint,
        input.departAt,
        input.seatsOffered,
        input.contribution,
        distanceKm,
        input.notes || null,
      ],
    );
    await audit(client, {
      actorId: viewer.id,
      action: 'TRIP_CREATED',
      entity: 'trip',
      entityId: trip.id,
      details: { seatsOffered: input.seatsOffered, departAt: input.departAt },
    });
    return trip.id;
  });

  return getTrip(tripId, viewer);
}

/**
 * Recherche (F-04) : trajets futurs, publiés, avec au moins une place libre.
 * Filtres facultatifs : zones, date et plage horaire en heure locale du collège.
 * Tri : départ le plus proche d'abord. Pagination de 10.
 */
export async function searchTrips(viewer, { originZoneId, destZoneId, date, timeFrom, timeTo, page }) {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  const conditions = [`t.status = 'PUBLISHED'`, 't.depart_at > now()', 't.seats_available > 0'];
  // Le fuseau n'est ajouté comme paramètre que s'il sert : PostgreSQL refuse un paramètre inutilisé.
  let tzParam = null;
  const localTime = () => {
    tzParam ??= add(config.appTimezone);
    return `(t.depart_at AT TIME ZONE ${tzParam})`;
  };

  if (originZoneId) conditions.push(`t.origin_zone_id = ${add(originZoneId)}`);
  if (destZoneId) conditions.push(`t.dest_zone_id = ${add(destZoneId)}`);
  if (date) conditions.push(`${localTime()}::date = ${add(date)}::date`);
  if (timeFrom) conditions.push(`${localTime()}::time >= ${add(timeFrom)}::time`);
  if (timeTo) conditions.push(`${localTime()}::time <= ${add(timeTo)}::time`);

  const where = `WHERE ${conditions.join(' AND ')}`;
  const filterParams = [...params];
  const offset = (page - 1) * PAGE_SIZE;
  const [{ rows }, { rows: [count] }] = await Promise.all([
    query(`${TRIP_SELECT} ${where} ORDER BY t.depart_at ASC LIMIT ${add(PAGE_SIZE)} OFFSET ${add(offset)}`, params),
    query(`SELECT COUNT(*)::int AS total FROM trips t ${where}`, filterParams),
  ]);
  return {
    items: rows.map((row) => serializeTrip(row, { viewer })),
    page,
    pageSize: PAGE_SIZE,
    total: count.total,
  };
}

export async function listMyTrips(viewer) {
  const { rows } = await query(`${TRIP_SELECT} WHERE t.driver_id = $1 ORDER BY t.depart_at DESC`, [viewer.id]);
  return rows.map((row) => serializeTrip(row, { viewer }));
}

export async function getTrip(tripId, viewer) {
  const { rows: [row] } = await query(`${TRIP_SELECT} WHERE t.id = $1`, [tripId]);
  if (!row) throw notFound('Trajet introuvable.');

  const { rows: [booking] } = await query(
    `SELECT status FROM bookings WHERE trip_id = $1 AND passenger_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [tripId, viewer.id],
  );
  return serializeTrip(row, { viewer, viewerBookingStatus: booking?.status });
}

/**
 * Annulation d'un trajet par son conducteur (US-06) : le trajet passe à Annulé et chaque réservation
 * active passe à Annulée, avec historique, audit et notification au passager. Tout ou rien (transaction).
 */
export async function cancelTrip(viewer, tripId) {
  await withTransaction(async (client) => {
    const { rows: [trip] } = await client.query(
      'SELECT id, driver_id, status, depart_at FROM trips WHERE id = $1 FOR UPDATE',
      [tripId],
    );
    if (!trip || trip.driver_id !== viewer.id) throw notFound('Trajet introuvable.');

    const refusal = checkCanCancelTrip({ trip });
    if (refusal) throw conflict(refusal);

    const late = isLateCancellation(trip.depart_at);
    const { rows: bookings } = await client.query(
      `SELECT id, passenger_id, status FROM bookings
       WHERE trip_id = $1 AND status = ANY($2::text[]) FOR UPDATE`,
      [tripId, ACTIVE_STATUSES],
    );

    for (const b of bookings) {
      await client.query(
        `UPDATE bookings SET status = 'CANCELLED', late_cancellation = (late_cancellation OR $2), updated_at = now()
         WHERE id = $1`,
        [b.id, late],
      );
      await client.query(
        `INSERT INTO booking_history (booking_id, from_status, to_status, actor_id) VALUES ($1, $2, 'CANCELLED', $3)`,
        [b.id, b.status, viewer.id],
      );
      await audit(client, {
        actorId: viewer.id,
        action: 'BOOKING_CANCELLED',
        entity: 'booking',
        entityId: b.id,
        details: { tripId, from: b.status, to: 'CANCELLED', reason: 'TRIP_CANCELLED' },
      });
      await notify(client, b.passenger_id, 'TRIP_CANCELLED', { bookingId: b.id, tripId });
    }

    await client.query(`UPDATE trips SET status = 'CANCELLED', updated_at = now() WHERE id = $1`, [tripId]);
    await audit(client, {
      actorId: viewer.id,
      action: 'TRIP_CANCELLED',
      entity: 'trip',
      entityId: tripId,
      details: { bookingsCancelled: bookings.length, late },
    });
  });
  return getTrip(tripId, viewer);
}
