import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api, toQuery } from '../api.js';
import { Alert, Field, TripCard } from '../components.jsx';

export default function Home() {
  const { user, loading } = useAuth();
  if (loading) return <p aria-live="polite">Chargement…</p>;
  if (!user) {
    return (
      <section className="hero">
        <h1>Partagez la route vers le campus</h1>
        <p>Publiez vos places libres ou trouvez un départ près de chez vous. Vos coordonnées restent privées tant que la réservation n'est pas acceptée.</p>
        <p className="actions">
          <Link className="button" to="/inscription">Créer un compte</Link>
          <Link className="button button-secondary" to="/connexion">Se connecter</Link>
        </p>
      </section>
    );
  }
  return <SearchTrips />;
}

const FILTERS = ['originZoneId', 'destZoneId', 'date', 'timeFrom', 'timeTo'];

/** Recherche (US-02). Les filtres vivent dans l'URL : un rafraîchissement ou un lien partagé les conserve. */
function SearchTrips() {
  const [params, setParams] = useSearchParams();
  const [zones, setZones] = useState([]);
  const [form, setForm] = useState(() => Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ''])));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const page = Number(params.get('page') ?? 1);

  useEffect(() => {
    api('/zones').then(setZones).catch(() => {});
  }, []);

  useEffect(() => {
    setError('');
    setFieldErrors({});
    const query = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? '']));
    api(`/trips${toQuery({ ...query, page })}`)
      .then(setData)
      .catch((e) => {
        setError(e.message);
        setFieldErrors(e.fieldErrors?.() ?? {});
      });
  }, [params, page]);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  function onSubmit(e) {
    e.preventDefault();
    setParams(Object.fromEntries(Object.entries(form).filter(([, v]) => v !== '')));
  }

  function reset() {
    setForm(Object.fromEntries(FILTERS.map((k) => [k, ''])));
    setParams({});
  }

  function goTo(p) {
    const next = new URLSearchParams(params);
    next.set('page', p);
    setParams(next);
  }

  const zoneSelect = (name, label) => (
    <Field id={name} label={label} error={fieldErrors[name]}>
      {(p) => (
        <select {...p} name={name} value={form[name]} onChange={onChange}>
          <option value="">Toutes les zones</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      )}
    </Field>
  );

  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <h1>Trouver un trajet</h1>
      <form className="card search-form" onSubmit={onSubmit} role="search" aria-label="Recherche de trajets">
        <div className="row">
          {zoneSelect('originZoneId', 'Départ')}
          {zoneSelect('destZoneId', 'Destination')}
        </div>
        <div className="row">
          <Field id="date" label="Date" error={fieldErrors.date}>
            {(p) => <input {...p} type="date" name="date" value={form.date} onChange={onChange} />}
          </Field>
          <Field id="timeFrom" label="Départ après" error={fieldErrors.timeFrom}>
            {(p) => <input {...p} type="time" name="timeFrom" value={form.timeFrom} onChange={onChange} />}
          </Field>
          <Field id="timeTo" label="Départ avant" error={fieldErrors.timeTo}>
            {(p) => <input {...p} type="time" name="timeTo" value={form.timeTo} onChange={onChange} />}
          </Field>
        </div>
        <div className="actions-left">
          <button type="submit">Rechercher</button>
          <button type="button" className="button-secondary" onClick={reset}>Effacer les filtres</button>
        </div>
      </form>

      <Alert>{error}</Alert>
      {!data && !error && <p aria-live="polite">Chargement…</p>}
      {data && (
        <p className="hint" aria-live="polite">
          {data.total === 0 ? 'Aucun trajet ne correspond à ces critères.' : `${data.total} trajet(s) avec des places libres.`}
        </p>
      )}
      <div className="trip-list">
        {data?.items.map((trip) => <TripCard key={trip.id} trip={trip} />)}
      </div>
      {data && lastPage > 1 && (
        <nav className="pagination" aria-label="Pagination">
          <button type="button" onClick={() => goTo(page - 1)} disabled={page <= 1}>Précédent</button>
          <span>Page {page} sur {lastPage}</span>
          <button type="button" onClick={() => goTo(page + 1)} disabled={page >= lastPage}>Suivant</button>
        </nav>
      )}
    </section>
  );
}
