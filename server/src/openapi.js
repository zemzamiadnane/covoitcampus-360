// Contrat de l'API (OpenAPI 3), servi sur /api/docs. Mis à jour à chaque sprint.

const error = { $ref: '#/components/schemas/Error' };
const errorResponse = (description) => ({ description, content: { 'application/json': { schema: error } } });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const secured = [{ bearerAuth: [] }];
const periodParams = (withStatusAndPage) => [
  { name: 'from', in: 'query', description: 'AAAA-MM-JJ (date de départ, heure locale)', schema: { type: 'string', format: 'date' } },
  { name: 'to', in: 'query', description: 'AAAA-MM-JJ', schema: { type: 'string', format: 'date' } },
  ...(withStatusAndPage
    ? [
        { name: 'status', in: 'query', schema: { type: 'string', enum: ['PUBLISHED', 'FULL', 'CANCELLED', 'COMPLETED'] } },
        { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      ]
    : []),
];

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CovoitCampus 360 — API',
    version: '1.0.0',
    description: 'Plateforme de covoiturage collégiale. Version 1.0 : comptes, profil, véhicule, trajets ponctuels et récurrents, recherche, réservations, annulation, évaluations, signalements et modération, tableau de bord et export CSV.',
  },
  servers: [{ url: '/api' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          email: { type: 'string' },
          firstName: { type: 'string' },
          lastName: { type: 'string' },
          phone: { type: 'string', nullable: true },
          roles: { type: 'array', items: { type: 'string', enum: ['PASSENGER', 'DRIVER', 'ADMIN'] } },
          preferences: {
            type: 'object',
            properties: { nonSmoker: { type: 'boolean' }, luggage: { type: 'boolean' }, pets: { type: 'boolean' } },
          },
        },
      },
      Vehicle: {
        type: 'object',
        required: ['make', 'model', 'color', 'plate', 'seats'],
        properties: {
          make: { type: 'string', example: 'Toyota' },
          model: { type: 'string', example: 'Corolla' },
          color: { type: 'string', example: 'Gris' },
          plate: { type: 'string', example: 'ABC123' },
          seats: { type: 'integer', minimum: 1, maximum: 7 },
          smokingAllowed: { type: 'boolean' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: { token: { type: 'string' }, user: { $ref: '#/components/schemas/User' } },
      },
      TripInput: {
        type: 'object',
        required: ['originZoneId', 'destZoneId', 'departAt', 'seatsOffered', 'meetingPoint'],
        properties: {
          originZoneId: { type: 'integer' },
          destZoneId: { type: 'integer' },
          departAt: { type: 'string', format: 'date-time' },
          seatsOffered: { type: 'integer', minimum: 1, maximum: 7 },
          contribution: { type: 'number', minimum: 0, maximum: 50 },
          meetingPoint: { type: 'string', maxLength: 200 },
          notes: { type: 'string', maxLength: 500 },
        },
      },
      Trip: {
        type: 'object',
        description:
          'meetingPoint, driver.phone et vehicle.plate ne sont présents que pour le conducteur, un administrateur ou un passager dont la réservation est acceptée (F-08).',
        properties: {
          id: { type: 'integer' },
          status: { type: 'string', enum: ['PUBLISHED', 'FULL', 'CANCELLED', 'COMPLETED'] },
          departAt: { type: 'string', format: 'date-time' },
          origin: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } },
          destination: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } },
          seatsOffered: { type: 'integer' },
          seatsAvailable: { type: 'integer' },
          contribution: { type: 'number' },
          distanceKm: { type: 'number' },
          meetingPoint: { type: 'string' },
          driver: { type: 'object' },
          vehicle: { type: 'object' },
          viewerBookingStatus: { type: 'string', nullable: true },
        },
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          status: { type: 'string', enum: ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED', 'REFUSED', 'CANCELLED', 'NO_SHOW'] },
          lateCancellation: { type: 'boolean' },
          trip: { $ref: '#/components/schemas/Trip' },
          passenger: { type: 'object', description: 'Nom complet et téléphone seulement après acceptation' },
          history: {
            type: 'array',
            items: { type: 'object', properties: { from: { type: 'string', nullable: true }, to: { type: 'string' }, at: { type: 'string', format: 'date-time' }, actor: { type: 'string' } } },
          },
        },
      },
    },
  },
  paths: {
    '/auth/register': {
      post: {
        tags: ['Authentification'],
        summary: 'Créer un compte (passager, et conducteur si isDriver)',
        requestBody: json({
          type: 'object',
          required: ['email', 'password', 'firstName', 'lastName'],
          properties: {
            email: { type: 'string' },
            password: { type: 'string', minLength: 8 },
            firstName: { type: 'string' },
            lastName: { type: 'string' },
            phone: { type: 'string' },
            isDriver: { type: 'boolean' },
          },
        }),
        responses: {
          201: { description: 'Compte créé', ...json({ $ref: '#/components/schemas/AuthResponse' }) },
          400: errorResponse('Données invalides'),
          409: errorResponse('Courriel déjà utilisé'),
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Authentification'],
        summary: 'Se connecter',
        requestBody: json({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } }),
        responses: {
          200: { description: 'Connecté', ...json({ $ref: '#/components/schemas/AuthResponse' }) },
          401: errorResponse('Identifiants incorrects'),
          403: errorResponse('Compte suspendu'),
          429: errorResponse('Trop de tentatives (5 par 15 minutes)'),
        },
      },
    },
    '/zones': {
      get: { tags: ['Trajets'], summary: 'Lister les zones prédéfinies', responses: { 200: { description: 'Zones' } } },
    },
    '/me': {
      get: { tags: ['Profil'], security: secured, summary: 'Mon profil, mes rôles et mon véhicule', responses: { 200: { description: 'Profil' }, 401: errorResponse('Non connecté') } },
      put: {
        tags: ['Profil'],
        security: secured,
        summary: 'Modifier mon profil et mes préférences',
        responses: { 200: { description: 'Profil mis à jour' }, 400: errorResponse('Données invalides') },
      },
    },
    '/me/vehicle': {
      put: {
        tags: ['Profil'],
        security: secured,
        summary: 'Déclarer ou modifier mon véhicule (ajoute le rôle conducteur)',
        requestBody: json({ $ref: '#/components/schemas/Vehicle' }),
        responses: {
          200: { description: 'Véhicule enregistré' },
          400: errorResponse('Données invalides'),
          409: errorResponse('Places réduites sous celles d\'un trajet à venir'),
        },
      },
    },
    '/trips': {
      get: {
        tags: ['Trajets'],
        security: secured,
        summary: 'Rechercher des trajets futurs avec places libres (10 par page, départ le plus proche d\'abord)',
        parameters: [
          { name: 'originZoneId', in: 'query', schema: { type: 'integer' } },
          { name: 'destZoneId', in: 'query', schema: { type: 'integer' } },
          { name: 'date', in: 'query', description: 'AAAA-MM-JJ, heure locale du collège', schema: { type: 'string', format: 'date' } },
          { name: 'timeFrom', in: 'query', description: 'HH:MM', schema: { type: 'string', example: '07:00' } },
          { name: 'timeTo', in: 'query', description: 'HH:MM', schema: { type: 'string', example: '09:00' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
        ],
        responses: { 200: { description: 'Page de trajets' }, 400: errorResponse('Filtre invalide') },
      },
      post: {
        tags: ['Trajets'],
        security: secured,
        summary: 'Publier un trajet (conducteur)',
        requestBody: json({ $ref: '#/components/schemas/TripInput' }),
        responses: {
          201: { description: 'Trajet publié', ...json({ $ref: '#/components/schemas/Trip' }) },
          400: errorResponse('Données invalides ou règles non respectées'),
          403: errorResponse('Rôle conducteur requis'),
          409: errorResponse('Aucun véhicule déclaré'),
        },
      },
    },
    '/trips/mine': {
      get: { tags: ['Trajets'], security: secured, summary: 'Mes trajets publiés (conducteur)', responses: { 200: { description: 'Liste' }, 403: errorResponse('Rôle conducteur requis') } },
    },
    '/trips/{id}': {
      get: {
        tags: ['Trajets'],
        security: secured,
        summary: 'Détail d\'un trajet, filtré selon la matrice de confidentialité',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Trajet', ...json({ $ref: '#/components/schemas/Trip' }) }, 404: errorResponse('Introuvable') },
      },
    },
    '/trips/{id}/bookings': {
      post: {
        tags: ['Réservations'],
        security: secured,
        summary: 'Demander une place (la place est prise à l\'acceptation)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          201: { description: 'Demande créée (statut REQUESTED)', ...json({ $ref: '#/components/schemas/Booking' }) },
          404: errorResponse('Trajet introuvable'),
          409: errorResponse('Trajet complet, fermé, propre trajet ou demande déjà en cours'),
        },
      },
      get: {
        tags: ['Réservations'],
        security: secured,
        summary: 'Demandes reçues sur mon trajet (conducteur)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Liste des demandes' }, 404: errorResponse('Trajet introuvable ou pas le vôtre') },
      },
    },
    '/me/bookings': {
      get: { tags: ['Réservations'], security: secured, summary: 'Mes réservations et leur historique', responses: { 200: { description: 'Liste' } } },
    },
    '/bookings/{id}': {
      get: {
        tags: ['Réservations'],
        security: secured,
        summary: 'Détail d\'une réservation (passager, conducteur ou admin)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Réservation', ...json({ $ref: '#/components/schemas/Booking' }) }, 404: errorResponse('Introuvable') },
      },
    },
    '/bookings/{id}/{action}': {
      patch: {
        tags: ['Réservations'],
        security: secured,
        summary: 'Changer le statut d\'une réservation',
        description:
          'accept / refuse : conducteur, sur une demande. confirm : passager, au moins 2 h avant le départ. cancel : passager ou conducteur, avant le départ (libère la place). complete / no-show : conducteur, après le départ.',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'action', in: 'path', required: true, schema: { type: 'string', enum: ['accept', 'refuse', 'confirm', 'cancel', 'complete', 'no-show'] } },
        ],
        responses: {
          200: { description: 'Réservation mise à jour', ...json({ $ref: '#/components/schemas/Booking' }) },
          404: errorResponse('Réservation introuvable'),
          409: errorResponse('Transition interdite ou trajet complet'),
        },
      },
    },
    '/me/notifications': {
      get: { tags: ['Notifications'], security: secured, summary: 'Mes 30 dernières notifications', responses: { 200: { description: 'Liste' } } },
    },
    '/me/notifications/read': {
      post: { tags: ['Notifications'], security: secured, summary: 'Tout marquer comme lu', responses: { 204: { description: 'OK' } } },
    },
    '/trips/{id}/cancel': {
      patch: {
        tags: ['Trajets'],
        security: secured,
        summary: 'Annuler mon trajet : toutes les réservations actives sont annulées et les passagers notifiés',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Trajet annulé', ...json({ $ref: '#/components/schemas/Trip' }) },
          404: errorResponse('Trajet introuvable ou pas le vôtre'),
          409: errorResponse('Trajet déjà annulé ou déjà parti'),
        },
      },
    },
    '/trips/recurring': {
      post: {
        tags: ['Trajets'],
        security: secured,
        summary: 'Publier un trajet récurrent : un trajet par jour choisi, à la même heure locale, jusqu\'à la date de fin (60 jours au plus)',
        requestBody: json({
          type: 'object',
          required: ['originZoneId', 'destZoneId', 'seatsOffered', 'meetingPoint', 'daysOfWeek', 'departTime', 'untilDate'],
          properties: {
            originZoneId: { type: 'integer' },
            destZoneId: { type: 'integer' },
            daysOfWeek: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, description: '1 = lundi … 7 = dimanche' },
            departTime: { type: 'string', example: '07:30' },
            untilDate: { type: 'string', format: 'date' },
            seatsOffered: { type: 'integer', minimum: 1, maximum: 7 },
            contribution: { type: 'number' },
            meetingPoint: { type: 'string' },
            notes: { type: 'string' },
          },
        }),
        responses: {
          201: { description: '{ scheduleId, count, firstTripId }' },
          400: errorResponse('Récurrence ou trajet invalide'),
          403: errorResponse('Rôle conducteur requis'),
        },
      },
    },
    '/bookings/{id}/rating': {
      post: {
        tags: ['Évaluations et signalements'],
        security: secured,
        summary: 'Évaluer l\'autre personne d\'une réservation effectuée (une seule fois)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: json({ type: 'object', required: ['score'], properties: { score: { type: 'integer', minimum: 1, maximum: 5 }, comment: { type: 'string', maxLength: 500 } } }),
        responses: {
          201: { description: 'Réservation avec myRating', ...json({ $ref: '#/components/schemas/Booking' }) },
          404: errorResponse('Réservation introuvable ou vous n\'y participez pas'),
          409: errorResponse('Trajet pas encore effectué, ou déjà évalué'),
        },
      },
    },
    '/bookings/{id}/report': {
      post: {
        tags: ['Évaluations et signalements'],
        security: secured,
        summary: 'Signaler l\'autre personne d\'une réservation acceptée',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: json({ type: 'object', required: ['reason'], properties: { reason: { type: 'string', minLength: 10, maxLength: 500 } } }),
        responses: { 201: { description: 'Signalement ouvert' }, 404: errorResponse('Introuvable'), 409: errorResponse('Déjà signalé ou réservation non acceptée') },
      },
    },
    '/users/{id}/ratings': {
      get: {
        tags: ['Évaluations et signalements'],
        security: secured,
        summary: 'Note moyenne, nombre d\'évaluations et 5 derniers commentaires reçus',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Résumé' } },
      },
    },
    '/admin/reports': {
      get: {
        tags: ['Administration'],
        security: secured,
        summary: 'Signalements (ouverts d\'abord)',
        parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['OPEN', 'RESOLVED', 'DISMISSED'] } }],
        responses: { 200: { description: 'Liste' }, 403: errorResponse('Rôle administrateur requis') },
      },
    },
    '/admin/reports/{id}/{action}': {
      patch: {
        tags: ['Administration'],
        security: secured,
        summary: 'Classer le signalement (dismiss) ou suspendre le compte visé (suspend)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'action', in: 'path', required: true, schema: { type: 'string', enum: ['dismiss', 'suspend'] } },
        ],
        responses: { 200: { description: 'Signalement traité' }, 409: errorResponse('Déjà traité, ou compte administrateur') },
      },
    },
    '/admin/users/{id}/reactivate': {
      patch: {
        tags: ['Administration'],
        security: secured,
        summary: 'Réactiver un compte suspendu',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Compte réactivé' }, 404: errorResponse('Aucun compte suspendu avec cet identifiant') },
      },
    },
    '/admin/dashboard': {
      get: {
        tags: ['Administration'],
        security: secured,
        summary: 'Indicateurs d\'usage et d\'impact sur une période (par défaut : 30 jours avant et après aujourd\'hui)',
        description:
          'Taux de remplissage = places réservées ÷ places offertes (trajets non annulés). Taux d\'annulation = réservations annulées ÷ réservations créées. Km partagés = somme des distances des réservations effectuées. CO2 évité = km partagés × 0,192 kg.',
        parameters: periodParams(false),
        responses: { 200: { description: 'Indicateurs, série quotidienne et trajets les plus fréquents' }, 403: errorResponse('Rôle administrateur requis') },
      },
    },
    '/admin/trips': {
      get: {
        tags: ['Administration'],
        security: secured,
        summary: 'Liste filtrée des trajets (20 par page)',
        parameters: periodParams(true),
        responses: { 200: { description: 'Page de trajets' }, 403: errorResponse('Rôle administrateur requis') },
      },
    },
    '/admin/trips.csv': {
      get: {
        tags: ['Administration'],
        security: secured,
        summary: 'Export CSV de la liste filtrée (séparateur « ; », UTF-8 avec BOM, pour Excel en français)',
        parameters: periodParams(false).concat([{ name: 'status', in: 'query', schema: { type: 'string', enum: ['PUBLISHED', 'FULL', 'CANCELLED', 'COMPLETED'] } }]),
        responses: { 200: { description: 'Fichier CSV', content: { 'text/csv': {} } }, 403: errorResponse('Rôle administrateur requis') },
      },
    },
    '/admin/audit': {
      get: {
        tags: ['Administration'],
        security: secured,
        summary: 'Journal d\'audit (administrateur)',
        parameters: [{ name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } }],
        responses: { 200: { description: 'Page d\'événements' }, 403: errorResponse('Rôle administrateur requis') },
      },
    },
  },
};
