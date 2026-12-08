# ADR 0001 — Pile technique

- Date : 2026-12-07
- Statut : acceptée

## Contexte

Projet réalisé seul en 2 semaines. Il faut une pile maîtrisée, un seul langage si possible et des transactions fiables pour empêcher la surréservation.

## Décision

- React + Vite pour le client, Node.js 22 + Express 4 pour l'API, PostgreSQL 16 pour la base.
- SQL écrit à la main avec `pg` (pas d'ORM) pour contrôler les transactions et `SELECT … FOR UPDATE`.
- Migrations : petit exécuteur maison (`server/src/db/migrate.js`) qui applique les fichiers `.sql` dans l'ordre et les note dans `schema_migrations`.
- Tests : lanceur intégré `node:test` au lieu de Jest (aucune configuration, aucun transpileur) + Supertest.
- `bcryptjs` plutôt que `bcrypt` : pas de compilation native, identique sur Mac, Linux et Docker.
- Un seul véhicule par conducteur (contrainte `UNIQUE (owner_id)`), ce qui suffit au MVP.

## Conséquences

- Un seul langage (JavaScript) partout, moins de changements de contexte.
- Le SQL manuel demande plus de rigueur ; il est couvert par les tests d'intégration.
- Le cahier des charges mentionnait Jest et node-pg-migrate : ce changement est consigné ici.
