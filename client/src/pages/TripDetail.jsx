import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { ACTIVE_BOOKING_STATUSES, api, formatDate, formatMoney } from '../api.js';
import { Alert, BookingBadge, BookingHistory, RatingBadge, StatusBadge } from '../components.jsx';
import { GivenRating, RatingForm, ReportLink } from '../feedback.jsx';

const REPORTABLE = ['ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

export default function TripDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/trips/${id}`).then(setTrip).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error && !trip) return <Alert>{error}</Alert>;
  if (!trip) return <p aria-live="polite">Chargement…</p>;

  const isDriver = trip.driver.id === user.id;
  const prefs = trip.driver.preferences;

  return (
    <>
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
          <div><dt>Conducteur</dt><dd>{trip.driver.firstName} {trip.driver.lastName} <RatingBadge rating={trip.driver.rating} /></dd></div>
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
            {!isDriver && <div><dt>Téléphone du conducteur</dt><dd>{trip.driver.phone ?? 'non fourni'}</dd></div>}
          </dl>
        ) : (
          <p className="hint">
            Le point de rencontre précis et le téléphone du conducteur s'affichent une fois votre réservation acceptée.
          </p>
        )}

        {!isDriver && <PassengerPanel trip={trip} onChange={load} />}
        {isDriver && <CancelTripPanel trip={trip} onChange={load} />}
      </section>

      {isDriver && <DriverRequests trip={trip} onChange={load} />}
    </>
  );
}

/** Côté conducteur : annuler tout le trajet (US-06). Les passagers sont prévenus. */
function CancelTripPanel({ trip, onChange }) {
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [busy, setBusy] = useState(false);
  const open = ['PUBLISHED', 'FULL'].includes(trip.status) && new Date(trip.departAt) > new Date();

  if (trip.status === 'CANCELLED') {
    return <div className="booking-panel"><Alert kind="info">Ce trajet est annulé. Les passagers ont été prévenus.</Alert></div>;
  }
  if (!open) return null;

  async function cancelTrip() {
    const booked = trip.seatsOffered - trip.seatsAvailable;
    const warning = booked > 0
      ? `Annuler ce trajet ? ${booked} passager(s) accepté(s) et toutes les demandes en attente seront annulés et prévenus.`
      : 'Annuler ce trajet ? Les demandes en attente seront annulées et prévenues.';
    if (!window.confirm(warning)) return;
    setBusy(true);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(`/trips/${trip.id}/cancel`, { method: 'PATCH' });
      await onChange();
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="booking-panel">
      <Alert kind={message.kind}>{message.text}</Alert>
      <button type="button" className="button-danger" onClick={cancelTrip} disabled={busy}>
        {busy ? 'Annulation…' : 'Annuler ce trajet'}
      </button>
    </div>
  );
}

/** Côté passager : demander une place ou voir où en est sa demande. */
function PassengerPanel({ trip, onChange }) {
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [busy, setBusy] = useState(false);
  const status = trip.viewerBookingStatus;
  const active = ACTIVE_BOOKING_STATUSES.includes(status);

  async function requestSeat() {
    setBusy(true);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(`/trips/${trip.id}/bookings`, { method: 'POST' });
      setMessage({ kind: 'success', text: 'Demande envoyée. Le conducteur doit maintenant l\'accepter.' });
      await onChange();
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="booking-panel">
      <h2>Ma réservation</h2>
      <Alert kind={message.kind}>{message.text}</Alert>
      {status && (
        <p>
          Statut de ma dernière demande : <BookingBadge status={status} />{' '}
          <Link to="/mes-reservations">Gérer dans Mes réservations</Link>
        </p>
      )}
      {!active && trip.status === 'PUBLISHED' && trip.seatsAvailable > 0 && (
        <button type="button" onClick={requestSeat} disabled={busy}>
          {busy ? 'Envoi…' : 'Demander une place'}
        </button>
      )}
      {!active && trip.status !== 'PUBLISHED' && <p className="hint">Ce trajet n'accepte plus de demandes.</p>}
    </div>
  );
}

/** Côté conducteur : demandes reçues, avec acceptation ou refus (US-04). */
function DriverRequests({ trip, onChange }) {
  const [bookings, setBookings] = useState(null);
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    () => api(`/trips/${trip.id}/bookings`).then(setBookings).catch((e) => setMessage({ kind: 'error', text: e.message })),
    [trip.id],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(bookingId, action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(bookingId);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(`/bookings/${bookingId}/${action}`, { method: 'PATCH' });
      await Promise.all([load(), onChange()]);
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
      await Promise.all([load(), onChange()]);
    } finally {
      setBusyId(null);
    }
  }

  const departed = new Date(trip.departAt) <= new Date();

  return (
    <section className="card">
      <h2>Demandes reçues</h2>
      <Alert kind={message.kind}>{message.text}</Alert>
      {!bookings && <p aria-live="polite">Chargement…</p>}
      {bookings?.length === 0 && <p>Aucune demande pour l'instant.</p>}
      {bookings?.length > 0 && (
        <ul className="request-list">
          {bookings.map((b) => (
            <li key={b.id} className="request">
              <div className="request-head">
                <span><strong>{b.passenger.firstName} {b.passenger.lastName}</strong> <RatingBadge rating={b.passenger.rating} /></span>
                <BookingBadge status={b.status} />
              </div>
              {b.passenger.phone && <p className="hint">Téléphone : {b.passenger.phone}</p>}
              {b.lateCancellation && <p className="hint">Annulation tardive (moins de 2 h avant le départ)</p>}
              <div className="actions-left">
                {b.status === 'REQUESTED' && (
                  <>
                    <button type="button" disabled={busyId === b.id} onClick={() => run(b.id, 'accept')}>Accepter</button>
                    <button type="button" className="button-secondary" disabled={busyId === b.id} onClick={() => run(b.id, 'refuse')}>Refuser</button>
                  </>
                )}
                {['ACCEPTED', 'CONFIRMED'].includes(b.status) && !departed && (
                  <button type="button" className="button-danger" disabled={busyId === b.id}
                    onClick={() => run(b.id, 'cancel', 'Annuler cette réservation ? Le passager sera averti.')}>
                    Annuler la réservation
                  </button>
                )}
                {b.status === 'CONFIRMED' && departed && (
                  <>
                    <button type="button" disabled={busyId === b.id} onClick={() => run(b.id, 'complete')}>Trajet effectué</button>
                    <button type="button" className="button-secondary" disabled={busyId === b.id} onClick={() => run(b.id, 'no-show')}>Passager absent</button>
                  </>
                )}
              </div>
              {b.status === 'COMPLETED' &&
                (b.myRating ? <GivenRating score={b.myRating} /> : <RatingForm bookingId={b.id} who={b.passenger.firstName} onDone={load} />)}
              {REPORTABLE.includes(b.status) && <ReportLink bookingId={b.id} who={b.passenger.firstName} />}
              <BookingHistory history={b.history} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
