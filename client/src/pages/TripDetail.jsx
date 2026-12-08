import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney } from '../api.js';
import { Alert, StatusBadge } from '../components.jsx';

export default function TripDetail() {
  const { id } = useParams();
  const location = useLocation();
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/trips/${id}`).then(setTrip).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <Alert>{error}</Alert>;
  if (!trip) return <p aria-live="polite">Chargement…</p>;

  const prefs = trip.driver.preferences;
  return (
    <section className="card">
      {location.state?.created && <Alert kind="success">Trajet publié.</Alert>}
      <div className="trip-head">
        <h1>{trip.origin.name} → {trip.destination.name}</h1>
        <StatusBadge status={trip.status} />
      </div>
      <p className="trip-date">{formatDate(trip.departAt)}</p>

      <dl className="trip-facts">
        <div><dt>Places libres</dt><dd>{trip.seatsAvailable} / {trip.seatsOffered}</dd></div>
        <div><dt>Contribution suggérée</dt><dd>{formatMoney(trip.contribution)}</dd></div>
        <div><dt>Distance estimée</dt><dd>{trip.distanceKm} km</dd></div>
        <div><dt>Véhicule</dt><dd>{trip.vehicle.make} {trip.vehicle.model}, {trip.vehicle.color}{trip.vehicle.plate && ` (${trip.vehicle.plate})`}</dd></div>
        <div><dt>Conducteur</dt><dd>{trip.driver.firstName} {trip.driver.lastName}</dd></div>
        <div>
          <dt>Préférences</dt>
          <dd>
            {[prefs.nonSmoker && 'non-fumeur', prefs.luggage && 'bagages acceptés', prefs.pets && 'animaux acceptés']
              .filter(Boolean)
              .join(', ') || 'aucune'}
          </dd>
        </div>
      </dl>

      {trip.notes && <p><strong>Note du conducteur :</strong> {trip.notes}</p>}

      <h2>Rencontre</h2>
      {trip.meetingPoint ? (
        <dl className="trip-facts">
          <div><dt>Point de rencontre</dt><dd>{trip.meetingPoint}</dd></div>
          <div><dt>Téléphone du conducteur</dt><dd>{trip.driver.phone ?? 'non fourni'}</dd></div>
        </dl>
      ) : (
        <p className="hint">
          Le point de rencontre précis et le téléphone du conducteur s'affichent une fois votre réservation acceptée.
        </p>
      )}
    </section>
  );
}
