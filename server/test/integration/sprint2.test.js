// Tests d'intégration du sprint 2 : recherche, réservations, transitions, confidentialité, concurrence.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { pool } from '../../src/db/pool.js';
import { closeDatabase, resetDatabase } from './helpers.js';

const TZ = 'America/Toronto';
let app;
const tokens = {};
const zones = {};

const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}

/** Départ dans `hours` heures, arrondi à la minute. */
function departIn(hours) {
  const d = new Date(Date.now() + hours * 3_600_000);
  d.setSeconds(0, 0);
  return d;
}

const localDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // AAAA-MM-JJ
const localTime = (d) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

async function publish({ seats = 2, hours = 30, from = 'Village du Lac', to = 'Campus', who = 'marc' } = {}) {
  const departAt = departIn(hours);
  const res = await request(app)
    .post('/api/trips')
    .set(auth(who))
    .send({
      originZoneId: zones[from],
      destZoneId: zones[to],
      departAt: departAt.toISOString(),
      seatsOffered: seats,
      meetingPoint: 'Point fictif de test',
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { trip: res.body, departAt };
}

const act = (who, bookingId, action) => request(app).patch(`/api/bookings/${bookingId}/${action}`).set(auth(who));
const ask = (who, tripId) => request(app).post(`/api/trips/${tripId}/bookings`).set(auth(who));
const tripOf = async (who, tripId) => (await request(app).get(`/api/trips/${tripId}`).set(auth(who))).body;

before(async () => {
  await resetDatabase();
  app = createApp();
  tokens.marc = await login('marc.conducteur@covoit.test');
  tokens.sarah = await login('sarah.passagere@covoit.test');
  tokens.karim = await login('karim.passager@covoit.test');
  tokens.julie = await login('julie.admin@covoit.test');
  const res = await request(app).get('/api/zones');
  for (const z of res.body) zones[z.name] = z.id;
});
after(closeDatabase);

describe('Recherche (US-02)', () => {
  test('filtre par zones, date et plage horaire en heure locale', async () => {
    const { trip, departAt } = await publish({ from: 'Parc industriel', to: 'Gare intermodale' });
    const base = `/api/trips?originZoneId=${zones['Parc industriel']}&destZoneId=${zones['Gare intermodale']}`;

    const byZones = await request(app).get(base).set(auth('sarah'));
    assert.equal(byZones.status, 200);
    assert.deepEqual(byZones.body.items.map((t) => t.id), [trip.id]);

    const hhmm = localTime(departAt);
    const exact = await request(app)
      .get(`${base}&date=${localDate(departAt)}&timeFrom=${hhmm}&timeTo=${hhmm}`)
      .set(auth('sarah'));
    assert.deepEqual(exact.body.items.map((t) => t.id), [trip.id]);

    const otherDay = new Date(departAt.getTime() + 2 * 86_400_000);
    const wrongDate = await request(app).get(`${base}&date=${localDate(otherDay)}`).set(auth('sarah'));
    assert.equal(wrongDate.body.items.length, 0);
  });

  test('les filtres invalides sont refusés (400)', async () => {
    assert.equal((await request(app).get('/api/trips?timeFrom=25:00').set(auth('sarah'))).status, 400);
    assert.equal((await request(app).get('/api/trips?timeFrom=10:00&timeTo=08:00').set(auth('sarah'))).status, 400);
    assert.equal((await request(app).get('/api/trips?date=demain').set(auth('sarah'))).status, 400);
  });

  test('des champs vides sont ignorés', async () => {
    const res = await request(app).get('/api/trips?originZoneId=&destZoneId=&date=&timeFrom=&timeTo=').set(auth('sarah'));
    assert.equal(res.status, 200);
    assert.ok(res.body.items.length > 0);
  });
});

describe('Cycle de vie complet (US-03, US-04, US-05, F-08)', () => {
  let trip;
  let bookingId;

  before(async () => {
    ({ trip } = await publish({ seats: 2 }));
  });

  test('le passager demande une place : statut Demandée, aucune place prise', async () => {
    const res = await ask('sarah', trip.id);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.status, 'REQUESTED');
    assert.equal(res.body.history.length, 1);
    bookingId = res.body.id;
    assert.equal((await tripOf('sarah', trip.id)).seatsAvailable, 2);
  });

  test('une deuxième demande du même passager est refusée (409)', async () => {
    assert.equal((await ask('sarah', trip.id)).status, 409);
  });

  test('le conducteur ne peut pas réserver son propre trajet (409)', async () => {
    assert.equal((await ask('marc', trip.id)).status, 409);
  });

  test('tant que la demande est en attente, aucune coordonnée ne circule', async () => {
    const t = await tripOf('sarah', trip.id);
    assert.equal(t.meetingPoint, undefined);
    assert.equal(t.driver.phone, undefined);

    const list = await request(app).get(`/api/trips/${trip.id}/bookings`).set(auth('marc'));
    assert.equal(list.status, 200);
    assert.equal(list.body[0].passenger.phone, undefined);
    assert.equal(list.body[0].passenger.lastName, 'R.');
  });

  test("un autre utilisateur ne voit pas les demandes d'un trajet qui n'est pas le sien (404)", async () => {
    assert.equal((await request(app).get(`/api/trips/${trip.id}/bookings`).set(auth('karim'))).status, 404);
  });

  test('le passager ne peut pas accepter sa propre demande (409)', async () => {
    assert.equal((await act('sarah', bookingId, 'accept')).status, 409);
  });

  test("un tiers ne peut ni lire ni modifier la réservation (404)", async () => {
    assert.equal((await request(app).get(`/api/bookings/${bookingId}`).set(auth('karim'))).status, 404);
    assert.equal((await act('karim', bookingId, 'cancel')).status, 404);
  });

  test("l'acceptation prend une place et débloque les coordonnées des deux côtés", async () => {
    const res = await act('marc', bookingId, 'accept');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'ACCEPTED');
    assert.equal(res.body.passenger.phone, '555-0103');

    const t = await tripOf('sarah', trip.id);
    assert.equal(t.seatsAvailable, 1);
    assert.equal(t.meetingPoint, 'Point fictif de test');
    assert.equal(t.driver.phone, '555-0101');
  });

  test('le passager confirme, puis annule : la place est libérée et tout est historisé', async () => {
    assert.equal((await act('sarah', bookingId, 'confirm')).body.status, 'CONFIRMED');
    const res = await act('sarah', bookingId, 'cancel');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'CANCELLED');
    assert.deepEqual(res.body.history.map((h) => h.to), ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'CANCELLED']);
    assert.equal((await tripOf('sarah', trip.id)).seatsAvailable, 2);

    const t = await tripOf('sarah', trip.id);
    assert.equal(t.meetingPoint, undefined, 'les coordonnées disparaissent après annulation');
  });

  test('une transition depuis un état final est refusée (409)', async () => {
    assert.equal((await act('marc', bookingId, 'accept')).status, 409);
  });

  test("le conducteur est notifié et l'annulation figure au journal d'audit", async () => {
    const notes = await request(app).get('/api/me/notifications').set(auth('marc'));
    assert.ok(notes.body.some((n) => n.type === 'BOOKING_CANCELLED' && n.payload.bookingId === bookingId));
    const auditLog = await request(app).get('/api/admin/audit').set(auth('julie'));
    assert.ok(auditLog.body.items.some((e) => e.action === 'BOOKING_CANCELLED' && e.entityId === bookingId));
  });

  test('après annulation, le passager peut redemander une place', async () => {
    assert.equal((await ask('sarah', trip.id)).status, 201);
  });

  test('« Mes réservations » liste les deux réservations avec leur historique', async () => {
    const res = await request(app).get('/api/me/bookings').set(auth('sarah'));
    const mine = res.body.filter((b) => b.trip.id === trip.id);
    assert.equal(mine.length, 2);
    assert.ok(mine.every((b) => Array.isArray(b.history) && b.history.length > 0));
  });
});

