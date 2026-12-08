import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessLevel, serializeTrip } from '../../src/domain/privacy.js';

const row = {
  id: 7,
  driver_id: 1,
  status: 'PUBLISHED',
  depart_at: '2026-12-11T12:30:00Z',
  origin_zone_id: 2,
  origin_name: 'Secteur Nord',
  dest_zone_id: 1,
  dest_name: 'Campus',
  seats_offered: 3,
  seats_available: 3,
  contribution: 4,
  distance_km: 11.6,
  notes: null,
  meeting_point: 'Stationnement fictif',
  driver_first_name: 'Marc',
  driver_last_name: 'Gagnon',
  driver_phone: '555-0101',
  driver_email: 'marc@covoit.test',
  pref_non_smoker: true,
  pref_luggage: false,
  pref_pets: false,
  vehicle_make: 'Toyota',
  vehicle_model: 'Corolla',
  vehicle_color: 'Gris',
  vehicle_plate: 'TEST001',
};

const passenger = { id: 2, roles: ['PASSENGER'] };
const admin = { id: 9, roles: ['ADMIN', 'PASSENGER'] };
const driver = { id: 1, roles: ['DRIVER', 'PASSENGER'] };

test("un passager sans réservation ne voit ni téléphone, ni plaque, ni point de rencontre", () => {
  const trip = serializeTrip(row, { viewer: passenger });
  assert.equal(trip.driver.phone, undefined);
  assert.equal(trip.vehicle.plate, undefined);
  assert.equal(trip.meetingPoint, undefined);
  assert.equal(trip.driver.email, undefined);
  assert.equal(trip.driver.lastName, 'G.');
});

test('une demande en attente ou refusée ne débloque rien', () => {
  for (const status of ['REQUESTED', 'REFUSED', 'CANCELLED']) {
    const trip = serializeTrip(row, { viewer: passenger, viewerBookingStatus: status });
    assert.equal(trip.driver.phone, undefined, status);
    assert.equal(trip.meetingPoint, undefined, status);
  }
});

test('une réservation acceptée ou confirmée débloque les coordonnées', () => {
  for (const status of ['ACCEPTED', 'CONFIRMED']) {
    const trip = serializeTrip(row, { viewer: passenger, viewerBookingStatus: status });
    assert.equal(trip.driver.phone, '555-0101', status);
    assert.equal(trip.meetingPoint, 'Stationnement fictif', status);
    assert.equal(trip.vehicle.plate, 'TEST001', status);
    assert.equal(trip.driver.lastName, 'Gagnon', status);
    assert.equal(trip.driver.email, undefined, status);
  }
});

test('le conducteur voit tout sur son propre trajet, sauf son courriel', () => {
  const trip = serializeTrip(row, { viewer: driver });
  assert.equal(trip.meetingPoint, 'Stationnement fictif');
  assert.equal(trip.driver.phone, '555-0101');
  assert.equal(trip.driver.email, undefined);
});

test("l'administrateur voit aussi le courriel", () => {
  const trip = serializeTrip(row, { viewer: admin });
  assert.equal(trip.driver.email, 'marc@covoit.test');
});

test("le niveau d'accès suit la matrice", () => {
  assert.equal(accessLevel({ viewer: driver, driverId: 1 }), 'owner');
  assert.equal(accessLevel({ viewer: admin, driverId: 1 }), 'admin');
  assert.equal(accessLevel({ viewer: passenger, driverId: 1, viewerBookingStatus: 'ACCEPTED' }), 'accepted');
  assert.equal(accessLevel({ viewer: passenger, driverId: 1 }), 'public');
});
