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

const dateFormat = new Intl.DateTimeFormat('fr-CA', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});
export const formatDate = (iso) => dateFormat.format(new Date(iso));
export const formatMoney = (n) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(n);

export const TRIP_STATUS_LABELS = {
  PUBLISHED: 'Publié',
  FULL: 'Complet',
  CANCELLED: 'Annulé',
  COMPLETED: 'Terminé',
};
