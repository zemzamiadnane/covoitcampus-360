# CovoitCampus 360

Plateforme web de covoiturage pour la communauté collégiale : publier un trajet, trouver un départ, réserver une place, avec des coordonnées protégées jusqu'à l'acceptation.

Projet intégrateur 1 (420-6A2-UC) · Réalisation : Adnane Zemzami · Enseignante : Ilham Bouraoui

**État actuel : sprint 1** — comptes et rôles, profil et préférences, véhicule, publication et consultation de trajets, matrice de confidentialité, journal d'audit.

## Pile technique

| Couche | Technologie |
| --- | --- |
| Client | React 18 + Vite + React Router, servi par nginx |
| API | Node.js 20 + Express 4, validation Zod, JWT + bcrypt, logs pino |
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

## Scénario de validation du sprint 1 (environ 3 minutes)

1. Se connecter avec Sarah : la liste des trajets s'affiche ; dans le détail, ni téléphone ni point de rencontre.
2. Se déconnecter, s'inscrire avec un nouveau compte en cochant « conducteur ».
3. Dans le profil, déclarer un véhicule de 3 places.
4. Publier un trajet avec origine = destination : le formulaire affiche l'erreur sous le champ.
5. Corriger et publier : la page du trajet affiche le point de rencontre (vous êtes le conducteur).
6. Se connecter avec Julie : l'onglet Audit montre l'inscription, le véhicule, le rôle ajouté et le trajet publié.

## Développement sans Docker pour l'API et le client

```bash
docker compose up -d db                       # seulement la base, port 5433
cd server && cp .env.example .env && npm install
npm run migrate && npm run seed && npm run dev # API sur http://localhost:4000
cd ../client && npm install && npm run dev     # client sur http://localhost:5173
```

## Tests

```bash
cd server
npm run lint
npm run test:unit                      # aucune base nécessaire
```

Les tests d'intégration **vident** la base visée : utilisez une base dédiée.

```bash
docker compose exec db createdb -U covoit covoit_test
NODE_ENV=test JWT_SECRET=test \
DATABASE_URL=postgres://covoit:<mot-de-passe>@localhost:5433/covoit_test \
npm run test:integration
```

La CI (GitHub Actions) exécute lint, tests unitaires, tests d'intégration et build du client à chaque Pull Request.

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
docs/adr/               Décisions d'architecture
docs/journal-de-bord.md Daily Scrum et rétrospectives
```

## Sécurité

- Mots de passe hachés avec bcrypt (coût 12), jamais renvoyés par l'API.
- JWT signé (1 h) ; rôles et suspension relus en base à chaque requête.
- Limite de 5 échecs de connexion par 15 minutes et par adresse IP (réponse 429).
- Validation Zod de toutes les entrées ; erreurs sans trace de pile, avec identifiant de requête.
- Téléphone, plaque et point de rencontre filtrés côté serveur (`server/src/domain/privacy.js`).
- Aucun secret dans le dépôt : `.env` est ignoré par Git, seuls les `.env.example` sont versionnés.

## Dépendances et licences

Toutes les dépendances sont des paquets npm open source (licence MIT ou ISC) listés dans `server/package.json` et `client/package.json`. Aucun service tiers ni jeu de données externe n'est utilisé ; les zones et les comptes sont fictifs.
