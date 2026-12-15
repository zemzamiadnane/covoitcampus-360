// Évaluations (US-09) et signalements (US-10) : composants partagés entre passager et conducteur.
import { useState } from 'react';
import { api } from './api.js';
import { Alert } from './components.jsx';

export { RatingBadge } from './components.jsx';

/** Note déjà donnée : « Votre note : ★★★★☆ ». */
export function GivenRating({ score }) {
  return (
    <p className="hint">
      Votre note : <span className="stars" aria-label={`${score} sur 5`}>{'★'.repeat(score)}{'☆'.repeat(5 - score)}</span>
    </p>
  );
}

/** Formulaire d'évaluation d'une réservation effectuée. `who` = nom de la personne évaluée. */
export function RatingForm({ bookingId, who, onDone }) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!score) {
      setError('Choisissez une note de 1 à 5.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`/bookings/${bookingId}/rating`, { method: 'POST', body: { score, comment: comment.trim() || undefined } });
      await onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="feedback-form" onSubmit={submit} noValidate>
      <fieldset>
        <legend>Évaluer {who}</legend>
        <div className="star-input" role="radiogroup" aria-label="Note de 1 à 5">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={n <= score ? 'on' : ''}>
              <input type="radio" name={`score-${bookingId}`} value={n} checked={score === n} onChange={() => setScore(n)} />
              <span aria-hidden="true">★</span>
              <span className="visually-hidden">{n} sur 5</span>
            </label>
          ))}
        </div>
        <label htmlFor={`comment-${bookingId}`} className="visually-hidden">Commentaire (facultatif)</label>
        <textarea id={`comment-${bookingId}`} rows={2} maxLength={500} placeholder="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} />
      </fieldset>
      <Alert>{error}</Alert>
      <button type="submit" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer mon évaluation'}</button>
    </form>
  );
}

/** Lien « Signaler un problème » qui déplie un court formulaire. */
export function ReportLink({ bookingId, who }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState({ kind: 'error', text: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage({ kind: 'error', text: '' });
    try {
      await api(`/bookings/${bookingId}/report`, { method: 'POST', body: { reason } });
      setSent(true);
      setMessage({ kind: 'success', text: 'Signalement envoyé. L\'équipe de modération va l\'examiner.' });
    } catch (err) {
      setMessage({ kind: 'error', text: err.fieldErrors?.().reason ?? err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="link-button report-link" onClick={() => setOpen(true)}>
        Signaler un problème avec {who}
      </button>
    );
  }
  return (
    <form className="feedback-form" onSubmit={submit} noValidate>
      <label htmlFor={`reason-${bookingId}`}>Que s'est-il passé avec {who} ?</label>
      <textarea id={`reason-${bookingId}`} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={sent} />
      <p className="hint">10 caractères au minimum. Seule l'équipe de modération lit les signalements.</p>
      <Alert kind={message.kind}>{message.text}</Alert>
      {!sent && (
        <div className="actions-left">
          <button type="submit" className="button-danger" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le signalement'}</button>
          <button type="button" className="button-secondary" onClick={() => setOpen(false)}>Annuler</button>
        </div>
      )}
    </form>
  );
}
