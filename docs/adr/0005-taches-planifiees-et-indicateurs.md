# ADR 0005 — Tâches planifiées et calcul des indicateurs

- Date : 2026-12-14
- Statut : acceptée

## Contexte

Deux règles dépendent du temps qui passe, pas d'une action d'un utilisateur : le rappel 1 h avant le départ (F-10) et le passage d'une réservation confirmée à « Effectuée » après le trajet (F-05). Sans ce dernier, les km partagés et le CO2 évité du tableau de bord resteraient à zéro.

## Décision

- Un `setInterval` de 5 minutes dans `server/src/index.js` appelle `runScheduledJobs()` (`server/src/services/schedulerService.js`). Pas de dépendance `node-cron` : une seule fréquence suffit.
- **Rappels** : une notification `DEPARTURE_REMINDER` par réservation acceptée ou confirmée dont le départ est dans l'heure ; un `NOT EXISTS` empêche les doublons.
- **Fin de trajet** : 2 h après le départ, le trajet passe à « Terminé » et ses réservations confirmées à « Effectuée » (transition « système », `actor_id` nul dans l'historique et l'audit). Une réservation seulement acceptée, jamais confirmée, n'est pas comptée comme effectuée.
- Les tâches sont **idempotentes** et verrouillent les trajets avec `FOR UPDATE SKIP LOCKED`.
- Les **indicateurs** sont calculés en SQL sur la période demandée (date de départ en heure locale), puis mis en forme par `computeIndicators` (fonction pure, testée seule). Formules : section 7 du cahier des charges.

## Conséquences

- Les tests appellent `runScheduledJobs()` directement : aucun délai à attendre.
- Si l'API est arrêtée, les tâches reprennent à son redémarrage (les conditions sont recalculées à chaque passage).
- Un jeu de données connu (10 trajets, 40 places, 30 réservées, 3 annulations) vérifie les chiffres du tableau de bord dans `server/test/integration/sprint3.test.js`.
