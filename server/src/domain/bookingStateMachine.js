// Machine à états des réservations (F-05). Utilisée à partir du sprint 2.
// Chaque transition indique qui a le droit de la déclencher.

export const BookingStatus = Object.freeze({
  REQUESTED: 'REQUESTED',
  ACCEPTED: 'ACCEPTED',
  CONFIRMED: 'CONFIRMED',
  COMPLETED: 'COMPLETED',
  REFUSED: 'REFUSED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
});

export const ACTIVE_STATUSES = Object.freeze(['REQUESTED', 'ACCEPTED', 'CONFIRMED']);
export const FINAL_STATUSES = Object.freeze(['REFUSED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']);
/** Statuts qui occupent une place dans le véhicule. */
export const SEAT_HOLDING_STATUSES = Object.freeze(['ACCEPTED', 'CONFIRMED']);

/** from -> to -> acteurs autorisés ('passenger' | 'driver' | 'system') */
const TRANSITIONS = Object.freeze({
  REQUESTED: { ACCEPTED: ['driver'], REFUSED: ['driver'], CANCELLED: ['passenger', 'driver'] },
  ACCEPTED: { CONFIRMED: ['passenger'], CANCELLED: ['passenger', 'driver'] },
  CONFIRMED: { COMPLETED: ['driver', 'system'], NO_SHOW: ['driver'], CANCELLED: ['passenger', 'driver'] },
});

export const LATE_CANCELLATION_HOURS = 2;

export function canTransition(from, to, actor) {
  return Boolean(TRANSITIONS[from]?.[to]?.includes(actor));
}

export function allowedTransitions(from, actor) {
  const targets = TRANSITIONS[from] ?? {};
  return Object.keys(targets).filter((to) => targets[to].includes(actor));
}

/** Vrai si l'annulation a lieu moins de 2 h avant le départ. */
export function isLateCancellation(departAt, now = new Date()) {
  return new Date(departAt).getTime() - now.getTime() < LATE_CANCELLATION_HOURS * 3_600_000;
}
