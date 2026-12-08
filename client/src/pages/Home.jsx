import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';
import { Alert, TripCard } from '../components.jsx';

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
  return <UpcomingTrips />;
}

function UpcomingTrips() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api(`/trips?page=${page}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [page]);

  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <h1>Trajets à venir</h1>
      <Alert>{error}</Alert>
      {!data && !error && <p aria-live="polite">Chargement…</p>}
      {data?.items.length === 0 && <p>Aucun trajet avec des places libres pour l'instant.</p>}
      <div className="trip-list">
        {data?.items.map((trip) => <TripCard key={trip.id} trip={trip} />)}
      </div>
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
