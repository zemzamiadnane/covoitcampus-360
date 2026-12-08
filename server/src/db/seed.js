// Données de démonstration 100 % fictives. Idempotent : ne fait rien si des utilisateurs existent déjà.
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from './pool.js';
import { logger } from '../logger.js';
import { estimatedRoadKm } from '../domain/distance.js';

export const DEMO_PASSWORD = 'Demo1234!';

// Centres de zones fictifs, répartis autour d'un campus fictif.
const ZONES = [
  ['Campus', 45.4, -73.4],
  ['Secteur Nord', 45.48, -73.4],
  ['Secteur Nord-Est', 45.46, -73.31],
  ['Secteur Est', 45.4, -73.28],
  ['Secteur Sud-Est', 45.33, -73.31],
  ['Secteur Sud', 45.31, -73.4],
  ['Secteur Sud-Ouest', 45.34, -73.5],
  ['Secteur Ouest', 45.4, -73.53],
  ['Secteur Nord-Ouest', 45.47, -73.5],
  ['Centre-ville', 45.44, -73.45],
  ['Gare intermodale', 45.42, -73.36],
  ['Quartier des Pins', 45.37, -73.44],
  ['Village du Lac', 45.52, -73.46],
  ['Parc industriel', 45.36, -73.34],
  ['Les Érables', 45.29, -73.47],
];

const USERS = [
  { email: 'julie.admin@covoit.test', first: 'Julie', last: 'Tremblay', phone: '555-0100', roles: ['ADMIN', 'PASSENGER'] },
  { email: 'marc.conducteur@covoit.test', first: 'Marc', last: 'Gagnon', phone: '555-0101', roles: ['PASSENGER', 'DRIVER'],
    vehicle: { make: 'Toyota', model: 'Corolla', color: 'Gris', plate: 'TEST001', seats: 3 } },
  { email: 'nadia.conductrice@covoit.test', first: 'Nadia', last: 'Benali', phone: '555-0102', roles: ['PASSENGER', 'DRIVER'],
    vehicle: { make: 'Honda', model: 'CR-V', color: 'Bleu', plate: 'TEST002', seats: 4 } },
  { email: 'sarah.passagere@covoit.test', first: 'Sarah', last: 'Roy', phone: '555-0103', roles: ['PASSENGER'] },
  { email: 'karim.passager@covoit.test', first: 'Karim', last: 'Ouellet', phone: '555-0104', roles: ['PASSENGER'] },
];

/** Date située dans `days` jours à hh:mm (heure locale du serveur). */
function inDays(days, hh, mm) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hh, mm, 0, 0);
  return d;
}

const TRIPS = [
  { driver: 'marc.conducteur@covoit.test', from: 'Secteur Nord', to: 'Campus', at: inDays(1, 7, 30), seats: 3, contribution: 4, meeting: 'Stationnement de l\'épicerie fictive, rue des Tests' },
  { driver: 'marc.conducteur@covoit.test', from: 'Campus', to: 'Secteur Nord', at: inDays(1, 17, 0), seats: 3, contribution: 4, meeting: 'Entrée principale du campus' },
  { driver: 'marc.conducteur@covoit.test', from: 'Secteur Nord', to: 'Campus', at: inDays(2, 7, 30), seats: 2, contribution: 4, meeting: 'Stationnement de l\'épicerie fictive, rue des Tests' },
  { driver: 'nadia.conductrice@covoit.test', from: 'Les Érables', to: 'Campus', at: inDays(1, 8, 0), seats: 4, contribution: 6, meeting: 'Abribus fictif no 12' },
  { driver: 'nadia.conductrice@covoit.test', from: 'Gare intermodale', to: 'Campus', at: inDays(3, 9, 15), seats: 2, contribution: 2, meeting: 'Quai B de la gare fictive' },
];

export async function seed() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n > 0) {
    logger.info('Seed ignoré : la base contient déjà des utilisateurs');
    return;
  }

  await withTransaction(async (client) => {
    const zoneByName = new Map();
    for (const [name, lat, lng] of ZONES) {
      const { rows: [z] } = await client.query(
        'INSERT INTO zones (name, center_lat, center_lng) VALUES ($1, $2, $3) RETURNING id, center_lat, center_lng',
        [name, lat, lng],
      );
      zoneByName.set(name, { id: z.id, lat, lng });
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const userByEmail = new Map();
    for (const u of USERS) {
      const { rows: [user] } = await client.query(
        `INSERT INTO users (email, password_hash, first_name, last_name, phone)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [u.email, passwordHash, u.first, u.last, u.phone],
      );
      for (const role of u.roles) {
        await client.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2)', [user.id, role]);
      }
      let vehicleId = null;
      if (u.vehicle) {
        const v = u.vehicle;
        const { rows: [veh] } = await client.query(
          `INSERT INTO vehicles (owner_id, make, model, color, plate, seats)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [user.id, v.make, v.model, v.color, v.plate, v.seats],
        );
        vehicleId = veh.id;
      }
      userByEmail.set(u.email, { id: user.id, vehicleId });
    }

    for (const t of TRIPS) {
      const driver = userByEmail.get(t.driver);
      const from = zoneByName.get(t.from);
      const to = zoneByName.get(t.to);
      await client.query(
        `INSERT INTO trips (driver_id, vehicle_id, origin_zone_id, dest_zone_id, meeting_point, depart_at,
                            seats_offered, seats_available, contribution, distance_km)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9)`,
        [driver.id, driver.vehicleId, from.id, to.id, t.meeting, t.at, t.seats, t.contribution, estimatedRoadKm(from, to)],
      );
    }
  });
  logger.info({ users: USERS.length, zones: ZONES.length, trips: TRIPS.length }, 'Données de démonstration créées');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed()
    .then(() => pool.end())
    .catch((error) => {
      logger.error(error, 'Échec du seed');
      process.exit(1);
    });
}
