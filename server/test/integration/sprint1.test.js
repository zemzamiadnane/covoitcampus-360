// Tests d'intégration API + PostgreSQL du sprint 1. Nécessitent une base de test (voir README).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { closeDatabase, inHours, resetDatabase } from './helpers.js';

let app;

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}

async function zoneId(name) {
  const res = await request(app).get('/api/zones');
  return res.body.find((z) => z.name === name).id;
}

before(async () => {
  await resetDatabase();
  app = createApp();
});
after(closeDatabase);

describe('Authentification', () => {
  test('inscription puis connexion', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'Nouveau@Covoit.test',
      password: 'Secret123',
      firstName: 'Léa',
      lastName: 'Martin',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.email, 'nouveau@covoit.test');
    assert.deepEqual(reg.body.user.roles, ['PASSENGER']);
    assert.ok(reg.body.token);
    assert.equal(reg.body.user.password_hash, undefined);

    const login = await request(app).post('/api/auth/login').send({ email: 'nouveau@covoit.test', password: 'Secret123' });
    assert.equal(login.status, 200);
  });

  test('un courriel déjà utilisé est refusé (409)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'sarah.passagere@covoit.test',
      password: 'Secret123',
      firstName: 'X',
      lastName: 'Y',
    });
    assert.equal(res.status, 409);
  });

  test('un mot de passe trop faible est refusé avec le champ en cause (400)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'faible@covoit.test',
      password: 'abc',
      firstName: 'X',
      lastName: 'Y',
    });
    assert.equal(res.status, 400);
    assert.ok(res.body.error.details.some((d) => d.field === 'password'));
  });

  test('un mauvais mot de passe donne 401 sans révéler si le compte existe', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ email: 'sarah.passagere@covoit.test', password: 'mauvais1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'inconnu@covoit.test', password: 'mauvais1' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error.message, unknown.body.error.message);
  });

  test('une route protégée sans jeton donne 401', async () => {
    const res = await request(app).get('/api/me');
    assert.equal(res.status, 401);
  });

  test('un jeton falsifié donne 401', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer abc.def.ghi');
    assert.equal(res.status, 401);
  });
});

describe('Profil et véhicule', () => {
  test('déclarer un véhicule ajoute le rôle conducteur', async () => {
    const token = await loginAs('karim.passager@covoit.test');
    const res = await request(app)
      .put('/api/me/vehicle')
      .set('Authorization', `Bearer ${token}`)
      .send({ make: 'Kia', model: 'Soul', color: 'Rouge', plate: 'test 9', seats: 4 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.roles.includes('DRIVER'));
    assert.equal(res.body.vehicle.plate, 'TEST 9');
  });

  test('un véhicule de 9 places est refusé (validation serveur)', async () => {
    const token = await loginAs('karim.passager@covoit.test');
    const res = await request(app)
      .put('/api/me/vehicle')
      .set('Authorization', `Bearer ${token}`)
      .send({ make: 'Kia', model: 'Soul', color: 'Rouge', plate: 'TEST9', seats: 9 });
    assert.equal(res.status, 400);
  });
});

describe('Publication de trajets', () => {
  test('un passager sans rôle conducteur ne peut pas publier (403)', async () => {
    const token = await loginAs('sarah.passagere@covoit.test');
    const res = await request(app).post('/api/trips').set('Authorization', `Bearer ${token}`).send({});
    assert.equal(res.status, 403);
  });

  test('un conducteur publie un trajet valide (201) et il est audité', async () => {
    const token = await loginAs('marc.conducteur@covoit.test');
    const res = await request(app)
      .post('/api/trips')
      .set('Authorization', `Bearer ${token}`)
      .send({
        originZoneId: await zoneId('Secteur Nord'),
        destZoneId: await zoneId('Campus'),
        departAt: inHours(24),
        seatsOffered: 2,
        contribution: 3.5,
        meetingPoint: 'Stationnement fictif',
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.seatsAvailable, 2);
    assert.equal(res.body.status, 'PUBLISHED');
    assert.ok(res.body.distanceKm > 0);

    const adminToken = await loginAs('julie.admin@covoit.test');
    const audit = await request(app).get('/api/admin/audit').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(audit.status, 200);
    assert.ok(audit.body.items.some((e) => e.action === 'TRIP_CREATED' && e.entityId === res.body.id));
  });

  test('plus de places que le véhicule, origine = destination et départ passé sont refusés (400)', async () => {
    const token = await loginAs('marc.conducteur@covoit.test');
    const campus = await zoneId('Campus');
    const res = await request(app)
      .post('/api/trips')
      .set('Authorization', `Bearer ${token}`)
      .send({ originZoneId: campus, destZoneId: campus, departAt: inHours(-1), seatsOffered: 6, meetingPoint: 'Ici' });
    assert.equal(res.status, 400);
    const fields = res.body.error.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ['departAt', 'destZoneId', 'seatsOffered']);
  });
});

describe('Confidentialité (F-08) et rôles', () => {
  test("un passager ne reçoit ni le téléphone ni le point de rencontre d'un trajet non réservé", async () => {
    const token = await loginAs('sarah.passagere@covoit.test');
    const list = await request(app).get('/api/trips').set('Authorization', `Bearer ${token}`);
    assert.equal(list.status, 200);
    assert.ok(list.body.items.length > 0);
    for (const trip of list.body.items) {
      assert.equal(trip.driver.phone, undefined);
      assert.equal(trip.meetingPoint, undefined);
      assert.equal(trip.vehicle.plate, undefined);
    }
    const detail = await request(app).get(`/api/trips/${list.body.items[0].id}`).set('Authorization', `Bearer ${token}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.driver.phone, undefined);
    assert.ok(!JSON.stringify(detail.body).includes('555-'));
  });

  test("le journal d'audit est refusé à un non-administrateur (403)", async () => {
    const token = await loginAs('marc.conducteur@covoit.test');
    const res = await request(app).get('/api/admin/audit').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 403);
  });

  test('un identifiant de trajet invalide donne 400, un inexistant 404', async () => {
    const token = await loginAs('sarah.passagere@covoit.test');
    assert.equal((await request(app).get('/api/trips/abc').set('Authorization', `Bearer ${token}`)).status, 400);
    assert.equal((await request(app).get('/api/trips/99999').set('Authorization', `Bearer ${token}`)).status, 404);
  });
});

describe('Protection contre la force brute', () => {
  test('la 6e tentative échouée en 15 minutes est bloquée (429)', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await request(app).post('/api/auth/login').send({ email: 'brute@covoit.test', password: 'mauvais1' });
      statuses.push(res.status);
    }
    assert.equal(statuses.at(-1), 429);
  });
});
