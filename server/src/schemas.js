// Schémas de validation des entrées (Zod). Messages en français.
import { z } from 'zod';

const text = (label, min, max) =>
  z
    .string({ required_error: `${label} est obligatoire.`, invalid_type_error: `${label} doit être un texte.` })
    .trim()
    .min(min, `${label} doit contenir au moins ${min} caractère(s).`)
    .max(max, `${label} doit contenir au plus ${max} caractères.`);

const id = (label) =>
  z.coerce
    .number({ invalid_type_error: `${label} est invalide.` })
    .int(`${label} est invalide.`)
    .positive(`${label} est invalide.`);

const email = z
  .string({ required_error: 'Le courriel est obligatoire.' })
  .trim()
  .toLowerCase()
  .email('Courriel invalide.')
  .max(120, 'Courriel trop long.');

const phone = z
  .string()
  .trim()
  .regex(/^[0-9 +().-]{7,20}$/, 'Numéro de téléphone invalide.');

export const registerSchema = z.object({
  email,
  password: z
    .string({ required_error: 'Le mot de passe est obligatoire.' })
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
    .max(72, 'Le mot de passe doit contenir au plus 72 caractères.')
    .regex(/[A-Za-z]/, 'Le mot de passe doit contenir au moins une lettre.')
    .regex(/[0-9]/, 'Le mot de passe doit contenir au moins un chiffre.'),
  firstName: text('Le prénom', 1, 50),
  lastName: text('Le nom', 1, 50),
  phone: phone.optional(),
  isDriver: z.boolean().default(false),
});

export const loginSchema = z.object({
  email,
  password: z.string({ required_error: 'Le mot de passe est obligatoire.' }).min(1, 'Le mot de passe est obligatoire.'),
});

export const profileSchema = z.object({
  firstName: text('Le prénom', 1, 50),
  lastName: text('Le nom', 1, 50),
  phone: phone.nullable().optional(),
  preferences: z
    .object({
      nonSmoker: z.boolean().default(true),
      luggage: z.boolean().default(false),
      pets: z.boolean().default(false),
    })
    .default({}),
});

export const vehicleSchema = z.object({
  make: text('La marque', 1, 40),
  model: text('Le modèle', 1, 40),
  color: text('La couleur', 1, 30),
  plate: z
    .string({ required_error: 'La plaque est obligatoire.' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9 -]{2,10}$/, 'Plaque invalide (2 à 10 lettres, chiffres, espaces ou tirets).'),
  seats: z.coerce
    .number({ invalid_type_error: 'Le nombre de places est invalide.' })
    .int('Le nombre de places doit être un entier.')
    .min(1, 'Au moins 1 place passager.')
    .max(7, 'Au plus 7 places passagers.'),
  smokingAllowed: z.boolean().default(false),
});

export const createTripSchema = z.object({
  originZoneId: id("La zone d'origine"),
  destZoneId: id('La zone de destination'),
  departAt: z
    .string({ required_error: 'La date de départ est obligatoire.' })
    .datetime({ offset: true, message: 'Date de départ invalide (format ISO 8601 attendu).' }),
  seatsOffered: z.coerce
    .number({ invalid_type_error: 'Le nombre de places est invalide.' })
    .int('Le nombre de places doit être un entier.')
    .min(1, 'Au moins 1 place.')
    .max(7, 'Au plus 7 places.'),
  contribution: z.coerce
    .number({ invalid_type_error: 'La contribution est invalide.' })
    .min(0, 'La contribution ne peut pas être négative.')
    .max(50, 'La contribution suggérée est limitée à 50 $.')
    .default(0),
  meetingPoint: text('Le point de rencontre', 3, 200),
  notes: text('La note', 0, 500).optional(),
});

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

export const idParamSchema = z.object({ id: id("L'identifiant") });

const optionalId = (label) => z.preprocess((v) => (v === '' ? undefined : v), id(label).optional());
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (format HH:MM).');

/** Recherche de trajets (F-04) : tous les filtres sont facultatifs. */
export const searchTripsSchema = z
  .object({
    originZoneId: optionalId("La zone d'origine"),
    destZoneId: optionalId('La zone de destination'),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (format AAAA-MM-JJ).')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    timeFrom: time.optional().or(z.literal('').transform(() => undefined)),
    timeTo: time.optional().or(z.literal('').transform(() => undefined)),
    page: z.coerce.number().int().min(1).default(1),
  })
  .refine((q) => !q.timeFrom || !q.timeTo || q.timeFrom <= q.timeTo, {
    message: "L'heure de début doit précéder l'heure de fin.",
    path: ['timeTo'],
  });

export const bookingActionSchema = z.object({
  id: id("L'identifiant"),
  action: z.enum(['accept', 'refuse', 'confirm', 'cancel', 'complete', 'no-show'], {
    errorMap: () => ({ message: 'Action inconnue.' }),
  }),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (format AAAA-MM-JJ).');
const blankToUndefined = (schema) => schema.optional().or(z.literal('').transform(() => undefined));

/** Filtres administrateur (US-07, US-15) : période de dates de départ et statut facultatifs. */
export const periodQuerySchema = z
  .object({
    from: blankToUndefined(isoDate),
    to: blankToUndefined(isoDate),
    status: blankToUndefined(
      z.enum(['PUBLISHED', 'FULL', 'CANCELLED', 'COMPLETED'], { errorMap: () => ({ message: 'Statut inconnu.' }) }),
    ),
    page: z.coerce.number().int().min(1).default(1),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'La date de début doit précéder la date de fin.',
    path: ['to'],
  });

/** Évaluation après un trajet effectué (US-09). */
export const ratingSchema = z.object({
  score: z.coerce
    .number({ invalid_type_error: 'La note est invalide.' })
    .int('La note doit être un nombre entier.')
    .min(1, 'La note va de 1 à 5.')
    .max(5, 'La note va de 1 à 5.'),
  comment: text('Le commentaire', 0, 500).optional(),
});

/** Signalement d'un comportement (US-10). */
export const reportSchema = z.object({
  reason: text('Le motif', 10, 500),
});

export const reportActionSchema = z.object({
  id: id("L'identifiant"),
  action: z.enum(['dismiss', 'suspend'], { errorMap: () => ({ message: 'Action inconnue.' }) }),
});

export const reportListQuerySchema = z.object({
  status: blankToUndefined(
    z.enum(['OPEN', 'RESOLVED', 'DISMISSED'], { errorMap: () => ({ message: 'Statut inconnu.' }) }),
  ),
});

/** Trajets récurrents (US-08) : mêmes champs qu'un trajet, mais des jours, une heure et une date de fin. */
export const recurringTripSchema = createTripSchema.omit({ departAt: true }).extend({
  daysOfWeek: z
    .array(z.coerce.number().int().min(1, 'Jour invalide.').max(7, 'Jour invalide.'), {
      required_error: 'Choisissez au moins un jour de la semaine.',
      invalid_type_error: 'Les jours sont invalides.',
    })
    .min(1, 'Choisissez au moins un jour de la semaine.')
    .transform((days) => [...new Set(days)].sort()),
  departTime: z
    .string({ required_error: "L'heure de départ est obligatoire." })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (format HH:MM).'),
  untilDate: isoDate,
});
