// Erreurs applicatives : le gestionnaire central les traduit en réponses HTTP propres.

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, 'VALIDATION_ERROR', message, details);
export const unauthorized = (message = 'Authentification requise.') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = "Vous n'avez pas les droits pour cette action.") =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Ressource introuvable.') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (message, details) => new AppError(409, 'CONFLICT', message, details);
