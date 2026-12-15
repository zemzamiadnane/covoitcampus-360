// Trajets récurrents (US-08). Fonctions pures sur des dates « AAAA-MM-JJ » (heure locale du collège) :
// la conversion en horodatage se fait ensuite en SQL avec le fuseau du collège.

import { MIN_MINUTES_BEFORE_DEPARTURE } from './tripRules.js';

export const MAX_RECURRENCE_DAYS = 60;
/** Délai minimal avant un départ : même règle que pour un trajet ponctuel. */
export const MIN_LEAD_MINUTES = MIN_MINUTES_BEFORE_DEPARTURE;
export const DAY_LABELS = Object.freeze(['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']);

const toDate = (iso) => new Date(`${iso}T12:00:00Z`); // midi UTC : aucun piège d'heure d'été
const toIso = (d) => d.toISOString().slice(0, 10);

/** Jour ISO de la semaine : 1 = lundi … 7 = dimanche. */
export const isoWeekday = (iso) => ((toDate(iso).getUTCDay() + 6) % 7) + 1;

export function addDays(iso, days) {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

/** Toutes les dates entre fromDate et untilDate (incluses) qui tombent un des jours demandés. */
export function listRecurringDates({ fromDate, untilDate, daysOfWeek }) {
  const days = new Set(daysOfWeek);
  const dates = [];
  for (let iso = fromDate; iso <= untilDate; iso = addDays(iso, 1)) {
    if (days.has(isoWeekday(iso))) dates.push(iso);
  }
  return dates;
}

/**
 * Règles d'une récurrence. today = date locale du jour.
 * @returns {{ field: string, message: string }[]}
 */
export function checkRecurrence({ today, untilDate, daysOfWeek }) {
  const errors = [];
  if (!daysOfWeek?.length) errors.push({ field: 'daysOfWeek', message: 'Choisissez au moins un jour de la semaine.' });
  if (untilDate < today) {
    errors.push({ field: 'untilDate', message: 'La date de fin doit être aujourd\'hui ou plus tard.' });
  } else if (untilDate > addDays(today, MAX_RECURRENCE_DAYS - 1)) {
    errors.push({ field: 'untilDate', message: `La récurrence est limitée à ${MAX_RECURRENCE_DAYS} jours.` });
  }
  if (errors.length === 0 && listRecurringDates({ fromDate: today, untilDate, daysOfWeek }).length === 0) {
    errors.push({ field: 'daysOfWeek', message: 'Aucun des jours choisis ne tombe avant la date de fin.' });
  }
  return errors;
}
