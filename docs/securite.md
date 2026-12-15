# Sécurité et confidentialité — CovoitCampus 360

Chaque menace retenue a une mesure dans le code et au moins un test automatique qui la vérifie.

| Menace | Mesure | Où | Test |
| --- | --- | --- | --- |
| Vol de mots de passe en base | Hachage bcrypt, coût 12 ; le hash n'est jamais renvoyé | `authService.js`, `userService.js` | `security.test.js` : « aucun hash de mot de passe dans les réponses » |
| Force brute sur la connexion | 5 échecs par 15 minutes et par adresse IP, puis 429 | `routes/index.js` | `sprint1.test.js` : « la 6e tentative échouée… » |
| Énumération des comptes | Même message et même coût de calcul (hash factice) que le compte existe ou non | `authService.js` | `sprint1.test.js` : « 401 sans révéler si le compte existe » |
| Jeton falsifié (alg: none, autre secret, expiré) | Signature HS256 imposée, durée 1 h | `middleware/auth.js` | `security.test.js` : « Jetons falsifiés » |
| Élévation de privilèges | Rôles et suspension relus en base à chaque requête ; contrôle par rôle sur chaque route | `middleware/auth.js`, `routes/index.js` | `security.test.js` : « un rôle ADMIN ajouté dans un jeton valide est ignoré » |
| Accès aux données d'un autre (IDOR) | Vérification du propriétaire dans chaque service ; 404 pour ne pas révéler l'existence | `bookingService.js`, `tripService.js` | `sprint2.test.js` : « un tiers ne peut ni lire ni modifier la réservation » |
| Fuite de coordonnées | Sérialiseur unique qui applique la matrice des champs visibles | `domain/privacy.js` (ADR 0003) | `privacy.test.js`, `sprint2.test.js` |
| Injection SQL | Requêtes paramétrées uniquement ; validation Zod de chaque entrée | `services/*.js`, `schemas.js` | `security.test.js` : « une injection SQL dans un filtre est rejetée » |
| XSS | React échappe tout texte affiché ; API en JSON ; en-tête CSP par Helmet | `app.js` | `security.test.js` : « du HTML dans une note est stocké tel quel et renvoyé en JSON » |
| Affectation de masse | Les schémas Zod retirent les champs non prévus | `schemas.js` | `security.test.js` : « impossible de se donner un rôle via le profil » |
| Injection de formule dans le CSV | Cellules commençant par = + - @ préfixées d'une apostrophe | `domain/csv.js` | `sprint3Rules.test.js` |
| Déni de service par requête géante | Corps JSON limité à 100 ko, réponse 413 propre | `app.js`, `errorHandler.js` | `security.test.js` : « un corps de plus de 100 ko est refusé » |
| Fuite d'informations techniques | Erreurs sans trace de pile ; en-tête `X-Powered-By` retiré ; identifiant de requête pour le support | `errorHandler.js`, `app.js` | `security.test.js` : « en-têtes de sécurité présents » |
| Mise en cache de données personnelles | `Cache-Control: no-store` sur toute l'API | `app.js` | `security.test.js` |
| Secret faible en production | L'API refuse de démarrer si `JWT_SECRET` fait moins de 32 caractères | `config.js` | Démarrage Docker de la CI |
| Secrets dans le dépôt | `.env` ignoré par Git ; seuls les `.env.example` sont versionnés | `.gitignore` | Revue à chaque commit |
| Surréservation | Transaction + verrou de ligne + contrainte CHECK | `bookingService.js` (ADR 0004) | `sprint2.test.js` : 20 acceptations simultanées |
| Comportement abusif d'un membre | Signalement par l'autre participant d'une réservation ; suspension par l'admin, effective immédiatement ; trajets du conducteur suspendu retirés de la recherche | `reportService.js`, `tripService.js` | `sprint5.test.js` : « suspendre bloque immédiatement le compte visé » |
| Faux avis | Évaluation seulement par un participant d'une réservation effectuée, une fois par trajet et par personne | `ratingService.js`, contrainte UNIQUE | `sprint5.test.js` : « Évaluations » |
| Traçabilité des actions sensibles | Journal d'audit en base, consultable par l'administrateur | `auditService.js` | `sprint1.test.js`, `sprint2.test.js`, `sprint3.test.js` |

## Limites connues (hors périmètre du MVP)

- Aucune vérification officielle du permis ou de l'assurance : simple déclaration.
- Pas de renouvellement automatique du jeton : l'utilisateur se reconnecte après 1 h.
- La limite de tentatives est gardée en mémoire : elle repart à zéro au redémarrage de l'API.
- L'application n'est pas exposée sur Internet ; un déploiement réel exigerait HTTPS devant nginx.
