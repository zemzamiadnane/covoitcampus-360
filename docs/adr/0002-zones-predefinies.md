# ADR 0002 — Zones prédéfinies et distance simplifiée

- Date : 2026-12-07
- Statut : acceptée

## Contexte

Une recherche géographique réelle (adresses, API cartographique, PostGIS) est risquée dans le temps disponible et exposerait des positions réelles, interdites dans les données de démonstration.

## Décision

- Les lieux sont 15 zones prédéfinies (table `zones`) avec des coordonnées de centre fictives.
- La distance d'un trajet = distance de Haversine entre les centres × 1,3 (approximation routière), arrondie à 0,1 km. Elle est calculée une fois à la publication et stockée dans `trips.distance_km`.
- Le CO2 évité utilisera 0,192 kg par passager-km, réglable par la variable `CO2_KG_PER_PASSENGER_KM`.

## Conséquences

- Recherche simple et rapide (index sur origine, destination, date).
- Précision limitée, acceptable pour des indicateurs d'impact indicatifs.
- Une carte Leaflet pourra être ajoutée plus tard comme innovation sans changer le modèle.
