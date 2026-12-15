// Génération CSV pour l'export administrateur (US-15).
// Format choisi pour Excel en français (Québec) : séparateur « ; », virgule décimale, UTF-8 avec BOM
// pour que les accents s'affichent correctement à l'ouverture par double-clic.

export const SEPARATOR = ';';
const BOM = '\uFEFF';

/**
 * Neutralise l'injection de formule : une cellule qui commence par = + - @ (ou tabulation / retour)
 * serait exécutée comme formule par Excel. On la préfixe d'une apostrophe.
 */
function neutralize(text) {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function formatCell(value) {
  if (value === null || value === undefined) return '';
  let text;
  if (typeof value === 'number') {
    text = String(value).replace('.', ','); // les nombres ne sont pas neutralisés : -3 reste un nombre
  } else {
    text = neutralize(String(value));
  }
  if (/["\n\r;]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * @param columns [{ header: 'Date', value: (row) => … }]
 * @param rows objets à exporter
 */
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => formatCell(c.header)).join(SEPARATOR)];
  for (const row of rows) lines.push(columns.map((c) => formatCell(c.value(row))).join(SEPARATOR));
  return BOM + lines.join('\r\n') + '\r\n';
}
