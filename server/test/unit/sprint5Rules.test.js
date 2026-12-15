import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, checkRecurrence, isoWeekday, listRecurringDates } from '../../src/domain/recurrence.js';
import { checkCanRate, counterpartId, participantRole } from '../../src/domain/ratingRules.js';

test('jour ISO de la semaine : 1 = lundi, 7 = dimanche', () => {
  assert.equal(isoWeekday('2026-12-14'), 1); // lundi
  assert.equal(isoWeekday('2026-12-20'), 7); // dimanche
});

test('addDays traverse les mois et le changement d\'année', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2027-03-07', 1), '2027-03-08'); // veille du passage à l'heure d'été
});

test('lundi, mercredi et vendredi sur deux semaines : 6 dates', () => {
  const dates = listRecurringDates({ fromDate: '2026-12-14', untilDate: '2026-12-27', daysOfWeek: [1, 3, 5] });
  assert.deepEqual(dates, ['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25']);
});

test('la date de fin est incluse', () => {
  assert.deepEqual(listRecurringDates({ fromDate: '2026-12-14', untilDate: '2026-12-14', daysOfWeek: [1] }), ['2026-12-14']);
});

test('récurrence valide : aucune erreur', () => {
  assert.deepEqual(checkRecurrence({ today: '2026-12-14', untilDate: '2027-01-31', daysOfWeek: [2, 4] }), []);
});

test('récurrence invalide : aucun jour, fin passée, plus de 60 jours, aucun départ', () => {
  const fields = (e) => e.map((x) => x.field);
  assert.deepEqual(fields(checkRecurrence({ today: '2026-12-14', untilDate: '2026-12-20', daysOfWeek: [] })), ['daysOfWeek']);
  assert.deepEqual(fields(checkRecurrence({ today: '2026-12-14', untilDate: '2026-12-13', daysOfWeek: [1] })), ['untilDate']);
  assert.deepEqual(fields(checkRecurrence({ today: '2026-12-14', untilDate: '2027-02-12', daysOfWeek: [1] })), ['untilDate']);
  assert.deepEqual(fields(checkRecurrence({ today: '2026-12-14', untilDate: '2026-12-15', daysOfWeek: [6] })), ['daysOfWeek']);
});

test('exactement 60 jours (aujourd\'hui compris) est accepté', () => {
  assert.deepEqual(checkRecurrence({ today: '2026-12-14', untilDate: '2027-02-11', daysOfWeek: [1] }), []);
});

test('rôle dans une réservation et personne en face', () => {
  assert.equal(participantRole({ viewerId: 2, passengerId: 2, driverId: 1 }), 'passenger');
  assert.equal(participantRole({ viewerId: 1, passengerId: 2, driverId: 1 }), 'driver');
  assert.equal(participantRole({ viewerId: 3, passengerId: 2, driverId: 1 }), null);
  assert.equal(counterpartId({ role: 'passenger', passengerId: 2, driverId: 1 }), 1);
  assert.equal(counterpartId({ role: 'driver', passengerId: 2, driverId: 1 }), 2);
});

test("on n'évalue qu'un trajet effectué, et une seule fois", () => {
  assert.equal(checkCanRate({ bookingStatus: 'COMPLETED', alreadyRated: false }), null);
  assert.match(checkCanRate({ bookingStatus: 'CONFIRMED', alreadyRated: false }), /effectué/);
  assert.match(checkCanRate({ bookingStatus: 'COMPLETED', alreadyRated: true }), /déjà/);
});
