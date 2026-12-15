// Indicateurs d'usage et d'impact (F-09, US-07). Formules du cahier des charges, section 7 :
// - taux de remplissage = places réservées (acceptées, confirmées, effectuées) ÷ places offertes (trajets non annulés)
// - taux d'annulation   = réservations annulées ÷ réservations créées
// - km partagés         = somme des distances des réservations effectuées (un passager-km par km)
// - CO2 évité (kg)      = km partagés × facteur d'émission (0,192 kg par passager-km par défaut)

const ratio = (part, whole) => (whole > 0 ? part / whole : 0);
const round = (n, digits) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * @param counts comptes bruts calculés en SQL
 * @param co2KgPerPassengerKm facteur d'émission
 */
export function computeIndicators(counts, co2KgPerPassengerKm) {
  const sharedKm = round(counts.sharedKm, 1);
  return {
    tripsPublished: counts.tripsTotal,
    tripsCancelled: counts.tripsCancelled,
    seatsOffered: counts.seatsOffered,
    seatsBooked: counts.seatsBooked,
    fillRate: round(ratio(counts.seatsBooked, counts.seatsOffered), 4),
    bookingsTotal: counts.bookingsTotal,
    bookingsCancelled: counts.bookingsCancelled,
    lateCancellations: counts.lateCancellations,
    cancellationRate: round(ratio(counts.bookingsCancelled, counts.bookingsTotal), 4),
    sharedKm,
    co2SavedKg: round(sharedKm * co2KgPerPassengerKm, 2),
    co2KgPerPassengerKm,
  };
}
