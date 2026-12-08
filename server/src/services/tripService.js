import { query, withTransaction } from '../db/pool.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { estimatedRoadKm } from '../domain/distance.js';
import { checkTripRules } from '../domain/tripRules.js';
import { serializeTrip } from '../domain/privacy.js';
import { audit } from './auditService.js';

export const PAGE_SIZE = 10;

const TRIP_SELECT = `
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

/** Trajets à venir, publiés et avec des places libres (la recherche filtrée arrive au sprint 2). */
export async function listUpcomingTrips(viewer, { page }) {
  const where = `WHERE t.status = 'PUBLISHED' AND t.depart_at > now() AND t.seats_available > 0`;
  const offset = (page - 1) * PAGE_SIZE;
  const [{ rows }, { rows: [count] }] = await Promise.all([
    query(`${TRIP_SELECT} ${where} ORDER BY t.depart_at ASC LIMIT $1 OFFSET $2`, [PAGE_SIZE, offset]),
    query(`SELECT COUNT(*)::int AS total FROM trips t ${where}`),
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
