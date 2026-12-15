// Tableau de bord et export administrateur (F-09, US-07, US-15).
// Tous les chiffres sont calculés en SQL sur les données réelles, pour une période de dates
// (heure locale du collège) appliquée à la date de départ des trajets.

import { config } from '../config.js';
import { query } from '../db/pool.js';
import { computeIndicators } from '../domain/indicators.js';
import { toCsv } from '../domain/csv.js';

export const ADMIN_PAGE_SIZE = 20;
const CSV_MAX_ROWS = 5000;
const BOOKED = `('ACCEPTED', 'CONFIRMED', 'COMPLETED')`;

const TRIP_STATUS_FR = { PUBLISHED: 'Publié', FULL: 'Complet', CANCELLED: 'Annulé', COMPLETED: 'Terminé' };

const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: config.appTimezone }).format(new Date());

function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Période par défaut : 30 jours avant et 30 jours après aujourd'hui. */
export function resolvePeriod({ from, to }) {
  const today = localToday();
  return { from: from ?? shiftDate(today, -30), to: to ?? shiftDate(today, 30) };
}

// $1 = début, $2 = fin, $3 = fuseau horaire
const PERIOD_TRIPS = `SELECT * FROM trips WHERE (depart_at AT TIME ZONE $3)::date BETWEEN $1::date AND $2::date`;

export async function getDashboard(filters) {
  const period = resolvePeriod(filters);
  const params = [period.from, period.to, config.appTimezone];

  const [{ rows: [c] }, { rows: daily }, { rows: routes }] = await Promise.all([
    query(
      `WITH t AS (${PERIOD_TRIPS}),
            b AS (SELECT b.*, t.distance_km, t.status AS trip_status FROM bookings b JOIN t ON t.id = b.trip_id)
       SELECT (SELECT COUNT(*) FROM t)::int AS trips_total,
              (SELECT COUNT(*) FROM t WHERE status = 'CANCELLED')::int AS trips_cancelled,
              (SELECT COALESCE(SUM(seats_offered), 0) FROM t WHERE status <> 'CANCELLED')::int AS seats_offered,
              (SELECT COUNT(*) FROM b WHERE trip_status <> 'CANCELLED' AND status IN ${BOOKED})::int AS seats_booked,
              (SELECT COUNT(*) FROM b)::int AS bookings_total,
              (SELECT COUNT(*) FROM b WHERE status = 'CANCELLED')::int AS bookings_cancelled,
              (SELECT COUNT(*) FROM b WHERE late_cancellation)::int AS late_cancellations,
              (SELECT COALESCE(SUM(distance_km), 0) FROM b WHERE status = 'COMPLETED')::float8 AS shared_km`,
      params,
    ),
    query(
      `WITH t AS (${PERIOD_TRIPS}),
            bk AS (SELECT trip_id, COUNT(*)::int AS n FROM bookings WHERE status IN ${BOOKED} GROUP BY trip_id)
       SELECT to_char((t.depart_at AT TIME ZONE $3)::date, 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS trips,
              COALESCE(SUM(t.seats_offered), 0)::int AS seats_offered,
              COALESCE(SUM(bk.n), 0)::int AS seats_booked
       FROM t LEFT JOIN bk ON bk.trip_id = t.id
       WHERE t.status <> 'CANCELLED'
       GROUP BY 1 ORDER BY 1`,
      params,
    ),
    query(
      `WITH t AS (${PERIOD_TRIPS}),
            bk AS (SELECT trip_id, COUNT(*)::int AS n FROM bookings WHERE status IN ${BOOKED} GROUP BY trip_id)
       SELECT oz.name AS origin, dz.name AS destination,
              COUNT(*)::int AS trips, COALESCE(SUM(bk.n), 0)::int AS seats_booked
       FROM t
       JOIN zones oz ON oz.id = t.origin_zone_id
       JOIN zones dz ON dz.id = t.dest_zone_id
       LEFT JOIN bk ON bk.trip_id = t.id
       WHERE t.status <> 'CANCELLED'
       GROUP BY oz.name, dz.name
       ORDER BY trips DESC, seats_booked DESC, origin
       LIMIT 5`,
      params,
    ),
  ]);

  const indicators = computeIndicators(
    {
      tripsTotal: c.trips_total,
      tripsCancelled: c.trips_cancelled,
      seatsOffered: c.seats_offered,
      seatsBooked: c.seats_booked,
      bookingsTotal: c.bookings_total,
      bookingsCancelled: c.bookings_cancelled,
      lateCancellations: c.late_cancellations,
      sharedKm: c.shared_km,
    },
    config.co2KgPerPassengerKm,
  );

  return {
    period,
    indicators,
    daily: daily.map((d) => ({ day: d.day, trips: d.trips, seatsOffered: d.seats_offered, seatsBooked: d.seats_booked })),
    topRoutes: routes.map((r) => ({ origin: r.origin, destination: r.destination, trips: r.trips, seatsBooked: r.seats_booked })),
  };
}

