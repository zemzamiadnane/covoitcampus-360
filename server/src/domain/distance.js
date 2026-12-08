// Calcul simplifié et documenté des distances (ADR 0002) : aucune API cartographique.

const EARTH_RADIUS_KM = 6371;
/** Facteur d'approximation entre la distance à vol d'oiseau et la distance routière. */
export const ROAD_FACTOR = 1.3;

const toRad = (deg) => (deg * Math.PI) / 180;

/** Distance à vol d'oiseau (formule de Haversine) entre deux points { lat, lng }, en km. */
export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Distance routière estimée, arrondie à 0,1 km. */
export function estimatedRoadKm(a, b, factor = ROAD_FACTOR) {
  return Math.round(haversineKm(a, b) * factor * 10) / 10;
}
