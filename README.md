# CovoitCampus 360

[![CI](https://github.com/zemzamiadnane/covoitcampus-360/actions/workflows/ci.yml/badge.svg)](https://github.com/zemzamiadnane/covoitcampus-360/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.0.0-2f6f4f)
![Node](https://img.shields.io/badge/node-22-339933)
![Licence](https://img.shields.io/badge/licence-MIT-blue)

*[English version](README.en.md)*

Plateforme web de covoiturage pour la communauté collégiale : publier un trajet, trouver un départ, réserver une place, avec des coordonnées protégées jusqu'à l'acceptation.

Projet intégrateur 1 (420-6A2-UC) · Réalisation : Adnane Zemzami · Enseignante : Ilham Bouraoui

**Version 1.0.0** — toutes les fonctions MUST et SHOULD du cahier des charges, et la fonction COULD de modération : comptes et rôles, véhicule, trajets ponctuels et **récurrents**, recherche, réservations sans surréservation, annulations, notifications et rappels, **évaluations**, **signalements et suspension de comptes**, tableau de bord avec CO2 évité, export CSV, journal d'audit. Vérifiée par plus de 130 tests automatiques, un test de bout en bout et une mesure de performance (`docs/plan-de-tests.md`).

## Captures d'écran

| Recherche de trajets | Détail d'un trajet (vue passager) |
| --- | --- |
| ![Recherche de trajets](docs/captures/01-recherche.png) | ![Détail d'un trajet, coordonnées cachées avant l'acceptation](docs/captures/02-detail-trajet-passager.png) |
| **Mes réservations et évaluation** | **Publier un trajet récurrent** |
| ![Mes réservations avec le formulaire d'évaluation](docs/captures/03-mes-reservations.png) | ![Formulaire de publication avec l'option trajet récurrent](docs/captures/04-publier-recurrent.png) |
| **Détail d'un trajet (vue conducteur)** | **Tableau de bord administrateur** |
| ![Détail d'un trajet vu par son conducteur](docs/captures/05-detail-trajet-conducteur.png) | ![Tableau de bord avec les indicateurs et le CO2 évité](docs/captures/06-tableau-de-bord.png) |

## Points techniques clés

- **Aucune surréservation** : la place est prise à l'acceptation, dans une transaction qui verrouille la ligne du trajet (`SELECT … FOR UPDATE`). Un test lance 20 acceptations simultanées pour la dernière place : une seule réussit.
- **Confidentialité par conception** : une seule fonction (`serializeTrip`) décide des champs visibles selon le rôle ; téléphone, plaque et point de rencontre restent cachés jusqu'à l'acceptation.
- **Machine à états** des réservations (7 statuts), écrite en module pur et testée sans base de données.
- **Fuseaux horaires** : dates en UTC, filtres et trajets récurrents calculés en heure locale (`America/Toronto`), y compris au changement d'heure.
- **Qualité** : 137 tests automatisés, un parcours de bout en bout Playwright, une mesure de performance (99e centile de 56 ms sur 1 000 trajets) et une CI GitHub Actions en trois jobs.

## Pile technique

| Couche | Technologie |
| --- | --- |
| Client | React 18 + Vite + React Router, servi par nginx |
| API | Node.js 22 + Express 4, validation Zod, JWT + bcrypt, logs pino |
| Base de données | PostgreSQL 16, migrations SQL versionnées |
| Tests | `node:test` (unitaires) + Supertest (intégration API + BD) |
| Livraison | Docker Compose, GitHub Actions |

## Lancer le projet (Docker)

Prérequis : Docker Desktop.

1. Cloner le dépôt et ouvrir un terminal à la racine.
2. Copier la configuration : `cp .env.example .env`
3. Dans `.env`, remplacer `POSTGRES_PASSWORD` et `JWT_SECRET` (ex. `openssl rand -hex 32`).
4. Lancer : `docker compose up --build`
5. Ouvrir <http://localhost:8080> (application) et <http://localhost:4000/api/docs> (documentation de l'API).

Au premier démarrage, l'API applique les migrations et crée les données de démonstration.
Pour repartir d'une base vide : `docker compose down -v` puis `docker compose up --build`.

## Comptes de démonstration

Mot de passe pour tous : `Demo1234!` (données entièrement fictives).

| Courriel | Rôles | Utilité pour la démo |
| --- | --- | --- |
| `julie.admin@covoit.test` | Administratrice, passagère | Journal d'audit |
| `marc.conducteur@covoit.test` | Conducteur, passager | 3 trajets publiés, Toyota 3 places |
| `nadia.conductrice@covoit.test` | Conductrice, passagère | 2 trajets publiés, Honda 4 places |
| `sarah.passagere@covoit.test` | Passagère | Voit les trajets sans les coordonnées |
| `karim.passager@covoit.test` | Passager | Peut déclarer un véhicule et devenir conducteur |

## Scénario de démonstration (environ 5 minutes)

**Sprint 1 — publier un trajet**

1. S'inscrire en cochant « conducteur », déclarer un véhicule de 3 places dans le profil.
2. Publier un trajet avec origine = destination : l'erreur s'affiche sous le champ. Corriger et publier.

**Sprint 2 — trouver et réserver**

3. Se connecter avec Sarah. Rechercher « Secteur Nord → Campus » : les trajets de Marc s'affichent.
4. Ouvrir un trajet : ni téléphone ni point de rencontre. Cliquer sur « Demander une place ».
5. Se connecter avec Marc, ouvrir ce trajet : la demande de « Sarah R. » apparaît. Cliquer sur « Accepter » : le nombre de places baisse et le téléphone de Sarah devient visible.
6. Revenir avec Sarah, ouvrir « Mes réservations » : statut « Acceptée », point de rencontre et téléphone du conducteur visibles. Confirmer, puis annuler : la place est libérée et l'historique montre chaque étape.
7. Se connecter avec Julie : l'onglet Audit liste chaque transition.

**Sprint 3 — annuler, mesurer, exporter**

8. Avec Marc, ouvrir un de ses trajets à venir ayant une demande, puis « Annuler ce trajet » : le passager reçoit une notification (cloche en haut à droite).
9. Avec Julie, ouvrir « Tableau de bord » : 5 indicateurs calculés sur les données de démonstration (dont les trajets des deux dernières semaines), places réservées par jour et trajets les plus fréquents.
10. Filtrer la liste par statut « Terminé », puis « Exporter en CSV » : le fichier s'ouvre directement dans Excel (séparateur « ; », accents conservés).

**Sprint 5 — récurrence, évaluations, modération**

11. Avec Marc, « Publier », cocher « Trajet récurrent », choisir lundi à vendredi jusqu'à dans 4 semaines : une vingtaine de trajets sont créés d'un coup (« Mes trajets »).
12. Avec Sarah, « Mes réservations » : le trajet d'hier avec Marc propose « Évaluer Marc ». Donner 5 étoiles ; la note moyenne de Marc apparaît sur ses trajets.
13. Avec Julie, « Signalements » : le signalement de Marc contre Karim (annulations répétées) est ouvert. « Suspendre le compte », puis essayer de se connecter avec Karim : refusé. « Réactiver le compte » pour revenir en arrière.

**Preuve d'absence de surréservation** : `npm run test:integration` dans `server/` (test « 20 acceptations simultanées pour la dernière place : une seule réussit »). Voir aussi `docs/adr/0004-reservation-sans-surreservation.md`.

**Preuve des indicateurs** : le test « les 5 indicateurs correspondent aux calculs faits à la main » (`server/test/integration/sprint3.test.js`) utilise 10 trajets, 40 places offertes, 30 réservées et 3 annulations : remplissage 75 %, annulation 9,09 %, 210 km partagés, 40,32 kg de CO2 évité.

## Développement sans Docker pour l'API et le client

```bash
docker compose up -d db                       # seulement la base, port 5433
cd server && cp .env.example .env && npm install
npm run migrate && npm run seed && npm run dev # API sur http://localhost:4000
cd ../client && npm install && npm run dev     # client sur http://localhost:5173
```

## Tests

Plan complet, traçabilité avec les scénarios du mandat et commandes : `docs/plan-de-tests.md`.

```bash
cd server
npm run lint
npm run test:unit                      # aucune base nécessaire
```

Les tests d'intégration et de performance **vident** la base visée : utilisez une base dédiée.

```bash
docker compose exec db createdb -U covoit covoit_test
export NODE_ENV=test JWT_SECRET=test DATABASE_URL=postgres://covoit:<mot-de-passe>@localhost:5433/covoit_test
npm run test:integration               # API + PostgreSQL, sécurité, concurrence
npm run test:perf                      # 1 000 trajets, 99e centile < 2 s
```

Test de bout en bout (l'application doit tourner avec `docker compose up`) :

```bash
cd e2e && npm install && npx playwright install chromium && npx playwright test
```

La CI GitHub Actions exécute trois jobs à chaque envoi : **server** (lint, unitaires, intégration, performance), **client** (build) et **bout en bout** (Docker Compose + Playwright).

## Structure

```text
client/                 Application React
  src/pages/            Une page par écran
  src/components.jsx    Navigation, champs accessibles, cartes de trajet
server/
  src/domain/           Règles métier pures (distance, règles de trajet, machine à états, confidentialité)
  src/services/         Cas d'utilisation avec accès à la base
  src/routes/           Routes REST, rôles et validation
  src/db/migrations/    Schéma SQL versionné
  test/unit/            Tests sans base de données
  test/integration/     Tests API + PostgreSQL
e2e/                    Test de bout en bout (Playwright)
docs/adr/               Décisions d'architecture
docs/plan-de-tests.md   Plan de tests et traçabilité
docs/securite.md        Menaces, mesures et tests associés
docs/guide-utilisateur.md Guide d'utilisation par rôle
docs/journal-de-bord.md Daily Scrum et rétrospectives
```

## Sécurité

Le détail des menaces, des mesures et des tests est dans `docs/securite.md`. En résumé :

- Mots de passe hachés avec bcrypt (coût 12), jamais renvoyés par l'API.
- JWT signé en HS256 imposé (1 h) ; rôles et suspension relus en base à chaque requête ; l'API refuse de démarrer en production avec un secret de moins de 32 caractères.
- Limite de 5 échecs de connexion par 15 minutes et par adresse IP (réponse 429).
- Validation Zod de toutes les entrées ; erreurs sans trace de pile, avec identifiant de requête.
- Téléphone, plaque et point de rencontre filtrés côté serveur (`server/src/domain/privacy.js`).
- Aucun secret dans le dépôt : `.env` est ignoré par Git, seuls les `.env.example` sont versionnés.

## Dépendances

Toutes les dépendances sont des paquets npm open source (licence MIT ou ISC) listés dans `server/package.json` et `client/package.json`. Aucun service tiers ni jeu de données externe n'est utilisé ; les zones et les comptes sont fictifs.

## Licence

Ce projet est distribué sous licence MIT : voir le fichier [LICENSE](LICENSE).

## Auteur

**Adnane Zemzami** — finissant au DEC en techniques de l'informatique.
