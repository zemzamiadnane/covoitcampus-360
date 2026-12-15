// Tests d'intégration du sprint 5 : évaluations (US-09), signalements et modération (US-10), trajets récurrents (US-08).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { pool } from '../../src/db/pool.js';
import { addDays, listRecurringDates } from '../../src/domain/recurrence.js';
import { closeDatabase, resetDatabase } from './helpers.js';

const TZ = 'America/Toronto';
let app;
const tokens = {};
const ids = {};
const zones = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

async function login(who, email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  tokens[who] = res.body.token;
  ids[who] = res.body.user.id;
}

before(async () => {
  await resetDatabase();
  app = createApp();
  await login('marc', 'marc.conducteur@covoit.test');
  await login('nadia', 'nadia.conductrice@covoit.test');
  await login('sarah', 'sarah.passagere@covoit.test');
  await login('karim', 'karim.passager@covoit.test');
  await login('julie', 'julie.admin@covoit.test');
  for (const z of (await request(app).get('/api/zones')).body) zones[z.name] = z.id;
});
after(closeDatabase);

/** Trajet passé de Nadia : Sarah effectuée, Karim seulement confirmé. */
async function pastTripWithBookings() {
  const { rows: [vehicle] } = await pool.query('SELECT id FROM vehicles WHERE owner_id = $1', [ids.nadia]);
  const { rows: [trip] } = await pool.query(
    `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                        seats_offered, seats_available, distance_km, status)
     VALUES ($1, $2, $3, $4, 'Test', now() - interval '1 day', 4, 2, 9, 'COMPLETED') RETURNING id`,
    [ids.nadia, vehicle.id, zones['Secteur Ouest'], zones.Campus],
  );
  const insert = async (passengerId, status) =>
    (await pool.query('INSERT INTO bookings (trip_id, passenger_id, status) VALUES ($1, $2, $3) RETURNING id', [trip.id, passengerId, status]))
      .rows[0].id;
  return { tripId: trip.id, sarahBooking: await insert(ids.sarah, 'COMPLETED'), karimBooking: await insert(ids.karim, 'CONFIRMED') };
}

