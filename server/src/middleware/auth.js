import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { forbidden, unauthorized } from '../errors.js';
import { findAuthUser } from '../services/userService.js';

/**
 * Vérifie le jeton JWT, puis recharge l'utilisateur et ses rôles depuis la base :
 * une suspension ou un changement de rôle s'applique donc immédiatement.
 */
export async function authenticate(req, _res, next) {
  try {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();

    let payload;
    try {
      // Algorithme imposé : refuse les jetons « alg: none » ou signés autrement.
      payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    } catch {
      throw unauthorized('Session expirée ou invalide. Reconnectez-vous.');
    }

    const user = await findAuthUser(Number(payload.sub));
    if (!user) throw unauthorized();
    if (user.isSuspended) throw forbidden('Ce compte est suspendu. Contactez la modération.');

    req.user = { id: user.id, roles: user.roles };
    next();
  } catch (error) {
    next(error);
  }
}

/** Autorise la suite si l'utilisateur possède au moins un des rôles donnés. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (roles.some((role) => req.user?.roles.includes(role))) return next();
    return next(forbidden());
  };
}
