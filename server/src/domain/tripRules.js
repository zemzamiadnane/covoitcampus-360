// Règles métier de publication d'un trajet (F-03). Fonctions pures : aucune dépendance BD.

export const MAX_DAYS_AHEAD = 60;
export const MIN_MINUTES_BEFORE_DEPARTURE = 30;
export const MAX_CONTRIBUTION = 50;

/**
 * Vérifie les règles qui dépendent du contexte (heure actuelle, véhicule).
 * Le format des champs est déjà validé par le schéma Zod.
 * @returns {{ field: string, message: string }[]} liste vide si tout est valide
 */
export function checkTripRules({ departAt, originZoneId, destZoneId, seatsOffered, vehicleSeats, now = new Date() }) {
  const errors = [];
  const depart = new Date(departAt);

  if (originZoneId === destZoneId) {
    errors.push({ field: 'destZoneId', message: "La destination doit être différente de l'origine." });
  }

  const minDepart = new Date(now.getTime() + MIN_MINUTES_BEFORE_DEPARTURE * 60_000);
  const maxDepart = new Date(now.getTime() + MAX_DAYS_AHEAD * 24 * 3_600_000);
  if (Number.isNaN(depart.getTime())) {
    errors.push({ field: 'departAt', message: 'Date de départ invalide.' });
  } else if (depart < minDepart) {
    errors.push({
      field: 'departAt',
      message: `Le départ doit être au moins ${MIN_MINUTES_BEFORE_DEPARTURE} minutes dans le futur.`,
    });
  } else if (depart > maxDepart) {
    errors.push({ field: 'departAt', message: `Le départ doit être dans les ${MAX_DAYS_AHEAD} prochains jours.` });
  }

  if (seatsOffered > vehicleSeats) {
    errors.push({
      field: 'seatsOffered',
      message: `Votre véhicule compte ${vehicleSeats} place(s) passager ; vous ne pouvez pas en offrir plus.`,
    });
  }

  return errors;
}

/**
 * Le conducteur peut-il annuler ce trajet (US-06) ?
 * @returns {string | null} message d'erreur, ou null si l'annulation est permise
 */
export function checkCanCancelTrip({ trip, now = new Date() }) {
  if (trip.status === 'CANCELLED') return 'Ce trajet est déjà annulé.';
  if (trip.status === 'COMPLETED' || new Date(trip.depart_at) <= now) {
    return 'Ce trajet est déjà parti : il ne peut plus être annulé.';
  }
  return null;
}

/** Durée estimée d'un trajet avant qu'il soit considéré comme terminé (tâche planifiée). */
export const COMPLETION_DELAY_HOURS = 2;

/** Statut d'un trajet selon les places restantes (Publié ⇄ Complet). */
export function statusForSeats(currentStatus, seatsAvailable) {
  if (currentStatus === 'CANCELLED' || currentStatus === 'COMPLETED') return currentStatus;
  return seatsAvailable === 0 ? 'FULL' : 'PUBLISHED';
}
