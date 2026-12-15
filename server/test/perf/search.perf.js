// Mesure de performance (NF-03) : 1 000 trajets en base, puis 10 connexions simultanées
// pendant 8 secondes sur chaque scénario. Échoue si le 99e centile dépasse 2 secondes
// ou si une requête ne répond pas 200. Lancé par la CI : `npm run test:perf`.
import { appendFile } from 'node:fs/promises';
import autocannon from 'autocannon';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import { DEMO_PASSWORD } from '../../src/db/seed.js';
import { closeDatabase, resetDatabase } from '../integration/helpers.js';

const TRIPS = 1000;
const THRESHOLD_MS = 2000;
const DURATION_S = 8;
const CONNECTIONS = 10;

async function insertTrips() {
  const { rows: vehicles } = await pool.query('SELECT id, owner_id, seats FROM vehicles ORDER BY id');
  const { rows: zones } = await pool.query('SELECT id FROM zones ORDER BY id');
  const cols = { driver: [], vehicle: [], origin: [], dest: [], hours: [], seats: [] };
  for (let g = 0; g < TRIPS; g += 1) {
    const v = vehicles.at(g % vehicles.length);
    cols.driver.push(v.owner_id);
    cols.vehicle.push(v.id);
    cols.origin.push(zones.at(g % zones.length).id);
    cols.dest.push(zones.at((g + 1 + (g % 7)) % zones.length).id); // toujours différente de l'origine
    cols.hours.push(2 + (g % 700)); // départs répartis sur environ 30 jours
    cols.seats.push(Math.min(v.seats, 3));
  }
  await pool.query(
    `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                        seats_offered, seats_available, distance_km)
     SELECT d, v, o, de, 'PERF', now() + make_interval(hours => h), s, s, 10
     FROM unnest($1::int[], $2::int[], $3::int[], $4::int[], $5::int[], $6::int[]) AS x(d, v, o, de, h, s)`,
    [cols.driver, cols.vehicle, cols.origin, cols.dest, cols.hours, cols.seats],
  );
  await pool.query('ANALYZE trips');
}

async function measure(name, url, headers) {
  const result = await autocannon({ url, connections: CONNECTIONS, duration: DURATION_S, headers });
  return {
    name,
    requests: result.requests.total,
    perSecond: Math.round(result.requests.average),
    p50: result.latency.p50,
    p90: result.latency.p90,
    p99: result.latency.p99,
    max: result.latency.max,
    errors: result.non2xx + result.errors + result.timeouts,
  };
}

await resetDatabase();
await insertTrips();

const server = createApp().listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const login = await fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'sarah.passagere@covoit.test', password: DEMO_PASSWORD }),
});
const { token } = await login.json();
const headers = { Authorization: `Bearer ${token}` };

const { rows: [sample] } = await pool.query(
  `SELECT id, origin_zone_id, dest_zone_id, to_char((depart_at AT TIME ZONE 'America/Toronto')::date, 'YYYY-MM-DD') AS day
   FROM trips WHERE meeting_point = 'PERF' ORDER BY depart_at LIMIT 1 OFFSET 100`,
);

const results = [];
results.push(await measure('Recherche sans filtre (page 1)', `${base}/api/trips`, headers));
results.push(
  await measure(
    'Recherche par zones et date',
    `${base}/api/trips?originZoneId=${sample.origin_zone_id}&destZoneId=${sample.dest_zone_id}&date=${sample.day}`,
    headers,
  ),
);
results.push(await measure('Recherche page 10', `${base}/api/trips?page=10`, headers));
results.push(await measure("Détail d'un trajet", `${base}/api/trips/${sample.id}`, headers));

server.close();
await closeDatabase();

const lines = [
  `### Performance — ${TRIPS} trajets, ${CONNECTIONS} connexions simultanées, ${DURATION_S} s par scénario`,
  '',
  '| Scénario | Requêtes | Req/s | Médiane (ms) | 90e centile (ms) | 99e centile (ms) | Max (ms) | Erreurs |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...results.map((r) => `| ${r.name} | ${r.requests} | ${r.perSecond} | ${r.p50} | ${r.p90} | ${r.p99} | ${r.max} | ${r.errors} |`),
  '',
  `Seuil exigé (NF-03) : 99e centile sous ${THRESHOLD_MS} ms, aucune erreur.`,
  '',
];
const report = lines.join('\n');
process.stdout.write(`${report}\n`);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);

const failures = results.filter((r) => r.p99 > THRESHOLD_MS || r.errors > 0 || r.requests === 0);
if (failures.length > 0) {
  process.stderr.write(`ÉCHEC : ${failures.map((f) => f.name).join(', ')}\n`);
  process.exit(1);
}
process.stdout.write('Tous les scénarios respectent le seuil.\n');
