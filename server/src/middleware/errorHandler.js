import { AppError } from '../errors.js';

// Codes d'erreur PostgreSQL utiles : https://www.postgresql.org/docs/current/errcodes-appendix.html
const PG_UNIQUE_VIOLATION = '23505';
const PG_CHECK_VIOLATION = '23514';
const PG_FOREIGN_KEY_VIOLATION = '23503';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route inconnue : ${req.method} ${req.path}` } });
}

/** Gestion centralisée des erreurs : jamais de trace de pile ni de détail SQL dans la réponse. */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Le corps de la requête est un JSON invalide.' } });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Requête trop volumineuse (100 ko au maximum).' } });
  }
  // Autres erreurs « client » levées par Express ou ses modules (encodage invalide, etc.).
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: 'Requête invalide.' } });
  }
  if (err.code === PG_UNIQUE_VIOLATION) {
    return res.status(409).json({ error: { code: 'CONFLICT', message: 'Cette donnée existe déjà.' } });
  }
  if (err.code === PG_CHECK_VIOLATION || err.code === PG_FOREIGN_KEY_VIOLATION) {
    return res.status(409).json({ error: { code: 'CONFLICT', message: "Opération refusée : règle d'intégrité non respectée." } });
  }

  req.log?.error({ err }, 'Erreur non gérée');
  return res.status(500).json({
    error: { code: 'INTERNAL', message: 'Une erreur inattendue est survenue.', requestId: req.id },
  });
}
