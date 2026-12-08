import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimatedRoadKm, haversineKm, ROAD_FACTOR } from '../../src/domain/distance.js';

test('la distance entre un point et lui-même est nulle', () => {
  assert.equal(haversineKm({ lat: 45.4, lng: -73.4 }, { lat: 45.4, lng: -73.4 }), 0);
});

test('un degré de latitude vaut environ 111 km', () => {
  const km = haversineKm({ lat: 45, lng: -73 }, { lat: 46, lng: -73 });
  assert.ok(Math.abs(km - 111.19) < 0.1, `obtenu ${km}`);
});

test('la distance est symétrique', () => {
  const a = { lat: 45.48, lng: -73.4 };
  const b = { lat: 45.29, lng: -73.47 };
  assert.equal(haversineKm(a, b), haversineKm(b, a));
});

test('la distance routière applique le facteur 1,3 et arrondit à 0,1 km', () => {
  const a = { lat: 45, lng: -73 };
  const b = { lat: 46, lng: -73 };
  const expected = Math.round(haversineKm(a, b) * ROAD_FACTOR * 10) / 10;
  assert.equal(estimatedRoadKm(a, b), expected);
  assert.equal(estimatedRoadKm(a, b), 144.6); // 111,195 km × 1,3 = 144,55 → 144,6
});
