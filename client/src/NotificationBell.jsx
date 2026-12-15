import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatShortDate } from './api.js';

const POLL_MS = 30_000;

/** Texte et lien de chaque type de notification (F-10). */
function describe(n) {
  const trip = n.payload?.tripId ? `/trajets/${n.payload.tripId}` : '/';
  switch (n.type) {
    case 'BOOKING_REQUESTED': return { text: 'Nouvelle demande de place sur votre trajet', to: trip };
    case 'BOOKING_ACCEPTED': return { text: 'Votre demande a été acceptée', to: '/mes-reservations' };
    case 'BOOKING_REFUSED': return { text: 'Votre demande a été refusée', to: '/mes-reservations' };
    case 'BOOKING_CONFIRMED': return { text: 'Un passager a confirmé sa place', to: trip };
    case 'BOOKING_CANCELLED': return { text: 'Une réservation a été annulée', to: trip };
    case 'BOOKING_COMPLETED': return { text: 'Trajet marqué comme effectué', to: '/mes-reservations' };
    case 'BOOKING_NO_SHOW': return { text: 'Une absence a été signalée sur votre réservation', to: '/mes-reservations' };
    case 'TRIP_CANCELLED': return { text: 'Un trajet que vous aviez réservé a été annulé par le conducteur', to: '/mes-reservations' };
    case 'RATING_RECEIVED': return { text: `Vous avez reçu une évaluation (${n.payload?.score ?? '?'}/5)`, to: '/profil' };
    case 'REPORT_HANDLED':
      return {
        text: n.payload?.outcome === 'RESOLVED' ? 'Votre signalement a été traité : le compte a été suspendu' : 'Votre signalement a été examiné et classé',
        to: '/mes-reservations',
      };
    case 'DEPARTURE_REMINDER': return { text: 'Rappel : votre trajet part dans moins d\'une heure', to: '/mes-reservations' };
    default: return { text: 'Nouvelle notification', to: '/' };
  }
}

export default function NotificationBell() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);

  const load = useCallback(() => api('/me/notifications').then(setItems).catch(() => {}), []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Fermer avec Échap ou un clic à l'extérieur.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const onClick = (e) => wrapper.current && !wrapper.current.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const unread = items.filter((n) => !n.readAt).length;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      await api('/me/notifications/read', { method: 'POST' }).catch(() => {});
      // On garde l'affichage « non lu » pendant que la liste est ouverte, puis on recharge.
      setTimeout(load, 1500);
    }
  }

  return (
    <div className="bell" ref={wrapper}>
      <button
        type="button"
        className="link-button bell-button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread > 0 ? `Notifications, ${unread} non lue(s)` : 'Notifications'}
        onClick={toggle}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && <span className="bell-count">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="region" aria-label="Dernières notifications">
          {items.length === 0 && <p className="hint">Aucune notification.</p>}
          <ul>
            {items.map((n) => {
              const { text, to } = describe(n);
              return (
                <li key={n.id} className={n.readAt ? '' : 'unread'}>
                  <Link to={to} onClick={() => setOpen(false)}>{text}</Link>
                  <time dateTime={n.createdAt}>{formatShortDate(n.createdAt)}</time>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
