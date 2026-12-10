import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCanRequest, planTransition } from '../../src/domain/bookingRules.js';

const now = new Date('2026-12-10T12:00:00Z');
const trip = { driver_id: 1, status: 'PUBLISHED', depart_at: '2026-12-11T12:00:00Z', seats_available: 2 };

test('un passager peut demander une place sur un trajet ouvert', () => {
  assert.equal(checkCanRequest({ trip, viewerId: 2, now }), null);
});

test('le conducteur ne peut pas réserver son propre trajet', () => {
  assert.match(checkCanRequest({ trip, viewerId: 1, now }), /propre trajet/);
});

test('aucune demande sur un trajet complet, annulé ou passé', () => {
  assert.match(checkCanRequest({ trip: { ...trip, seats_available: 0 }, viewerId: 2, now }), /complet/);
  assert.ok(checkCanRequest({ trip: { ...trip, status: 'CANCELLED' }, viewerId: 2, now }));
  assert.ok(checkCanRequest({ trip: { ...trip, depart_at: '2026-12-10T11:00:00Z' }, viewerId: 2, now }));
});

test("l'acceptation prend une place", () => {
  assert.deepEqual(planTransition({ from: 'REQUESTED', to: 'ACCEPTED', actor: 'driver', trip, now }), {
    seatDelta: -1,
    lateCancellation: false,
  });
});

test("l'acceptation est refusée s'il ne reste aucune place", () => {
  const plan = planTransition({ from: 'REQUESTED', to: 'ACCEPTED', actor: 'driver', trip: { ...trip, seats_available: 0 }, now });
  assert.equal(plan.error, 'Ce trajet est complet.');
});

test('le passager ne peut pas accepter sa propre demande', () => {
  assert.ok(planTransition({ from: 'REQUESTED', to: 'ACCEPTED', actor: 'passenger', trip, now }).error);
});

test("annuler une réservation acceptée libère la place, annuler une demande non", () => {
  assert.equal(planTransition({ from: 'ACCEPTED', to: 'CANCELLED', actor: 'passenger', trip, now }).seatDelta, 1);
  assert.equal(planTransition({ from: 'CONFIRMED', to: 'CANCELLED', actor: 'driver', trip, now }).seatDelta, 1);
  assert.equal(planTransition({ from: 'REQUESTED', to: 'CANCELLED', actor: 'passenger', trip, now }).seatDelta, 0);
});

test("une annulation à moins de 2 h est marquée tardive", () => {
  const soon = { ...trip, depart_at: '2026-12-10T13:00:00Z' };
  assert.equal(planTransition({ from: 'ACCEPTED', to: 'CANCELLED', actor: 'passenger', trip: soon, now }).lateCancellation, true);
  assert.equal(planTransition({ from: 'ACCEPTED', to: 'CANCELLED', actor: 'passenger', trip, now }).lateCancellation, false);
});

test("la confirmation doit se faire au moins 2 h avant le départ", () => {
  const soon = { ...trip, depart_at: '2026-12-10T13:30:00Z' };
  assert.match(planTransition({ from: 'ACCEPTED', to: 'CONFIRMED', actor: 'passenger', trip: soon, now }).error, /2 h/);
  assert.equal(planTransition({ from: 'ACCEPTED', to: 'CONFIRMED', actor: 'passenger', trip, now }).seatDelta, 0);
});

test("on ne peut plus annuler après le départ", () => {
  const past = { ...trip, depart_at: '2026-12-10T11:00:00Z' };
  assert.match(planTransition({ from: 'CONFIRMED', to: 'CANCELLED', actor: 'passenger', trip: past, now }).error, /déjà parti/);
});

test("« effectuée » et « absence » seulement après le départ", () => {
  const past = { ...trip, depart_at: '2026-12-10T11:00:00Z' };
  assert.ok(planTransition({ from: 'CONFIRMED', to: 'COMPLETED', actor: 'driver', trip, now }).error);
  assert.equal(planTransition({ from: 'CONFIRMED', to: 'COMPLETED', actor: 'driver', trip: past, now }).seatDelta, 0);
  assert.equal(planTransition({ from: 'CONFIRMED', to: 'NO_SHOW', actor: 'driver', trip: past, now }).seatDelta, 0);
});

test("aucune transition depuis un état final", () => {
  for (const from of ['REFUSED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']) {
    assert.ok(planTransition({ from, to: 'CANCELLED', actor: 'passenger', trip, now }).error, from);
  }
});
