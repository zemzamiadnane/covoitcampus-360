// Tests de sécurité négatifs (sprint 4) : chaque test simule une attaque et vérifie qu'elle échoue.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { config } from '../../src/config.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { pool } from '../../src/db/pool.js';
import { closeDatabase, resetDatabase } from './helpers.js';

let app;
const tokens = {};
const ids = {};
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

before(async () => {
  await resetDatabase();
  app = createApp();
  for (const [who, email] of [
    ['sarah', 'sarah.passagere@covoit.test'],
    ['karim', 'karim.passager@covoit.test'],
    ['marc', 'marc.conducteur@covoit.test'],
  ]) {
    const { token, user } = await login(email);
    tokens[who] = token;
    ids[who] = user.id;
  }
});
after(closeDatabase);

describe('Jetons falsifiés', () => {
  test('un jeton « alg: none » sans signature est refusé (401)', async () => {
    const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: String(ids.sarah), roles: ['ADMIN'] })}.`;
    assert.equal((await request(app).get('/api/me').set(auth(forged))).status, 401);
  });

  test('un jeton signé avec un autre secret est refusé (401)', async () => {
    const forged = jwt.sign({ roles: ['ADMIN'] }, 'secret-devine', { subject: String(ids.sarah) });
    assert.equal((await request(app).get('/api/me').set(auth(forged))).status, 401);
  });

  test('un jeton expiré est refusé (401)', async () => {
    const expired = jwt.sign({ roles: ['PASSENGER'], exp: Math.floor(Date.now() / 1000) - 60 }, config.jwtSecret, {
      subject: String(ids.sarah),
    });
    const res = await request(app).get('/api/me').set(auth(expired));
    assert.equal(res.status, 401);
    assert.match(res.body.error.message, /expirée/);
  });

  test('un rôle ADMIN ajouté dans un jeton valide est ignoré : les rôles sont relus en base (403)', async () => {
    const escalated = jwt.sign({ roles: ['ADMIN'] }, config.jwtSecret, { subject: String(ids.sarah), expiresIn: '1h' });
    assert.equal((await request(app).get('/api/admin/dashboard').set(auth(escalated))).status, 403);
    assert.equal((await request(app).get('/api/admin/trips.csv').set(auth(escalated))).status, 403);
  });
});

describe('Compte suspendu', () => {
  before(async () => {
    await pool.query('UPDATE users SET is_suspended = TRUE WHERE id = $1', [ids.karim]);
  });
  after(async () => {
    await pool.query('UPDATE users SET is_suspended = FALSE WHERE id = $1', [ids.karim]);
  });

  test("un jeton émis avant la suspension ne donne plus accès (403)", async () => {
    assert.equal((await request(app).get('/api/me').set(auth(tokens.karim))).status, 403);
  });

  test('la connexion est refusée (403)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'karim.passager@covoit.test', password: DEMO_PASSWORD });
    assert.equal(res.status, 403);
  });
});

describe('Entrées malveillantes', () => {
  test('une injection SQL dans un filtre est rejetée par la validation (400), les données restent intactes', async () => {
    const countBefore = (await pool.query('SELECT COUNT(*)::int AS n FROM trips')).rows[0].n;
    const attempts = [
      '/api/trips?originZoneId=1%20OR%201%3D1',
      "/api/trips?date=2026-01-01'%3B%20DROP%20TABLE%20trips%3B--",
      '/api/trips/1%3BDROP%20TABLE%20users',
    ];
    for (const url of attempts) {
      assert.equal((await request(app).get(url).set(auth(tokens.sarah))).status, 400, url);
    }
    const afterCount = (await pool.query('SELECT COUNT(*)::int AS n FROM trips')).rows[0].n;
    assert.equal(afterCount, countBefore);
  });

  test('du HTML dans une note est stocké tel quel et renvoyé en JSON (React l\'affiche comme du texte)', async () => {
    const { rows: [zone] } = await pool.query(`SELECT id FROM zones WHERE name = 'Campus'`);
    const { rows: [other] } = await pool.query(`SELECT id FROM zones WHERE name = 'Secteur Ouest'`);
    const payload = '<img src=x onerror="alert(1)">';
    const res = await request(app).post('/api/trips').set(auth(tokens.marc)).send({
      originZoneId: other.id,
      destZoneId: zone.id,
      departAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      seatsOffered: 1,
      meetingPoint: 'Ici',
      notes: payload,
    });
    assert.equal(res.status, 201);
    assert.match(res.headers['content-type'], /application\/json/);
    assert.equal(res.body.notes, payload);
  });

  test('les champs non prévus sont ignorés : impossible de se donner un rôle via le profil', async () => {
    const res = await request(app)
      .put('/api/me')
      .set(auth(tokens.sarah))
      .send({ firstName: 'Sarah', lastName: 'Roy', roles: ['ADMIN'], isSuspended: false, is_suspended: false });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.roles, ['PASSENGER']);
  });

  test('un corps de plus de 100 ko est refusé proprement (413), sans erreur 500', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(200_000) }));
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE');
  });

  test('un JSON mal formé est refusé (400)', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });
});

describe("Ce que l'API ne divulgue jamais", () => {
  test('aucun hash de mot de passe dans les réponses', async () => {
    const responses = await Promise.all([
      request(app).get('/api/me').set(auth(tokens.sarah)),
      request(app).get('/api/trips').set(auth(tokens.sarah)),
      request(app).get('/api/me/bookings').set(auth(tokens.sarah)),
      request(app).post('/api/auth/login').send({ email: 'sarah.passagere@covoit.test', password: DEMO_PASSWORD }),
    ]);
    for (const res of responses) {
      const text = JSON.stringify(res.body);
      assert.ok(!/\$2[aby]\$/.test(text), 'aucun hash bcrypt');
      assert.ok(!/password/i.test(text), 'aucun champ mot de passe');
    }
  });

  test('en-têtes de sécurité présents, technologie du serveur masquée, aucune mise en cache', async () => {
    const res = await request(app).get('/api/me').set(auth(tokens.sarah));
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.headers['x-request-id'], 'identifiant de corrélation');
  });

  test('une route inconnue répond 404 en JSON', async () => {
    const res = await request(app).get('/route-inexistante');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});
