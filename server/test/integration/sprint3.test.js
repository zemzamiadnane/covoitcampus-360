// Tests d'intégration du sprint 3 : annulation de trajet, tableau de bord, liste et export CSV, tâches planifiées.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { pool } from '../../src/db/pool.js';
import { runScheduledJobs } from '../../src/services/schedulerService.js';
import { closeDatabase, resetDatabase } from './helpers.js';

let app;
const tokens = {};
const zones = {};
const ids = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}

before(async () => {
  await resetDatabase();
  app = createApp();
  tokens.marc = await login('marc.conducteur@covoit.test');
  tokens.nadia = await login('nadia.conductrice@covoit.test');
  tokens.sarah = await login('sarah.passagere@covoit.test');
  tokens.karim = await login('karim.passager@covoit.test');
  tokens.julie = await login('julie.admin@covoit.test');
  for (const z of (await request(app).get('/api/zones')).body) zones[z.name] = z.id;
  const { rows } = await pool.query(`SELECT id, email FROM users`);
  for (const r of rows) ids[r.email.split('.')[0]] = r.id; // marc, nadia, sarah, karim, julie
});
after(closeDatabase);

describe('Annulation d\'un trajet par le conducteur (US-06)', () => {
  let trip;
  let sarahBooking;
  let karimBooking;

  before(async () => {
    const res = await request(app).post('/api/trips').set(auth('marc')).send({
      originZoneId: zones['Village du Lac'],
      destZoneId: zones.Campus,
      departAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
      seatsOffered: 3,
      meetingPoint: 'Point fictif',
    });
    assert.equal(res.status, 201);
    trip = res.body;
    sarahBooking = (await request(app).post(`/api/trips/${trip.id}/bookings`).set(auth('sarah'))).body;
    karimBooking = (await request(app).post(`/api/trips/${trip.id}/bookings`).set(auth('karim'))).body;
    assert.equal((await request(app).patch(`/api/bookings/${sarahBooking.id}/accept`).set(auth('marc'))).status, 200);
  });

  test('un passager ne peut pas annuler le trajet (403), un autre conducteur non plus (404)', async () => {
    assert.equal((await request(app).patch(`/api/trips/${trip.id}/cancel`).set(auth('sarah'))).status, 403);
    assert.equal((await request(app).patch(`/api/trips/${trip.id}/cancel`).set(auth('nadia'))).status, 404);
  });

  test('le conducteur annule : trajet Annulé, toutes les réservations actives Annulées', async () => {
    const res = await request(app).patch(`/api/trips/${trip.id}/cancel`).set(auth('marc'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'CANCELLED');

    const s = (await request(app).get(`/api/bookings/${sarahBooking.id}`).set(auth('sarah'))).body;
    const k = (await request(app).get(`/api/bookings/${karimBooking.id}`).set(auth('karim'))).body;
    assert.equal(s.status, 'CANCELLED');
    assert.equal(k.status, 'CANCELLED');
    assert.deepEqual(s.history.map((h) => h.to), ['REQUESTED', 'ACCEPTED', 'CANCELLED']);
    assert.equal(s.trip.meetingPoint, undefined, 'les coordonnées ne sont plus visibles');
  });

  test('chaque passager est notifié et l\'annulation est auditée', async () => {
    for (const who of ['sarah', 'karim']) {
      const notes = (await request(app).get('/api/me/notifications').set(auth(who))).body;
      assert.ok(notes.some((n) => n.type === 'TRIP_CANCELLED' && n.payload.tripId === trip.id), who);
    }
    const auditLog = (await request(app).get('/api/admin/audit').set(auth('julie'))).body;
    assert.ok(auditLog.items.some((e) => e.action === 'TRIP_CANCELLED' && e.entityId === trip.id));
  });

  test('un trajet annulé ne peut pas être annulé de nouveau ni recevoir de demande (409)', async () => {
    assert.equal((await request(app).patch(`/api/trips/${trip.id}/cancel`).set(auth('marc'))).status, 409);
    assert.equal((await request(app).post(`/api/trips/${trip.id}/bookings`).set(auth('julie'))).status, 409);
  });
});

describe('Tableau de bord (US-07) sur un jeu de données connu', () => {
  // 10 trajets de 4 places le 1er mars 2027 (40 places offertes), 10 km chacun.
  // 30 réservations comptées : 21 effectuées (trajets 0 à 6) et 9 confirmées (trajets 7 à 9).
  // 3 réservations annulées (dont 1 tardive) → 33 réservations au total.
  // Attendu : remplissage 30 ÷ 40 = 75 %, annulation 3 ÷ 33 = 9,09 %, 210 km partagés, 210 × 0,192 = 40,32 kg de CO2.
  before(async () => {
    const { rows: [vehicle] } = await pool.query('SELECT id FROM vehicles WHERE owner_id = $1', [ids.marc]);
    const { rows: users } = await pool.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       SELECT 'kpi' || g || '@covoit.test', 'x', 'Kpi', 'Num' || g FROM generate_series(1, 33) g RETURNING id`,
    );
    const { rows: trips } = await pool.query(
      `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                          seats_offered, seats_available, distance_km)
       SELECT $1, $2, $3, $4, 'KPI', ('2027-03-01 08:00'::timestamp + make_interval(hours => g)) AT TIME ZONE 'America/Toronto', 4, 1, 10
       FROM generate_series(0, 9) g RETURNING id`,
      [ids.marc, vehicle.id, zones['Parc industriel'], zones['Quartier des Pins']],
    );
    trips.sort((a, b) => a.id - b.id);
    for (let i = 0; i < 10; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        await pool.query('INSERT INTO bookings (trip_id, passenger_id, status) VALUES ($1, $2, $3)', [
          trips.at(i).id,
          users.at(3 * i + j).id,
          i < 7 ? 'COMPLETED' : 'CONFIRMED',
        ]);
      }
    }
    for (let k = 0; k < 3; k += 1) {
      await pool.query(
        `INSERT INTO bookings (trip_id, passenger_id, status, late_cancellation) VALUES ($1, $2, 'CANCELLED', $3)`,
        [trips.at(k).id, users.at(30 + k).id, k === 0],
      );
    }
  });

  test('les 5 indicateurs correspondent aux calculs faits à la main', async () => {
    const res = await request(app).get('/api/admin/dashboard?from=2027-03-01&to=2027-03-01').set(auth('julie'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const k = res.body.indicators;
    assert.equal(k.tripsPublished, 10);
    assert.equal(k.seatsOffered, 40);
    assert.equal(k.seatsBooked, 30);
    assert.equal(k.fillRate, 0.75);
    assert.equal(k.bookingsTotal, 33);
    assert.equal(k.bookingsCancelled, 3);
    assert.equal(k.lateCancellations, 1);
    assert.equal(k.cancellationRate, 0.0909);
    assert.equal(k.sharedKm, 210);
    assert.equal(k.co2SavedKg, 40.32);
  });

  test('la série quotidienne et les trajets fréquents sont calculés sur la même période', async () => {
    const res = await request(app).get('/api/admin/dashboard?from=2027-03-01&to=2027-03-01').set(auth('julie'));
    assert.deepEqual(res.body.daily, [{ day: '2027-03-01', trips: 10, seatsOffered: 40, seatsBooked: 30 }]);
    assert.deepEqual(res.body.topRoutes, [{ origin: 'Parc industriel', destination: 'Quartier des Pins', trips: 10, seatsBooked: 30 }]);
  });

  test('sans filtre, la période par défaut couvre les données de démonstration', async () => {
    const res = await request(app).get('/api/admin/dashboard').set(auth('julie'));
    assert.equal(res.status, 200);
    assert.ok(res.body.indicators.sharedKm > 0, 'les trajets passés du seed alimentent les km partagés');
    assert.match(res.body.period.from, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('réservé aux administrateurs (403) et période invalide refusée (400)', async () => {
    assert.equal((await request(app).get('/api/admin/dashboard').set(auth('marc'))).status, 403);
    assert.equal((await request(app).get('/api/admin/dashboard?from=2027-03-02&to=2027-03-01').set(auth('julie'))).status, 400);
    assert.equal((await request(app).get('/api/admin/dashboard?from=hier').set(auth('julie'))).status, 400);
  });
});

describe('Liste filtrée et export CSV (US-15)', () => {
  test('la liste suit la période et le statut', async () => {
    const all = await request(app).get('/api/admin/trips?from=2027-03-01&to=2027-03-01').set(auth('julie'));
    assert.equal(all.status, 200);
    assert.equal(all.body.total, 10);
    assert.equal(all.body.items[0].seatsBooked, 3);

    const published = await request(app).get('/api/admin/trips?from=2027-03-01&to=2027-03-01&status=PUBLISHED').set(auth('julie'));
    assert.equal(published.body.total, 10);
    const completed = await request(app).get('/api/admin/trips?from=2027-03-01&to=2027-03-01&status=COMPLETED').set(auth('julie'));
    assert.equal(completed.body.total, 0);
  });

  test('le CSV contient un en-tête et une ligne par trajet, au format Excel français', async () => {
    const res = await request(app).get('/api/admin/trips.csv?from=2027-03-01&to=2027-03-01').set(auth('julie'));
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/csv/);
    assert.match(res.headers['content-disposition'], /trajets_2027-03-01_2027-03-01\.csv/);
    const lines = res.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    assert.equal(lines.length, 11);
    assert.match(lines[0], /^Identifiant;Départ \(heure locale\);Origine;Destination/);
    assert.match(lines[1], /;Parc industriel;Quartier des Pins;Marc Gagnon;Publié;4;3;/);
  });

  test("l'export est réservé aux administrateurs (403)", async () => {
    assert.equal((await request(app).get('/api/admin/trips.csv').set(auth('sarah'))).status, 403);
  });
});

describe('Tâches planifiées', () => {
  let pastTripId;
  let confirmedId;
  let acceptedId;
  let soonBookingId;

  before(async () => {
    const { rows: [vehicle] } = await pool.query('SELECT id FROM vehicles WHERE owner_id = $1', [ids.nadia]);
    const insertTrip = async (offsetSql) =>
      (
        await pool.query(
          `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                              seats_offered, seats_available, distance_km)
           VALUES ($1, $2, $3, $4, 'Test', now() + ${offsetSql}, 4, 2, 12) RETURNING id`,
          [ids.nadia, vehicle.id, zones['Secteur Est'], zones.Campus],
        )
      ).rows[0].id;
    const insertBooking = async (tripId, passengerId, status) =>
      (await pool.query('INSERT INTO bookings (trip_id, passenger_id, status) VALUES ($1, $2, $3) RETURNING id', [tripId, passengerId, status]))
        .rows[0].id;

    pastTripId = await insertTrip(`interval '-3 hours'`);
    confirmedId = await insertBooking(pastTripId, ids.sarah, 'CONFIRMED');
    acceptedId = await insertBooking(pastTripId, ids.karim, 'ACCEPTED');
    const soonTripId = await insertTrip(`interval '30 minutes'`);
    soonBookingId = await insertBooking(soonTripId, ids.sarah, 'CONFIRMED');
  });

  test('un trajet parti depuis plus de 2 h est terminé ; seules les réservations confirmées deviennent effectuées', async () => {
    const result = await runScheduledJobs();
    assert.ok(result.completedTrips >= 1);
    const { rows: [trip] } = await pool.query('SELECT status FROM trips WHERE id = $1', [pastTripId]);
    assert.equal(trip.status, 'COMPLETED');
    const { rows } = await pool.query('SELECT id, status FROM bookings WHERE id = ANY($1::int[]) ORDER BY id', [[confirmedId, acceptedId]]);
    assert.deepEqual(rows.map((r) => r.status), ['COMPLETED', 'ACCEPTED']);
    const { rows: history } = await pool.query('SELECT to_status, actor_id FROM booking_history WHERE booking_id = $1', [confirmedId]);
    assert.deepEqual(history.map((h) => ({ ...h })), [{ to_status: 'COMPLETED', actor_id: null }]);
  });

  test('un rappel est envoyé 1 h avant le départ, une seule fois', async () => {
    const countReminders = async () =>
      (
        await pool.query(
          `SELECT COUNT(*)::int AS n FROM notifications WHERE type = 'DEPARTURE_REMINDER' AND (payload->>'bookingId')::int = $1`,
          [soonBookingId],
        )
      ).rows[0].n;
    assert.equal(await countReminders(), 1, 'envoyé par l\'exécution précédente');
    const again = await runScheduledJobs();
    assert.equal(again.completedTrips, 0);
    assert.equal(await countReminders(), 1, 'pas de doublon');
  });
});
