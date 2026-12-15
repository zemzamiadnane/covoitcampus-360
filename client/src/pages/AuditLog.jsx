import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';
import { Alert } from '../components.jsx';

const ACTION_LABELS = {
  USER_REGISTERED: 'Inscription',
  VEHICLE_SAVED: 'Véhicule enregistré',
  ROLE_ADDED: 'Rôle ajouté',
  TRIP_CREATED: 'Trajet publié',
  BOOKING_REQUESTED: 'Place demandée',
  BOOKING_ACCEPTED: 'Réservation acceptée',
  BOOKING_REFUSED: 'Réservation refusée',
  BOOKING_CONFIRMED: 'Réservation confirmée',
  BOOKING_CANCELLED: 'Réservation annulée',
  BOOKING_COMPLETED: 'Trajet effectué',
  BOOKING_NO_SHOW: 'Passager absent',
  TRIP_CANCELLED: 'Trajet annulé',
  TRIP_COMPLETED: 'Trajet terminé',
  RECURRING_CREATED: 'Trajets récurrents publiés',
  RATING_CREATED: 'Évaluation',
  REPORT_CREATED: 'Signalement',
  REPORT_DISMISSED: 'Signalement classé',
  REPORT_RESOLVED: 'Signalement traité',
  USER_SUSPENDED: 'Compte suspendu',
  USER_REACTIVATED: 'Compte réactivé',
};

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/admin/audit?page=${page}`).then(setData).catch((e) => setError(e.message));
  }, [page]);

  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <h1>Journal d'audit</h1>
      <Alert>{error}</Alert>
      {data && (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">Événements sensibles, du plus récent au plus ancien</caption>
            <thead>
              <tr><th scope="col">Date</th><th scope="col">Action</th><th scope="col">Auteur</th><th scope="col">Objet</th></tr>
            </thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td>{formatDate(e.at)}</td>
                  <td>{ACTION_LABELS[e.action] ?? e.action}</td>
                  <td>{e.actor?.name ?? 'Système'}</td>
                  <td>{e.entity} #{e.entityId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && lastPage > 1 && (
        <nav className="pagination" aria-label="Pagination">
          <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page === 1}>Précédent</button>
          <span>Page {page} sur {lastPage}</span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page === lastPage}>Suivant</button>
        </nav>
      )}
    </section>
  );
}
