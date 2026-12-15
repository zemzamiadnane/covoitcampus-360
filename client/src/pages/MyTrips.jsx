import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, TripCard } from '../components.jsx';

export default function MyTrips() {
  const location = useLocation();
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/trips/mine').then(setTrips).catch((e) => setError(e.message));
  }, []);

  return (
    <section>
      <div className="page-head">
        <h1>Mes trajets publiés</h1>
        <Link className="button" to="/publier">Publier un trajet</Link>
      </div>
      {location.state?.created > 0 && (
        <Alert kind="success">{location.state.created} trajet(s) récurrent(s) publié(s).</Alert>
      )}
      <Alert>{error}</Alert>
      {!trips && !error && <p aria-live="polite">Chargement…</p>}
      {trips?.length === 0 && <p>Vous n'avez encore publié aucun trajet.</p>}
      <div className="trip-list">
        {trips?.map((trip) => <TripCard key={trip.id} trip={trip} />)}
      </div>
    </section>
  );
}
