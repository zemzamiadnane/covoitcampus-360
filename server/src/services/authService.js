import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { withTransaction } from '../db/pool.js';
import { conflict, forbidden, unauthorized } from '../errors.js';
import { logger } from '../logger.js';
import { audit } from './auditService.js';
import { findUserByEmailForLogin, toPublicUser } from './userService.js';

const SALT_ROUNDS = 12;
// Hash factice : on compare quand même quand le courriel n'existe pas, pour ne pas révéler
// par le temps de réponse si un compte existe.
const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice', SALT_ROUNDS);

function signToken(user) {
  return jwt.sign({ roles: user.roles }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: config.jwtExpiresIn,
  });
}

export async function register(input) {
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const roles = input.isDriver ? ['DRIVER', 'PASSENGER'] : ['PASSENGER'];

  return withTransaction(async (client) => {
    const existing = await client.query('SELECT 1 FROM users WHERE email = $1', [input.email]);
    if (existing.rowCount > 0) throw conflict('Un compte existe déjà avec ce courriel.');

    const { rows: [row] } = await client.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.email, passwordHash, input.firstName, input.lastName, input.phone ?? null],
    );
    for (const role of roles) {
      await client.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2)', [row.id, role]);
    }
    await audit(client, { actorId: row.id, action: 'USER_REGISTERED', entity: 'user', entityId: row.id, details: { roles } });

    const user = toPublicUser({ ...row, roles });
    return { token: signToken(user), user };
  });
}

export async function login({ email, password }) {
  const row = await findUserByEmailForLogin(email);
  const passwordOk = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);

  if (!row || !passwordOk) {
    logger.warn({ email }, 'Échec de connexion');
    throw unauthorized('Courriel ou mot de passe incorrect.');
  }
  if (row.is_suspended) throw forbidden('Ce compte est suspendu. Contactez la modération.');

  const user = toPublicUser(row);
  return { token: signToken(user), user };
}
