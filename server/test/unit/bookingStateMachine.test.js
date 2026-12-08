import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allowedTransitions,
  canTransition,
  FINAL_STATUSES,
  isLateCancellation,
} from '../../src/domain/bookingStateMachine.js';

test('le conducteur accepte ou refuse une demande', () => {
  assert.ok(canTransition('REQUESTED', 'ACCEPTED', 'driver'));
  assert.ok(canTransition('REQUESTED', 'REFUSED', 'driver'));
});

test('le passager ne peut pas accepter sa propre demande', () => {
  assert.equal(canTransition('REQUESTED', 'ACCEPTED', 'passenger'), false);
});

test('seul le passager confirme une réservation acceptée', () => {
  assert.ok(canTransition('ACCEPTED', 'CONFIRMED', 'passenger'));
  assert.equal(canTransition('ACCEPTED', 'CONFIRMED', 'driver'), false);
});

test('on ne peut pas confirmer une demande pas encore acceptée', () => {
  assert.equal(canTransition('REQUESTED', 'CONFIRMED', 'passenger'), false);
});

test('les deux parties peuvent annuler une réservation active', () => {
  for (const from of ['REQUESTED', 'ACCEPTED', 'CONFIRMED']) {
    assert.ok(canTransition(from, 'CANCELLED', 'passenger'), `passager depuis ${from}`);
    assert.ok(canTransition(from, 'CANCELLED', 'driver'), `conducteur depuis ${from}`);
  }
});

test('aucune transition ne sort d\'un état final', () => {
  for (const from of FINAL_STATUSES) {
    assert.deepEqual(allowedTransitions(from, 'driver'), []);
    assert.deepEqual(allowedTransitions(from, 'passenger'), []);
    assert.deepEqual(allowedTransitions(from, 'system'), []);
  }
});

test('le système peut marquer une réservation confirmée comme effectuée', () => {
  assert.deepEqual(allowedTransitions('CONFIRMED', 'system'), ['COMPLETED']);
});

test('une annulation à moins de 2 h du départ est tardive', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.ok(isLateCancellation('2026-12-10T13:59:00Z', now));
  assert.equal(isLateCancellation('2026-12-10T14:00:00Z', now), false);
});