async function findTrips({ from, to, status, limit, offset }) {
  const params = [from, to, config.appTimezone];
  let where = `(t.depart_at AT TIME ZONE $3)::date BETWEEN $1::date AND $2::date`;
  if (status) {
    params.push(status);
    where += ` AND t.status = $${params.length}`;
  }
  const filterParams = [...params];
  params.push(limit, offset);

  const [{ rows }, { rows: [count] }] = await Promise.all([
    query(
      `SELECT t.id, t.depart_at, t.status, t.seats_offered, t.seats_available, t.distance_km, t.contribution,
              oz.name AS origin, dz.name AS destination, u.first_name, u.last_name,
              (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.id AND b.status IN ${BOOKED})::int AS seats_booked,
              (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.id AND b.status = 'CANCELLED')::int AS bookings_cancelled
       FROM trips t
       JOIN zones oz ON oz.id = t.origin_zone_id
       JOIN zones dz ON dz.id = t.dest_zone_id
       JOIN users u ON u.id = t.driver_id
       WHERE ${where}
       ORDER BY t.depart_at DESC, t.id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    ),
    query(`SELECT COUNT(*)::int AS total FROM trips t WHERE ${where}`, filterParams),
  ]);

  return {
    total: count.total,
    items: rows.map((r) => ({
      id: r.id,
      departAt: r.depart_at,
      status: r.status,
      origin: r.origin,
      destination: r.destination,
      driver: `${r.first_name} ${r.last_name}`,
      seatsOffered: r.seats_offered,
      seatsBooked: r.seats_booked,
      bookingsCancelled: r.bookings_cancelled,
      distanceKm: r.distance_km,
      contribution: r.contribution,
    })),
  };
}

/** Liste filtrée et paginée (US-15). */
export async function listTrips(filters) {
  const period = resolvePeriod(filters);
  const { items, total } = await findTrips({
    ...period,
    status: filters.status,
    limit: ADMIN_PAGE_SIZE,
    offset: (filters.page - 1) * ADMIN_PAGE_SIZE,
  });
  return { period, status: filters.status ?? null, items, page: filters.page, pageSize: ADMIN_PAGE_SIZE, total };
}

const localDateTime = (iso) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: config.appTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso)); // « 2026-12-11 07:30 »

/** Export CSV de la même liste filtrée, sans pagination (US-15). */
export async function exportTripsCsv(filters) {
  const period = resolvePeriod(filters);
  const { items } = await findTrips({ ...period, status: filters.status, limit: CSV_MAX_ROWS, offset: 0 });
  const body = toCsv(
    [
      { header: 'Identifiant', value: (t) => t.id },
      { header: 'Départ (heure locale)', value: (t) => localDateTime(t.departAt) },
      { header: 'Origine', value: (t) => t.origin },
      { header: 'Destination', value: (t) => t.destination },
      { header: 'Conducteur', value: (t) => t.driver },
      { header: 'Statut', value: (t) => TRIP_STATUS_FR[t.status] ?? t.status },
      { header: 'Places offertes', value: (t) => t.seatsOffered },
      { header: 'Places réservées', value: (t) => t.seatsBooked },
      { header: 'Réservations annulées', value: (t) => t.bookingsCancelled },
      { header: 'Distance (km)', value: (t) => t.distanceKm },
      { header: 'Contribution suggérée ($)', value: (t) => t.contribution },
    ],
    items,
  );
  const suffix = filters.status ? `_${filters.status.toLowerCase()}` : '';
  return { filename: `trajets_${period.from}_${period.to}${suffix}.csv`, body };
}
