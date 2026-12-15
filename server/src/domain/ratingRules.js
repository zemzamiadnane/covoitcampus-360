// Évaluations (US-09) et signalements (US-10) : qui peut évaluer ou signaler qui.
// Une évaluation n'est possible qu'entre le conducteur et le passager d'une réservation effectuée.

/**
 * @returns {'passenger' | 'driver' | null} rôle de l'utilisateur dans la réservation, ou null s'il n'y participe pas
 */
export function participantRole({ viewerId, passengerId, driverId }) {
  if (viewerId === passengerId) return 'passenger';
  if (viewerId === driverId) return 'driver';
  return null;
}

/** L'autre personne de la réservation : le conducteur pour le passager, et inversement. */
export function counterpartId({ role, passengerId, driverId }) {
  return role === 'passenger' ? driverId : passengerId;
}

/** @returns {string | null} message d'erreur, ou null si l'évaluation est permise */
export function checkCanRate({ bookingStatus, alreadyRated }) {
  if (bookingStatus !== 'COMPLETED') return 'Vous pourrez évaluer une fois le trajet effectué.';
  if (alreadyRated) return 'Vous avez déjà évalué cette personne pour ce trajet.';
  return null;
}

/** Un signalement n'a de sens que si les deux personnes ont réellement été en relation. */
export const REPORTABLE_STATUSES = Object.freeze(['ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);
