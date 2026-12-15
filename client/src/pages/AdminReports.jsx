import { useCallback, useEffect, useState } from 'react';
import { api, formatShortDate, toQuery } from '../api.js';
import { Alert } from '../components.jsx';

const oneDecimal = new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const STATUS_LABELS = { OPEN: 'Ouvert', RESOLVED: 'Compte suspendu', DISMISSED: 'Classé' };

/** Modération (US-10) : classer un signalement, suspendre ou réactiver le compte visé. */
export default function AdminReports() {
  const [filter, setFilter] = useState('OPEN');
  const [reports, setReports] = useState(null);
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    () => api(`/admin/reports${toQuery({ status: filter })}`).then(setReports).catch((e) => setMessage({ kind: 'error', text: e.message })),
    [filter],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(report, path, confirmText, success) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(report.id);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(path, { method: 'PATCH' });
      setMessage({ kind: 'success', text: success });
      await load();
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section>
      <div className="page-head">
        <h1>Signalements</h1>
        <div>
          <label htmlFor="report-filter" className="visually-hidden">Afficher</label>
          <select id="report-filter" className="inline-select" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="OPEN">Ouverts</option>
            <option value="">Tous</option>
            <option value="RESOLVED">Comptes suspendus</option>
            <option value="DISMISSED">Classés</option>
          </select>
        </div>
      </div>
      <Alert kind={message.kind}>{message.text}</Alert>
      {!reports && !message.text && <p aria-live="polite">Chargement…</p>}
      {reports?.length === 0 && <p>Aucun signalement {filter === 'OPEN' ? 'ouvert' : ''}.</p>}

      <div className="booking-list">
        {reports?.map((r) => (
          <article key={r.id} className="card report-card">
            <div className="trip-head">
              <h3>
                {r.target.name}
                {r.target.suspended && <span className="badge booking-cancelled">Suspendu</span>}
              </h3>
              <span className={`badge report-${r.status.toLowerCase()}`}>{STATUS_LABELS[r.status]}</span>
            </div>
            <p className="hint">
              Signalé par {r.reporter.name} le {formatShortDate(r.createdAt)}
              {r.trip && <> · trajet {r.trip.origin} → {r.trip.destination} du {formatShortDate(r.trip.departAt)}</>}
            </p>
            <blockquote>{r.reason}</blockquote>
            <p className="hint">
              Historique de cette personne : {r.target.reportCount} signalement(s) ·{' '}
              {r.target.rating === null ? 'aucun avis reçu' : `note moyenne ${oneDecimal.format(r.target.rating)} / 5`}
            </p>
            <div className="actions-left">
              {r.status === 'OPEN' && (
                <>
                  <button type="button" className="button-secondary" disabled={busyId === r.id}
                    onClick={() => run(r, `/admin/reports/${r.id}/dismiss`, null, 'Signalement classé. Le signaleur a été notifié.')}>
                    Classer sans suite
                  </button>
                  {!r.target.suspended && (
                    <button type="button" className="button-danger" disabled={busyId === r.id}
                      onClick={() => run(r, `/admin/reports/${r.id}/suspend`,
                        `Suspendre le compte de ${r.target.name} ? Il ne pourra plus se connecter et ses trajets disparaîtront de la recherche.`,
                        `Compte de ${r.target.name} suspendu.`)}>
                      Suspendre le compte
                    </button>
                  )}
                </>
              )}
              {r.target.suspended && (
                <button type="button" disabled={busyId === r.id}
                  onClick={() => run(r, `/admin/users/${r.target.id}/reactivate`, `Réactiver le compte de ${r.target.name} ?`, `Compte de ${r.target.name} réactivé.`)}>
                  Réactiver le compte
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
