# ADR 0004 — Réservation sans surréservation

- Date : 2026-12-08
- Statut : acceptée

## Contexte

Plusieurs demandes peuvent viser la dernière place d'un trajet, et le conducteur peut cliquer sur « Accepter » pour plusieurs d'entre elles en même temps (deux onglets, double clic, réseau lent). Une vérification « il reste une place ? » suivie d'une mise à jour séparée laisse passer deux acceptations.

## Décision

- Une **demande** (`REQUESTED`) ne prend pas de place. La place est prise à l'**acceptation**.
- Toute transition se fait dans **une seule transaction** qui :
  1. verrouille la ligne du trajet (`SELECT … FOR UPDATE`), puis la ligne de la réservation, toujours dans cet ordre pour éviter les interblocages ;
  2. vérifie la règle métier avec `planTransition` (fonction pure, testée seule) ;
  3. met à jour `seats_available` et le statut du trajet (Publié ⇄ Complet), le statut de la réservation, l'historique, l'audit et la notification.
- Filets de sécurité en base : `CHECK (seats_available >= 0)` et index unique partiel « une seule réservation active par (trajet, passager) ».

## Conséquences

- Deux acceptations simultanées sont exécutées l'une après l'autre ; la seconde voit 0 place et reçoit 409 « Ce trajet est complet. ».
- Preuve : le test d'intégration lance **20 acceptations simultanées** pour 1 place et vérifie qu'une seule réussit (`server/test/integration/sprint2.test.js`).
- Le verrou est court (quelques millisecondes) : aucun effet mesurable sur les performances à l'échelle d'un collège.
