// Accès à l'API REST. Le jeton est gardé dans sessionStorage : il disparaît à la fermeture de l'onglet.
const TOKEN_KEY = 'covoit.token';

export const tokenStore = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (token) => (token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY)),
};

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? 'Une erreur est survenue.');
    this.status = status;
    this.code = body?.error?.code;
    this.details = body?.error?.details ?? [];
  }

  /** { champ: message } pour afficher les erreurs sous chaque champ. */
  fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field, d.message]));
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { error: { message: 'Impossible de joindre le serveur. Vérifiez votre connexion.' } });
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event('covoit:session-expired'));
    throw new ApiError(res.status, data);
  }
  return data;
}

/** Télécharge un fichier protégé (le jeton doit être envoyé, un simple lien ne suffit pas). */
export async function downloadFile(path, fallbackName) {
  const token = tokenStore.get();
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const dateFormat = new Intl.DateTimeFormat('fr-CA', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});
export const formatDate = (iso) => dateFormat.format(new Date(iso));
export const formatMoney = (n) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(n);

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function toQuery(params) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== '' && value !== undefined && value !== null) q.set(key, value);
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const BOOKING_STATUS_LABELS = {
  REQUESTED: 'Demandée',
  ACCEPTED: 'Acceptée',
  CONFIRMED: 'Confirmée',
  COMPLETED: 'Effectuée',
  REFUSED: 'Refusée',
  CANCELLED: 'Annulée',
  NO_SHOW: 'Absence',
};

export const ACTIVE_BOOKING_STATUSES = ['REQUESTED', 'ACCEPTED', 'CONFIRMED'];

const shortDate = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const formatShortDate = (iso) => shortDate.format(new Date(iso));

export const TRIP_STATUS_LABELS = {
  PUBLISHED: 'Publié',
  FULL: 'Complet',
  CANCELLED: 'Annulé',
  COMPLETED: 'Terminé',
};
