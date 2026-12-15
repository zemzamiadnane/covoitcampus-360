import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, downloadFile, formatShortDate, toQuery, TRIP_STATUS_LABELS } from '../api.js';
import { Alert, Field, StatusBadge } from '../components.jsx';

const pct = (x) => new Intl.NumberFormat('fr-CA', { style: 'percent', maximumFractionDigits: 1 }).format(x);
const num = (x, digits = 0) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: digits }).format(x);
const dayLabel = (iso) =>
  new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/** Tableau de bord administrateur (US-07) et liste filtrée avec export CSV (US-15). */
export default function AdminDashboard() {
  const [params, setParams] = useSearchParams();
  const filters = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? 1);

  const [form, setForm] = useState(filters);
  const [dashboard, setDashboard] = useState(null);
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setError('');
    setFieldErrors({});
    const onError = (e) => {
      setError(e.message);
      setFieldErrors(e.fieldErrors?.() ?? {});
    };
    api(`/admin/dashboard${toQuery(filters)}`).then(setDashboard).catch(onError);
    api(`/admin/trips${toQuery({ ...filters, status, page })}`).then(setTrips).catch(onError);
  }, [params]);

  function apply(e) {
    e.preventDefault();
    setParams(Object.fromEntries(Object.entries({ ...form, status }).filter(([, v]) => v)));
  }

  function setParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }

  async function exportCsv() {
    setDownloading(true);
    try {
      await downloadFile(`/admin/trips.csv${toQuery({ ...filters, status })}`, 'trajets.csv');
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading(false);
    }
  }

  const k = dashboard?.indicators;
  const lastPage = trips ? Math.max(1, Math.ceil(trips.total / trips.pageSize)) : 1;

  return (
    <section>
      <h1>Tableau de bord</h1>

      <form className="card filters" onSubmit={apply} aria-label="Période">
        <Field id="from" label="Départs du" error={fieldErrors.from}>
          {(p) => <input {...p} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />}
        </Field>
        <Field id="to" label="au" error={fieldErrors.to}>
          {(p) => <input {...p} type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />}
        </Field>
        <button type="submit">Appliquer</button>
        {dashboard && (
          <p className="hint period-note">
            Période affichée : {dashboard.period.from} au {dashboard.period.to}
            {!filters.from && !filters.to && ' (par défaut : 30 jours avant et après aujourd\'hui)'}
          </p>
        )}
      </form>

      <Alert>{error}</Alert>
      {!dashboard && !error && <p aria-live="polite">Chargement…</p>}

      {k && (
        <>
          <div className="kpis">
            <Kpi label="Trajets publiés" value={num(k.tripsPublished)} detail={`${num(k.tripsCancelled)} annulé(s) par le conducteur`} />
            <Kpi label="Taux de remplissage" value={pct(k.fillRate)} detail={`${num(k.seatsBooked)} places réservées sur ${num(k.seatsOffered)}`} />
            <Kpi label="Taux d'annulation" value={pct(k.cancellationRate)} detail={`${num(k.bookingsCancelled)} sur ${num(k.bookingsTotal)} réservations, dont ${num(k.lateCancellations)} tardive(s)`} />
            <Kpi label="Km partagés" value={`${num(k.sharedKm, 1)} km`} detail="Passager-km des trajets effectués" />
            <Kpi label="CO2 évité" value={`${num(k.co2SavedKg, 1)} kg`} detail={`${num(k.sharedKm, 1)} km × ${num(k.co2KgPerPassengerKm, 3)} kg/km`} />
          </div>

          <div className="two-columns">
            <DailyChart daily={dashboard.daily} />
            <section className="card">
              <h2>Trajets les plus fréquents</h2>
              {dashboard.topRoutes.length === 0 ? (
                <p className="hint">Aucun trajet sur la période.</p>
              ) : (
                <div className="table-wrap flat">
                  <table>
                    <thead><tr><th scope="col">Trajet</th><th scope="col">Trajets</th><th scope="col">Places réservées</th></tr></thead>
                    <tbody>
                      {dashboard.topRoutes.map((r) => (
                        <tr key={`${r.origin}-${r.destination}`}>
                          <td>{r.origin} → {r.destination}</td><td>{r.trips}</td><td>{r.seatsBooked}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      <section className="card">
        <div className="page-head">
          <h2>Trajets de la période</h2>
          <div className="actions-left">
            <label htmlFor="status" className="visually-hidden">Statut</label>
            <select id="status" value={status} onChange={(e) => setParam('status', e.target.value)} className="inline-select">
              <option value="">Tous les statuts</option>
              {Object.entries(TRIP_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" onClick={exportCsv} disabled={downloading}>{downloading ? 'Export…' : 'Exporter en CSV'}</button>
          </div>
        </div>
        {trips && (
          <>
            <p className="hint">{trips.total} trajet(s). Le CSV contient toute la liste filtrée, pas seulement cette page.</p>
            <div className="table-wrap flat">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Départ</th><th scope="col">Trajet</th><th scope="col">Conducteur</th>
                    <th scope="col">Statut</th><th scope="col">Places</th><th scope="col">Annulations</th><th scope="col">Km</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.items.map((t) => (
                    <tr key={t.id}>
                      <td>{formatShortDate(t.departAt)}</td>
                      <td>{t.origin} → {t.destination}</td>
                      <td>{t.driver}</td>
                      <td><StatusBadge status={t.status} /></td>
                      <td>{t.seatsBooked} / {t.seatsOffered}</td>
                      <td>{t.bookingsCancelled}</td>
                      <td>{num(t.distanceKm, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {lastPage > 1 && (
              <nav className="pagination" aria-label="Pagination des trajets">
                <button type="button" onClick={() => setParam('page', String(page - 1))} disabled={page <= 1}>Précédent</button>
                <span>Page {page} sur {lastPage}</span>
                <button type="button" onClick={() => setParam('page', String(page + 1))} disabled={page >= lastPage}>Suivant</button>
              </nav>
            )}
          </>
        )}
      </section>
    </section>
  );
}

function Kpi({ label, value, detail }) {
  return (
    <div className="card kpi">
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{value}</p>
      <p className="hint">{detail}</p>
    </div>
  );
}

/**
 * Places réservées par jour de départ : une seule série (barre pleine) sur la capacité offerte
 * (piste grise). Chaque barre porte son infobulle ; le tableau sous le graphique en donne les valeurs.
 */
function DailyChart({ daily }) {
  if (daily.length === 0) {
    return (
      <section className="card">
        <h2>Places réservées par jour</h2>
        <p className="hint">Aucun trajet sur la période.</p>
      </section>
    );
  }
  const max = Math.max(...daily.map((d) => d.seatsOffered), 1);
  return (
    <section className="card">
      <h2>Places réservées par jour</h2>
      <p className="hint">Barre pleine : places réservées. Piste grise : places offertes.</p>
      <div className="daily-chart" role="img" aria-label="Places réservées et offertes par jour de départ ; valeurs dans le tableau ci-dessous">
        {daily.map((d) => (
          <div key={d.day} className="daily-col" title={`${dayLabel(d.day)} : ${d.seatsBooked} réservée(s) sur ${d.seatsOffered} offerte(s), ${d.trips} trajet(s)`}>
            <div className="daily-track" style={{ height: `${(d.seatsOffered / max) * 100}%` }}>
              <div className="daily-fill" style={{ height: `${d.seatsOffered ? (d.seatsBooked / d.seatsOffered) * 100 : 0}%` }} />
            </div>
            <span className="daily-label">{dayLabel(d.day)}</span>
          </div>
        ))}
      </div>
      <details className="history">
        <summary>Voir les valeurs</summary>
        <div className="table-wrap flat">
          <table>
            <thead><tr><th scope="col">Jour</th><th scope="col">Trajets</th><th scope="col">Réservées</th><th scope="col">Offertes</th></tr></thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.day}><td>{dayLabel(d.day)}</td><td>{d.trips}</td><td>{d.seatsBooked}</td><td>{d.seatsOffered}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
