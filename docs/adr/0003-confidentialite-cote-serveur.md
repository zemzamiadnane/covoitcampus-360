# ADR 0003 — Confidentialité appliquée par un sérialiseur unique

- Date : 2026-12-07
- Statut : acceptée

## Contexte

F-08 exige que le téléphone et le point de rencontre ne soient visibles qu'après acceptation d'une réservation. Masquer ces champs dans l'interface ne suffit pas : l'API les renverrait quand même.

## Décision

Tout trajet renvoyé par l'API passe par `serializeTrip` (`server/src/domain/privacy.js`), qui applique la matrice des champs visibles selon le niveau d'accès : propriétaire, administrateur, passager accepté ou public. Les champs non autorisés ne sont pas mis à `null` : ils sont absents de la réponse.

## Conséquences

- Une seule fonction à tester (tests unitaires) et à vérifier (tests d'intégration négatifs).
- Toute nouvelle route qui renvoie un trajet doit utiliser ce sérialiseur ; c'est une règle de revue.
