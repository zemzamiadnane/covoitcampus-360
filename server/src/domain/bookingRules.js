// Règles métier des réservations (F-05, F-06, F-07). Fonctions pures, testées sans base de données.
// La couche service applique le résultat dans une transaction avec verrou sur le trajet.

import { canTransition, isLateCancellation, SEAT_HOLDING_STATUSES } from './bookingStateMachine.js';

export const BOOKING_STATUS_LABELS = Object.freeze({
  REQUESTED: 'Demandée',
  ACCEPTED: 'Acceptée',
  CONFIRMED: 'Confirmée',
  COMPLETED: 'Effectuée',
  REFUSED: 'Refusée',
  CANCELLED: 'Annulée',
  NO_SHOW: 'Absence',
});

/** Action d'URL → statut cible. */
export const ACTION_TO_STATUS = Object.freeze({
  accept: 'ACCEPTED',
  refuse: 'REFUSED',
  confirm: 'CONFIRMED',
  cancel: 'CANCELLED',
  complete: 'COMPLETED',
  'no-show': 'NO_SHOW',
});

const OPEN_TRIP_STATUSES = ['PUBLISHED', 'FULL'];

/**
 * Un utilisateur peut-il demander une place sur ce trajet ?
 * @returns {string | null} message d'erreur, ou null si la demande est permise
 */
export function checkCanRequest({ trip, viewerId, now = new Date() }) {
  if (trip.driver_id === viewerId) return 'Vous ne pouvez pas réserver votre propre trajet.';
  if (trip.status === 'FULL') return 'Ce trajet est complet.';
  if (trip.status !== 'PUBLISHED' || new Date(trip.depart_at) <= now) {
    return "Ce trajet n'accepte plus de demandes.";
  }
  if (trip.seats_available <= 0) return 'Ce trajet est complet.';
  return null;
}

/**
 * Prépare une transition de statut.
 * @param from statut actuel de la réservation
 * @param to statut demandé
 * @param actor 'passenger' | 'driver' | 'system'
 * @param trip { depart_at, seats_available, status }
 * @returns {{ error: string } | { seatDelta: number, lateCancellation: boolean }}
 *   seatDelta : variation des places libres du trajet (-1 à l'acceptation, +1 si une place est libérée)
 */
export function planTransition({ from, to, actor, trip, now = new Date() }) {
  if (!canTransition(from, to, actor)) {
    return {
      error: `Action impossible : une réservation « ${BOOKING_STATUS_LABELS[from]} » ne peut pas passer à « ${BOOKING_STATUS_LABELS[to]} » par cette personne.`,
    };
  }

  const departed = new Date(trip.depart_at) <= now;
  const ok = (seatDelta = 0, lateCancellation = false) => ({ seatDelta, lateCancellation });

  switch (to) {
    case 'ACCEPTED':
      if (!OPEN_TRIP_STATUSES.includes(trip.status) || departed) return { error: "Ce trajet n'accepte plus de réservations." };
      if (trip.seats_available <= 0) return { error: 'Ce trajet est complet.' };
      return ok(-1);

    case 'CONFIRMED':
      if (isLateCancellation(trip.depart_at, now)) {
        return { error: 'La confirmation doit se faire au moins 2 h avant le départ.' };
      }
      return ok();

    case 'CANCELLED':
      if (departed) return { error: "Le trajet est déjà parti : la réservation ne peut plus être annulée." };
      return ok(SEAT_HOLDING_STATUSES.includes(from) ? 1 : 0, isLateCancellation(trip.depart_at, now));

    case 'COMPLETED':
    case 'NO_SHOW':
      if (!departed) return { error: "Possible seulement après l'heure de départ." };
      return ok();

    default: // REFUSED
      return ok();
  }
}
