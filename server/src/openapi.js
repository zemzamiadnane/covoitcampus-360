// Contrat de l'API (OpenAPI 3), servi sur /api/docs. Mis à jour à chaque sprint.

const error = { $ref: '#/components/schemas/Error' };
const errorResponse = (description) => ({ description, content: { 'application/json': { schema: error } } });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const secured = [{ bearerAuth: [] }];

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CovoitCampus 360 — API',
    version: '0.1.0',
    description: 'Plateforme de covoiturage collégiale. Sprint 1 : comptes, profil, véhicule, publication de trajets.',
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
        summary: 'Trajets à venir avec places libres (10 par page)',
        parameters: [{ name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } }],
        responses: { 200: { description: 'Page de trajets' } },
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
