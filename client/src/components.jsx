import { Link, Navigate, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { BOOKING_STATUS_LABELS, formatDate, formatMoney, formatShortDate, TRIP_STATUS_LABELS } from './api.js';
import NotificationBell from './NotificationBell.jsx';

export function Nav() {
  const { user, hasRole, logout } = useAuth();
  return (
    <header className="topbar">
      <Link to="/" className="brand">CovoitCampus 360</Link>
      <nav aria-label="Navigation principale">
        <ul>
          {user ? (
            <>
              <li><NavLink to="/" end>Trajets</NavLink></li>
              <li><NavLink to="/mes-reservations">Mes réservations</NavLink></li>
              {hasRole('DRIVER') && <li><NavLink to="/publier">Publier</NavLink></li>}
              {hasRole('DRIVER') && <li><NavLink to="/mes-trajets">Mes trajets</NavLink></li>}
              {hasRole('ADMIN') && <li><NavLink to="/admin/tableau-de-bord">Tableau de bord</NavLink></li>}
              {hasRole('ADMIN') && <li><NavLink to="/admin/signalements">Signalements</NavLink></li>}
              {hasRole('ADMIN') && <li><NavLink to="/admin/audit">Audit</NavLink></li>}
              <li><NavLink to="/profil">Profil</NavLink></li>
              <li><NotificationBell /></li>
              <li><button type="button" className="link-button" onClick={logout}>Déconnexion</button></li>
            </>
          ) : (
            <>
              <li><NavLink to="/connexion">Connexion</NavLink></li>
              <li><NavLink to="/inscription">Inscription</NavLink></li>
            </>
          )}
        </ul>
      </nav>
    </header>
  );
}

/** Protège une page : connexion requise, et éventuellement un rôle. */
export function RequireAuth({ role, children }) {
  const { user, loading, hasRole } = useAuth();
  const location = useLocation();
  if (loading) return <p aria-live="polite">Chargement…</p>;
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  if (role && !hasRole(role)) {
    return (
      <section className="card">
        <h1>Accès refusé</h1>
        <p>Cette page est réservée au rôle {role === 'DRIVER' ? 'conducteur' : 'administrateur'}.</p>
        {role === 'DRIVER' && <p><Link to="/profil">Déclarez un véhicule</Link> pour devenir conducteur.</p>}
      </section>
    );
  }
  return children;
}

/** Champ de formulaire accessible : libellé, aide et erreur reliés au champ. */
export function Field({ id, label, error, hint, children }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {error && <p id={`${id}-error`} className="error-text">{error}</p>}
    </div>
  );
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function StatusBadge({ status }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{TRIP_STATUS_LABELS[status] ?? status}</span>;
}

const oneDecimal = new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** « ★ 4,6 (12 avis) » ou « Aucun avis » (US-09). */
export function RatingBadge({ rating }) {
  if (!rating || rating.count === 0) return <span className="rating rating-none">Aucun avis</span>;
  return (
    <span className="rating" aria-label={`Note moyenne ${oneDecimal.format(rating.average)} sur 5, ${rating.count} avis`}>
      <span aria-hidden="true">★</span> {oneDecimal.format(rating.average)} <span className="hint">({rating.count} avis)</span>
    </span>
  );
}

export function BookingBadge({ status }) {
  return <span className={`badge booking-${status.toLowerCase()}`}>{BOOKING_STATUS_LABELS[status] ?? status}</span>;
}

/** Historique des statuts d'une réservation, dans une zone repliable. */
export function BookingHistory({ history }) {
  if (!history?.length) return null;
  return (
    <details className="history">
      <summary>Historique ({history.length})</summary>
      <ol>
        {history.map((h, i) => (
          <li key={i}>
            <time dateTime={h.at}>{formatShortDate(h.at)}</time> —{' '}
            {h.from ? `${BOOKING_STATUS_LABELS[h.from]} → ` : ''}
            <strong>{BOOKING_STATUS_LABELS[h.to]}</strong>
            {h.actor && <span className="hint"> par {h.actor}</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function TripCard({ trip }) {
  return (
    <article className="card trip-card">
      <div className="trip-head">
        <h3>
          <Link to={`/trajets/${trip.id}`}>
            {trip.origin.name} → {trip.destination.name}
          </Link>
        </h3>
        <StatusBadge status={trip.status} />
      </div>
      <p className="trip-date">{formatDate(trip.departAt)}</p>
      <dl className="trip-facts">
        <div><dt>Places libres</dt><dd>{trip.seatsAvailable} / {trip.seatsOffered}</dd></div>
        <div><dt>Contribution suggérée</dt><dd>{formatMoney(trip.contribution)}</dd></div>
        <div><dt>Distance</dt><dd>{trip.distanceKm} km</dd></div>
        <div><dt>Conducteur</dt><dd>{trip.driver.firstName} {trip.driver.lastName} <RatingBadge rating={trip.driver.rating} /></dd></div>
      </dl>
    </article>
  );
}
