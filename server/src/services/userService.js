import { query, withTransaction } from '../db/pool.js';
import { conflict, notFound } from '../errors.js';
import { audit } from './auditService.js';

const ROLES_AGG = `COALESCE(array_agg(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles`;

/** Utilisateur minimal pour le middleware d'authentification. */
export async function findAuthUser(id) {
  const { rows: [row] } = await query(
    `SELECT u.id, u.is_suspended, ${ROLES_AGG}
     FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
     WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  return row ? { id: row.id, isSuspended: row.is_suspended, roles: row.roles } : null;
}

/** Utilisateur complet pour la connexion (inclut le hash du mot de passe). */
export async function findUserByEmailForLogin(email) {
  const { rows: [row] } = await query(
    `SELECT u.*, ${ROLES_AGG}
     FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
     WHERE u.email = $1 GROUP BY u.id`,
    [email],
  );
  return row ?? null;
}

export function toPublicUser(row) {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone ?? null,
    roles: row.roles,
    preferences: { nonSmoker: row.pref_non_smoker, luggage: row.pref_luggage, pets: row.pref_pets },
  };
}

function toVehicle(row) {
  if (!row) return null;
  return {
    id: row.id,
    make: row.make,
    model: row.model,
    color: row.color,
    plate: row.plate,
    seats: row.seats,
    smokingAllowed: row.smoking_allowed,
  };
}

export async function getMe(userId) {
  const { rows: [row] } = await query(
    `SELECT u.*, ${ROLES_AGG}
     FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
     WHERE u.id = $1 GROUP BY u.id`,
    [userId],
  );
  if (!row) throw notFound('Utilisateur introuvable.');
  const { rows: [vehicle] } = await query('SELECT * FROM vehicles WHERE owner_id = $1', [userId]);
  return { ...toPublicUser(row), vehicle: toVehicle(vehicle) };
}

export async function updateProfile(userId, input) {
  await query(
    `UPDATE users
     SET first_name = $2, last_name = $3, phone = $4,
         pref_non_smoker = $5, pref_luggage = $6, pref_pets = $7, updated_at = now()
     WHERE id = $1`,
    [
      userId,
      input.firstName,
      input.lastName,
      input.phone ?? null,
      input.preferences.nonSmoker,
      input.preferences.luggage,
      input.preferences.pets,
    ],
  );
  return getMe(userId);
}

/**
 * Crée ou met à jour le véhicule du conducteur et lui ajoute le rôle DRIVER s'il ne l'a pas.
 * Refuse de réduire le nombre de places sous celui d'un trajet futur déjà publié.
 */
export async function upsertVehicle(userId, input) {
  await withTransaction(async (client) => {
    const { rows: [usage] } = await client.query(
      `SELECT COALESCE(MAX(seats_offered), 0)::int AS max_seats
       FROM trips WHERE driver_id = $1 AND status IN ('PUBLISHED', 'FULL') AND depart_at > now()`,
      [userId],
    );
    if (usage.max_seats > input.seats) {
      throw conflict(
        `Un de vos trajets à venir offre ${usage.max_seats} places : annulez-le ou modifiez-le avant de réduire le nombre de places.`,
      );
    }

    const { rows: [vehicle] } = await client.query(
      `INSERT INTO vehicles (owner_id, make, model, color, plate, seats, smoking_allowed)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (owner_id) DO UPDATE
       SET make = EXCLUDED.make, model = EXCLUDED.model, color = EXCLUDED.color, plate = EXCLUDED.plate,
           seats = EXCLUDED.seats, smoking_allowed = EXCLUDED.smoking_allowed, updated_at = now()
       RETURNING id`,
      [userId, input.make, input.model, input.color, input.plate, input.seats, input.smokingAllowed],
    );
    await audit(client, { actorId: userId, action: 'VEHICLE_SAVED', entity: 'vehicle', entityId: vehicle.id, details: { seats: input.seats } });

    const roleAdded = await client.query(
      `INSERT INTO user_roles (user_id, role) VALUES ($1, 'DRIVER') ON CONFLICT DO NOTHING RETURNING role`,
      [userId],
    );
    if (roleAdded.rowCount > 0) {
      await audit(client, { actorId: userId, action: 'ROLE_ADDED', entity: 'user', entityId: userId, details: { role: 'DRIVER' } });
    }
  });
  return getMe(userId);
}