describe('Refus et trajet complet', () => {
  test('une demande refusée ne peut plus être acceptée', async () => {
    const { trip } = await publish({ seats: 1 });
    const booking = (await ask('karim', trip.id)).body;
    assert.equal((await act('marc', booking.id, 'refuse')).body.status, 'REFUSED');
    assert.equal((await act('marc', booking.id, 'accept')).status, 409);
  });

  test('un trajet sans place passe à Complet, disparaît de la recherche et refuse les demandes', async () => {
    const { trip } = await publish({ seats: 1, from: 'Les Érables', to: 'Centre-ville' });
    const booking = (await ask('karim', trip.id)).body;
    assert.equal((await act('marc', booking.id, 'accept')).status, 200);

    const t = await tripOf('marc', trip.id);
    assert.equal(t.status, 'FULL');
    assert.equal(t.seatsAvailable, 0);

    const search = await request(app)
      .get(`/api/trips?originZoneId=${zones['Les Érables']}&destZoneId=${zones['Centre-ville']}`)
      .set(auth('sarah'));
    assert.ok(!search.body.items.some((x) => x.id === trip.id));

    const late = await ask('sarah', trip.id);
    assert.equal(late.status, 409);
    assert.match(late.body.error.message, /complet/);

    // Annuler libère la place et rouvre le trajet.
    await act('karim', booking.id, 'cancel');
    const reopened = await tripOf('marc', trip.id);
    assert.equal(reopened.status, 'PUBLISHED');
    assert.equal(reopened.seatsAvailable, 1);
  });
});

describe('Concurrence (O3) : aucune surréservation', () => {
  test('20 acceptations simultanées pour la dernière place : une seule réussit', async () => {
    const { trip } = await publish({ seats: 1, from: 'Secteur Sud', to: 'Campus' });

    const passengers = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        request(app)
          .post('/api/auth/register')
          .send({ email: `concurrence${i}@covoit.test`, password: 'Secret123', firstName: 'Test', lastName: `Num${i}` }),
      ),
    );
    const bookingIds = [];
    for (const p of passengers) {
      assert.equal(p.status, 201);
      const b = await request(app).post(`/api/trips/${trip.id}/bookings`).set({ Authorization: `Bearer ${p.body.token}` });
      assert.equal(b.status, 201, JSON.stringify(b.body));
      bookingIds.push(b.body.id);
    }

    const results = await Promise.all(bookingIds.map((id) => act('marc', id, 'accept')));
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1, `statuts : ${statuses}`);
    assert.equal(statuses.filter((s) => s === 409).length, 19);

    const { rows: [db] } = await pool.query(
      `SELECT t.seats_available, t.status,
              (SELECT COUNT(*)::int FROM bookings b WHERE b.trip_id = t.id AND b.status = 'ACCEPTED') AS accepted
       FROM trips t WHERE t.id = $1`,
      [trip.id],
    );
    assert.deepEqual({ ...db }, { seats_available: 0, status: 'FULL', accepted: 1 });
  });
});