describe('Évaluations (US-09)', () => {
  let data;
  before(async () => {
    data = await pastTripWithBookings();
  });

  test("on ne peut pas évaluer avant que le trajet soit effectué (409)", async () => {
    const res = await request(app).post(`/api/bookings/${data.karimBooking}/rating`).set(auth('karim')).send({ score: 5 });
    assert.equal(res.status, 409);
  });

  test('le passager évalue le conducteur ; la réservation indique sa note', async () => {
    const res = await request(app)
      .post(`/api/bookings/${data.sarahBooking}/rating`)
      .set(auth('sarah'))
      .send({ score: 4, comment: 'Ponctuelle et prudente.' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.myRating, 4);
  });

  test('une deuxième évaluation de la même personne pour le même trajet est refusée (409)', async () => {
    const res = await request(app).post(`/api/bookings/${data.sarahBooking}/rating`).set(auth('sarah')).send({ score: 1 });
    assert.equal(res.status, 409);
  });

  test("le conducteur évalue le passager ; la note est visible dans ses demandes reçues", async () => {
    const res = await request(app).post(`/api/bookings/${data.sarahBooking}/rating`).set(auth('nadia')).send({ score: 5 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const list = await request(app).get(`/api/trips/${data.tripId}/bookings`).set(auth('nadia'));
    const sarah = list.body.find((b) => b.id === data.sarahBooking);
    assert.equal(sarah.myRating, 5);
    assert.ok(sarah.passenger.rating.count >= 1);
  });

  test('une personne étrangère à la réservation ne peut pas évaluer (404), une note hors de 1 à 5 est refusée (400)', async () => {
    assert.equal((await request(app).post(`/api/bookings/${data.sarahBooking}/rating`).set(auth('julie')).send({ score: 5 })).status, 404);
    assert.equal((await request(app).post(`/api/bookings/${data.sarahBooking}/rating`).set(auth('sarah')).send({ score: 6 })).status, 400);
  });

  test('la note moyenne du conducteur apparaît sur ses trajets et dans son résumé', async () => {
    const summary = (await request(app).get(`/api/users/${ids.nadia}/ratings`).set(auth('sarah'))).body;
    const { rows: [db] } = await pool.query(
      'SELECT ROUND(AVG(score)::numeric, 1)::float8 AS avg, COUNT(*)::int AS n FROM ratings WHERE target_id = $1',
      [ids.nadia],
    );
    assert.equal(summary.average, db.avg);
    assert.equal(summary.count, db.n);
    assert.ok(summary.comments.some((c) => c.comment === 'Ponctuelle et prudente.'));

    const search = await request(app).get('/api/trips').set(auth('sarah'));
    const nadiaTrip = search.body.items.find((t) => t.driver.id === ids.nadia);
    assert.deepEqual(nadiaTrip.driver.rating, { average: db.avg, count: db.n });
  });
});

describe('Signalements et modération (US-10)', () => {
  let data;
  let reportOnKarim;
  let reportOnNadia;

  before(async () => {
    data = await pastTripWithBookings();
  });

  test('la conductrice signale un passager ; un deuxième signalement ouvert est refusé (409)', async () => {
    const res = await request(app)
      .post(`/api/bookings/${data.karimBooking}/report`)
      .set(auth('nadia'))
      .send({ reason: 'Comportement irrespectueux pendant le trajet.' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.status, 'OPEN');
    reportOnKarim = res.body.id;
    const again = await request(app)
      .post(`/api/bookings/${data.karimBooking}/report`)
      .set(auth('nadia'))
      .send({ reason: 'Comportement irrespectueux, encore.' });
    assert.equal(again.status, 409);
  });

  test('un motif trop court est refusé (400), un tiers ne peut pas signaler (404)', async () => {
    assert.equal((await request(app).post(`/api/bookings/${data.sarahBooking}/report`).set(auth('sarah')).send({ reason: 'nul' })).status, 400);
    assert.equal(
      (await request(app).post(`/api/bookings/${data.sarahBooking}/report`).set(auth('marc')).send({ reason: 'Je ne suis pas concerné.' })).status,
      404,
    );
  });

  test('le passager peut aussi signaler la conductrice', async () => {
    const res = await request(app)
      .post(`/api/bookings/${data.sarahBooking}/report`)
      .set(auth('sarah'))
      .send({ reason: 'Conduite trop rapide sur l\'autoroute.' });
    assert.equal(res.status, 201);
    reportOnNadia = res.body.id;
  });

  test("seule l'administratrice voit les signalements, ouverts d'abord (403 pour les autres)", async () => {
    assert.equal((await request(app).get('/api/admin/reports').set(auth('sarah'))).status, 403);
    const res = await request(app).get('/api/admin/reports?status=OPEN').set(auth('julie'));
    assert.equal(res.status, 200);
    const ids2 = res.body.map((r) => r.id);
    assert.ok(ids2.includes(reportOnKarim) && ids2.includes(reportOnNadia));
    assert.ok(res.body.every((r) => r.status === 'OPEN'));
  });

  test('classer un signalement ne suspend personne ; le signaleur est notifié', async () => {
    const res = await request(app).patch(`/api/admin/reports/${reportOnNadia}/dismiss`).set(auth('julie'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'DISMISSED');
    assert.equal(res.body.target.suspended, false);
    const notes = (await request(app).get('/api/me/notifications').set(auth('sarah'))).body;
    assert.ok(notes.some((n) => n.type === 'REPORT_HANDLED' && n.payload.reportId === reportOnNadia));
  });

  test("suspendre bloque immédiatement le compte visé, même avec un jeton encore valide", async () => {
    const res = await request(app).patch(`/api/admin/reports/${reportOnKarim}/suspend`).set(auth('julie'));
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'RESOLVED');
    assert.equal(res.body.target.suspended, true);
    assert.equal((await request(app).get('/api/me').set(auth('karim'))).status, 403);
  });

  test('un signalement déjà traité ne peut pas l\'être de nouveau (409)', async () => {
    assert.equal((await request(app).patch(`/api/admin/reports/${reportOnKarim}/dismiss`).set(auth('julie'))).status, 409);
  });

  test("l'administratrice réactive le compte : l'accès revient", async () => {
    const res = await request(app).patch(`/api/admin/users/${ids.karim}/reactivate`).set(auth('julie'));
    assert.equal(res.status, 200);
    assert.equal((await request(app).get('/api/me').set(auth('karim'))).status, 200);
    assert.equal((await request(app).patch(`/api/admin/users/${ids.karim}/reactivate`).set(auth('julie'))).status, 404);
  });

  test("les trajets d'un conducteur suspendu disparaissent de la recherche", async () => {
    const listBefore = (await request(app).get('/api/trips').set(auth('sarah'))).body.items;
    assert.ok(listBefore.some((t) => t.driver.id === ids.marc));
    await pool.query('UPDATE users SET is_suspended = TRUE WHERE id = $1', [ids.marc]);
    const during = (await request(app).get('/api/trips').set(auth('sarah'))).body.items;
    await pool.query('UPDATE users SET is_suspended = FALSE WHERE id = $1', [ids.marc]);
    assert.ok(!during.some((t) => t.driver.id === ids.marc));
  });

  test("l'audit trace la suspension et la réactivation", async () => {
    const auditLog = (await request(app).get('/api/admin/audit').set(auth('julie'))).body.items.map((e) => e.action);
    for (const action of ['REPORT_CREATED', 'REPORT_DISMISSED', 'USER_SUSPENDED', 'REPORT_RESOLVED', 'USER_REACTIVATED']) {
      assert.ok(auditLog.includes(action), action);
    }
  });
});

describe('Trajets récurrents (US-08)', () => {
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const body = (overrides = {}) => ({
    originZoneId: zones['Secteur Sud'],
    destZoneId: zones.Campus,
    seatsOffered: 2,
    contribution: 3,
    meetingPoint: 'Arrêt fictif no 4',
    daysOfWeek: [1, 3, 5],
    departTime: '23:50',
    untilDate: addDays(today(), 20),
    ...overrides,
  });

  test('crée un trajet par jour choisi, à la même heure locale, jusqu\'à la date de fin', async () => {
    const input = body();
    const res = await request(app).post('/api/trips/recurring').set(auth('marc')).send(input);
    assert.equal(res.status, 201, JSON.stringify(res.body));

    const expectedDates = listRecurringDates({ fromDate: today(), untilDate: input.untilDate, daysOfWeek: input.daysOfWeek });
    // Aujourd'hui peut être sauté si 23 h 50 est à moins de 30 minutes.
    assert.ok(res.body.count === expectedDates.length || res.body.count === expectedDates.length - 1, `${res.body.count}`);

    const { rows } = await pool.query(
      `SELECT EXTRACT(ISODOW FROM depart_at AT TIME ZONE $2)::int AS dow,
              to_char(depart_at AT TIME ZONE $2, 'HH24:MI') AS hhmm,
              to_char(depart_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day,
              seats_available, status
       FROM trips WHERE schedule_id = $1 ORDER BY depart_at`,
      [res.body.scheduleId, TZ],
    );
    assert.equal(rows.length, res.body.count);
    for (const r of rows) {
      assert.ok([1, 3, 5].includes(r.dow), `jour ${r.dow}`);
      assert.equal(r.hhmm, '23:50');
      assert.equal(r.seats_available, 2);
      assert.equal(r.status, 'PUBLISHED');
      assert.ok(r.day <= input.untilDate);
    }
  });

  test('chaque trajet créé est un trajet normal : il peut être réservé', async () => {
    const { rows: [trip] } = await pool.query(
      `SELECT id FROM trips WHERE schedule_id IS NOT NULL AND driver_id = $1 ORDER BY depart_at DESC LIMIT 1`,
      [ids.marc],
    );
    assert.equal((await request(app).post(`/api/trips/${trip.id}/bookings`).set(auth('sarah'))).status, 201);
  });

  test('récurrence invalide : aucun jour, plus de 60 jours, plus de places que le véhicule (400)', async () => {
    const noDay = await request(app).post('/api/trips/recurring').set(auth('marc')).send(body({ daysOfWeek: [] }));
    assert.equal(noDay.status, 400);
    const tooLong = await request(app).post('/api/trips/recurring').set(auth('marc')).send(body({ untilDate: addDays(today(), 70) }));
    assert.equal(tooLong.status, 400);
    assert.ok(tooLong.body.error.details.some((d) => d.field === 'untilDate'));
    const tooManySeats = await request(app).post('/api/trips/recurring').set(auth('marc')).send(body({ seatsOffered: 5 }));
    assert.equal(tooManySeats.status, 400);
    assert.ok(tooManySeats.body.error.details.some((d) => d.field === 'seatsOffered'));
  });

  test('réservé aux conducteurs (403)', async () => {
    assert.equal((await request(app).post('/api/trips/recurring').set(auth('sarah')).send(body())).status, 403);
  });
});
