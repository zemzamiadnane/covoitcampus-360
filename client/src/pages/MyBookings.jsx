import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ACTIVE_BOOKING_STATUSES, api, formatDate } from '../api.js';
import { Alert, BookingBadge, BookingHistory, RatingBadge } from '../components.jsx';
import { GivenRating, RatingForm, ReportLink } from '../feedback.jsx';

const REPORTABLE = ['ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

const TWO_HOURS = 2 * 3_600_000;

/** Mes réservations comme passager (US-05), avec confirmation et annulation. */
export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => api('/me/bookings').then(setBookings).catch((e) => setMessage({ kind: 'error', text: e.message })), []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(bookingId, action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(bookingId);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(`/bookings/${bookingId}/${action}`, { method: 'PATCH' });
      setMessage({ kind: 'success', text: action === 'confirm' ? 'Réservation confirmée.' : 'Réservation annulée.' });
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusyId(null);
      load();
    }
  }

  const active = bookings?.filter((b) => ACTIVE_BOOKING_STATUSES.includes(b.status)) ?? [];
  const past = bookings?.filter((b) => !ACTIVE_BOOKING_STATUSES.includes(b.status)) ?? [];

  const card = (b) => {
    const t = b.trip;
    const msLeft = new Date(t.departAt).getTime() - Date.now();
    const late = msLeft < TWO_HOURS;
    return (
      <article key={b.id} className="card booking-card">
        <div className="trip-head">
          <h3><Link to={`/trajets/${t.id}`}>{t.origin.name} → {t.destination.name}</Link></h3>
          <BookingBadge status={b.status} />
        </div>
        <p className="trip-date">
          {formatDate(t.departAt)} · avec {t.driver.firstName} {t.driver.lastName} <RatingBadge rating={t.driver.rating} />
        </p>
        {t.meetingPoint && (
          <p>
            <strong>Rencontre :</strong> {t.meetingPoint}
            {t.driver.phone && <> · <strong>Tél. :</strong> {t.driver.phone}</>}
          </p>
        )}
        {b.lateCancellation && <p className="hint">Annulation tardive (moins de 2 h avant le départ).</p>}
        {msLeft > 0 && (
          <div className="actions-left">
            {b.status === 'ACCEPTED' && !late && (
              <button type="button" disabled={busyId === b.id} onClick={() => run(b.id, 'confirm')}>Confirmer ma présence</button>
            )}
            {ACTIVE_BOOKING_STATUSES.includes(b.status) && (
              <button type="button" className="button-danger" disabled={busyId === b.id}
                onClick={() => run(b.id, 'cancel', late
                  ? 'Le départ est dans moins de 2 h : cette annulation sera comptée comme tardive. Continuer ?'
                  : 'Annuler cette réservation ?')}>
                Annuler
              </button>
            )}
          </div>
        )}
        {b.status === 'ACCEPTED' && late && msLeft > 0 && (
          <p className="hint">La confirmation n'est plus possible à moins de 2 h du départ.</p>
        )}
        {b.status === 'COMPLETED' &&
          (b.myRating ? <GivenRating score={b.myRating} /> : <RatingForm bookingId={b.id} who={t.driver.firstName} onDone={load} />)}
        {REPORTABLE.includes(b.status) && <ReportLink bookingId={b.id} who={t.driver.firstName} />}
        <BookingHistory history={b.history} />
      </article>
    );
  };

  return (
    <section>
      <h1>Mes réservations</h1>
      <Alert kind={message.kind}>{message.text}</Alert>
      {!bookings && !message.text && <p aria-live="polite">Chargement…</p>}
      {bookings?.length === 0 && (
        <p>Vous n'avez encore aucune réservation. <Link to="/">Cherchez un trajet</Link>.</p>
      )}
      {active.length > 0 && (
        <>
          <h2>En cours</h2>
          <div className="booking-list">{active.map(card)}</div>
        </>
      )}
      {past.length > 0 && (
        <>
          <h2>Historique</h2>
          <div className="booking-list">{past.map(card)}</div>
        </>
      )}
    </section>
  );
}
