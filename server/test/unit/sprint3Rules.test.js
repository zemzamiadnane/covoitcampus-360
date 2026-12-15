import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCanCancelTrip } from '../../src/domain/tripRules.js';
import { computeIndicators } from '../../src/domain/indicators.js';
import { formatCell, toCsv } from '../../src/domain/csv.js';

const now = new Date('2026-12-10T12:00:00Z');

test('un trajet publié ou complet à venir peut être annulé', () => {
  for (const status of ['PUBLISHED', 'FULL']) {
    assert.equal(checkCanCancelTrip({ trip: { status, depart_at: '2026-12-11T12:00:00Z' }, now }), null);
  }
});

test('un trajet déjà annulé, terminé ou parti ne peut pas être annulé', () => {
  assert.match(checkCanCancelTrip({ trip: { status: 'CANCELLED', depart_at: '2026-12-11T12:00:00Z' }, now }), /déjà annulé/);
  assert.match(checkCanCancelTrip({ trip: { status: 'COMPLETED', depart_at: '2026-12-09T12:00:00Z' }, now }), /parti/);
  assert.match(checkCanCancelTrip({ trip: { status: 'PUBLISHED', depart_at: '2026-12-10T11:00:00Z' }, now }), /parti/);
});

test('indicateurs : exemple du cahier des charges (40 places offertes, 30 réservées → 75 %)', () => {
  const k = computeIndicators(
    { tripsTotal: 10, tripsCancelled: 0, seatsOffered: 40, seatsBooked: 30, bookingsTotal: 33, bookingsCancelled: 3, lateCancellations: 1, sharedKm: 210 },
    0.192,
  );
  assert.equal(k.fillRate, 0.75);
  assert.equal(k.cancellationRate, 0.0909); // 3 ÷ 33
  assert.equal(k.sharedKm, 210);
  assert.equal(k.co2SavedKg, 40.32); // 210 × 0,192
});

test('indicateurs : aucune division par zéro sur une période vide', () => {
  const k = computeIndicators(
    { tripsTotal: 0, tripsCancelled: 0, seatsOffered: 0, seatsBooked: 0, bookingsTotal: 0, bookingsCancelled: 0, lateCancellations: 0, sharedKm: 0 },
    0.192,
  );
  assert.equal(k.fillRate, 0);
  assert.equal(k.cancellationRate, 0);
  assert.equal(k.co2SavedKg, 0);
});

test('CSV : séparateur « ; », virgule décimale, BOM et fins de ligne Windows', () => {
  const csv = toCsv([{ header: 'Trajet', value: (r) => r.name }, { header: 'Km', value: (r) => r.km }], [{ name: 'Nord → Campus', km: 11.6 }]);
  assert.equal(csv, '\uFEFFTrajet;Km\r\nNord → Campus;11,6\r\n');
});

test('CSV : guillemets, points-virgules et retours à la ligne sont échappés', () => {
  assert.equal(formatCell('Point "A"; quai 2'), '"Point ""A""; quai 2"');
  assert.equal(formatCell('ligne 1\nligne 2'), '"ligne 1\nligne 2"');
  assert.equal(formatCell(null), '');
});

test("CSV : une cellule texte qui ressemble à une formule est neutralisée", () => {
  assert.equal(formatCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(formatCell('+1 555'), "'+1 555");
  assert.equal(formatCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(formatCell(-3), '-3'); // un vrai nombre négatif reste un nombre
});
