# Plan et rapport de tests — CovoitCampus 360

Tous les tests automatiques sont lancés par la CI GitHub Actions à chaque envoi sur `main` ; une version n'est livrée que si les trois jobs sont verts.

## Niveaux de test

| Niveau | Outil | Fichiers | Ce qui est vérifié |
| --- | --- | --- | --- |
| Unitaires | `node:test` | `server/test/unit/` | Règles métier pures : distance, règles de publication, machine à états des réservations, confidentialité, indicateurs, CSV, dates récurrentes, évaluations |
| Intégration API + BD | `node:test` + Supertest + PostgreSQL | `server/test/integration/sprint1.test.js` à `sprint5.test.js` | Chaque route : cas nominal, données invalides, accès interdit, transitions de statut |
| Sécurité (négatifs) | `node:test` + Supertest | `server/test/integration/security.test.js` | Jetons falsifiés, élévation de rôle, compte suspendu, injection SQL, HTML, corps trop gros, fuites de données, en-têtes |
| Concurrence | Supertest (20 requêtes simultanées) | `sprint2.test.js` | Aucune surréservation de la dernière place |
| Performance | autocannon | `server/test/perf/search.perf.js` | 1 000 trajets, 10 connexions, 99e centile sous 2 s |
| Bout en bout | Playwright (Chromium) | `e2e/tests/parcours-complet.spec.js` | Parcours complet dans un vrai navigateur, contre l'application lancée par Docker Compose |
| Acceptation | Démonstration guidée | README, section « Scénario de démonstration » | Les 6 scénarios du mandat |

## Traçabilité : scénarios d'acceptation du mandat → tests

| # | Scénario du mandat | Preuve automatique |
| --- | --- | --- |
| 1 | Un passager trouve un trajet, réserve, le retrouve dans « Mes réservations » et ne voit aucune réservation d'un autre | `sprint2.test.js` : « Cycle de vie complet », « un tiers ne peut ni lire ni modifier la réservation (404) » ; E2E : étapes 3 à 6 |
| 2 | Deux passagers visent la dernière place : une seule réservation acceptée, message clair pour l'autre | `sprint2.test.js` : « 20 acceptations simultanées pour la dernière place : une seule réussit » |
| 3 | Le conducteur accepte puis annule le trajet : passager notifié, réservation annulée, historique complet | `sprint3.test.js` : « Annulation d'un trajet par le conducteur » ; E2E : dernière étape (notification dans la cloche) |
| 4 | Le téléphone du conducteur n'est pas renvoyé avant acceptation ; un accès direct à l'API est refusé | `privacy.test.js` (unitaire), `sprint1.test.js` et `sprint2.test.js` (« aucune coordonnée ne circule »), E2E étape 3 |
| 5 | Le tableau de bord affiche des chiffres identiques aux calculs faits à la main | `sprint3.test.js` : « les 5 indicateurs correspondent aux calculs faits à la main » (75 %, 9,09 %, 210 km, 40,32 kg) |
| 6 | Installation sur une machine vierge à partir du README, sans secret dans le dépôt | Job CI « bout en bout » : `docker compose up` sur une machine GitHub neuve, avec un `.env` créé à partir de `.env.example` |

## Fonctions SHOULD et COULD → tests

| Story | Preuve |
| --- | --- |
| US-08 Trajets récurrents | `sprint5Rules.test.js` (dates, limite de 60 jours) ; `sprint5.test.js` : jours et heure locale de chaque trajet créé, trajets réservables, refus des récurrences invalides |
| US-09 Évaluations | `sprint5.test.js` : seulement après un trajet effectué, une seule fois, par les participants, moyenne affichée sur les trajets |
| US-10 Signalements et modération | `sprint5.test.js` : création, doublon refusé, liste réservée à l'admin, classement, suspension immédiate, réactivation, trajets d'un conducteur suspendu retirés de la recherche, audit |
| US-16 Notifications | `sprint2.test.js`, `sprint3.test.js` (annulation, rappel sans doublon), `sprint5.test.js` (décision de modération) ; E2E : cloche |

## Exigences non fonctionnelles → tests

| Exigence | Preuve |
| --- | --- |
| NF-01 Sécurité | `security.test.js` ; algorithme JWT imposé ; rôles relus en base ; limite de 5 tentatives (`sprint1.test.js`) |
| NF-03 Performance | `search.perf.js`, résultats affichés dans le résumé du job CI « server » |
| NF-04 Fiabilité | Test de concurrence ; contraintes CHECK et UNIQUE en base |
| NF-06 Testabilité | 3 jobs CI ; plus de 130 cas de test automatisés |
| NF-07 Déploiement | Job « bout en bout » : l'image Docker livrée est celle qui est testée |

## Lancer les tests sur sa machine

```bash
# Unitaires (aucune base nécessaire)
cd server && npm install && npm run test:unit

# Intégration, sécurité et performance : base de test jetable
docker compose exec db createdb -U covoit covoit_test
export NODE_ENV=test JWT_SECRET=test DATABASE_URL=postgres://covoit:<mot-de-passe>@localhost:5433/covoit_test
npm run test:integration
npm run test:perf

# Bout en bout : l'application doit tourner (docker compose up)
cd ../e2e && npm install && npx playwright install chromium && npx playwright test
```

## Rapport

Le résultat de chaque exécution est consultable dans l'onglet **Actions** du dépôt. Le tableau de performance apparaît dans le **résumé** du job « server ». En cas d'échec du test de bout en bout, le rapport Playwright (captures et traces) est joint à l'exécution.
