// Matrice des champs visibles (section 6 du cahier des charges, F-08).
// Toute réponse API qui contient un trajet passe par serializeTrip : c'est le seul endroit
// où l'on décide si le téléphone, la plaque ou le point de rencontre sont exposés.

import { SEAT_HOLDING_STATUSES } from './bookingStateMachine.js';

/**
 * Détermine le niveau d'accès d'un utilisateur à un trajet.
 * @returns {'owner' | 'admin' | 'accepted' | 'public'}
 */
export function accessLevel({ viewer, driverId, viewerBookingStatus }) {
  if (viewer.id === driverId) return 'owner';
  if (viewer.roles.includes('ADMIN')) return 'admin';
  if (SEAT_HOLDING_STATUSES.includes(viewerBookingStatus)) return 'accepted';
  return 'public';
}

/**
 * @param row ligne SQL enrichie (trip + zones + conducteur + véhicule)
 * @param ctx { viewer: { id, roles }, viewerBookingStatus?: string }
 */
export function serializeTrip(row, ctx) {
  const level = accessLevel({ viewer: ctx.viewer, driverId: row.driver_id, viewerBookingStatus: ctx.viewerBookingStatus });
  const full = level !== 'public';

  const trip = {
    id: row.id,
    status: row.status,
    departAt: row.depart_at,
    origin: { id: row.origin_zone_id, name: row.origin_name },
    destination: { id: row.dest_zone_id, name: row.dest_name },
    seatsOffered: row.seats_offered,
    seatsAvailable: row.seats_available,
    contribution: row.contribution,
    distanceKm: row.distance_km,
    notes: row.notes ?? null,
    driver: {
      id: row.driver_id,
      firstName: row.driver_first_name,
      lastName: full ? row.driver_last_name : `${row.driver_last_name.charAt(0)}.`,
      preferences: {
        nonSmoker: row.pref_non_smoker,
        luggage: row.pref_luggage,
        pets: row.pref_pets,
      },
      rating: { average: row.driver_rating_avg ?? null, count: row.driver_rating_count ?? 0 },
    },
    vehicle: { make: row.vehicle_make, model: row.vehicle_model, color: row.vehicle_color },
    viewerBookingStatus: ctx.viewerBookingStatus ?? null,
  };

  if (full) {
    trip.meetingPoint = row.meeting_point;
    trip.driver.phone = row.driver_phone ?? null;
    trip.vehicle.plate = row.vehicle_plate;
  }
  if (level === 'admin') {
    trip.driver.email = row.driver_email;
  }
  return trip;
}
