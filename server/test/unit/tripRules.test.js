import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTripRules, statusForSeats } from '../../src/domain/tripRules.js';

const now = new Date('2026-12-10T12:00:00Z');
const valid = {
  departAt: '2026-12-11T07:30:00Z',
  originZoneId: 2,
  destZoneId: 1,
  seatsOffered: 3,
  vehicleSeats: 4,
  now,
};
const fields = (errors) => errors.map((e) => e.field);

test('un trajet valide ne produit aucune erreur', () => {
  assert.deepEqual(checkTripRules(valid), []);
});

test("l'origine et la destination doivent différer", () => {
  assert.deepEqual(fields(checkTripRules({ ...valid, destZoneId: 2 })), ['destZoneId']);
});

test('un départ dans le passé est refusé', () => {
  assert.deepEqual(fields(checkTripRules({ ...valid, departAt: '2026-12-09T07:30:00Z' })), ['departAt']);
});

test('un départ dans moins de 30 minutes est refusé', () => {
  assert.deepEqual(fields(checkTripRules({ ...valid, departAt: '2026-12-10T12:20:00Z' })), ['departAt']);
});

test('un départ dans exactement 30 minutes est accepté', () => {
  assert.deepEqual(checkTripRules({ ...valid, departAt: '2026-12-10T12:30:00Z' }), []);
});

test('un départ à plus de 60 jours est refusé', () => {
  assert.deepEqual(fields(checkTripRules({ ...valid, departAt: '2027-02-10T12:00:00Z' })), ['departAt']);
});

test('on ne peut pas offrir plus de places que le véhicule', () => {
  const errors = checkTripRules({ ...valid, seatsOffered: 5, vehicleSeats: 4 });
  assert.deepEqual(fields(errors), ['seatsOffered']);
  assert.match(errors[0].message, /4 place/);
});

test('plusieurs erreurs sont rapportées ensemble', () => {
  const errors = checkTripRules({ ...valid, destZoneId: 2, seatsOffered: 9, departAt: '2026-01-01T00:00:00Z' });
  assert.deepEqual(fields(errors).sort(), ['departAt', 'destZoneId', 'seatsOffered']);
});

test('le statut passe à FULL à 0 place et revient à PUBLISHED', () => {
  assert.equal(statusForSeats('PUBLISHED', 0), 'FULL');
  assert.equal(statusForSeats('FULL', 1), 'PUBLISHED');
});

test('un trajet annulé ou terminé garde son statut', () => {
  assert.equal(statusForSeats('CANCELLED', 2), 'CANCELLED');
  assert.equal(statusForSeats('COMPLETED', 0), 'COMPLETED');
});
