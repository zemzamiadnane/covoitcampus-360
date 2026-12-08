import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';
import { Alert, Field } from '../components.jsx';

/** Valeur par défaut du champ datetime-local : demain à 7 h 30, heure locale. */
function tomorrowMorning() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(7, 30, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PublishTrip() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [zones, setZones] = useState([]);
  const [form, setForm] = useState({
    originZoneId: '',
    destZoneId: '',
    departAt: tomorrowMorning(),
    seatsOffered: 1,
    contribution: 0,
    meetingPoint: '',
    notes: '',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/zones').then(setZones).catch((e) => setError(e.message));
  }, []);

  if (!user.vehicle) {
    return (
      <section className="card narrow">
        <h1>Publier un trajet</h1>
        <p>Vous devez d'abord <Link to="/profil">déclarer votre véhicule</Link>.</p>
      </section>
    );
  }

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setErrors({});
    try {
      const trip = await api('/trips', {
        method: 'POST',
        body: {
          originZoneId: Number(form.originZoneId),
          destZoneId: Number(form.destZoneId),
          departAt: new Date(form.departAt).toISOString(),
          seatsOffered: Number(form.seatsOffered),
          contribution: Number(form.contribution),
          meetingPoint: form.meetingPoint,
          notes: form.notes.trim() || undefined,
        },
      });
      navigate(`/trajets/${trip.id}`, { state: { created: true } });
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    } finally {
      setBusy(false);
    }
  }

  const zoneSelect = (name, label) => (
    <Field id={name} label={label} error={errors[name]}>
      {(p) => (
        <select {...p} name={name} value={form[name]} onChange={onChange} required>
          <option value="">Choisir une zone…</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <section className="card narrow">
      <h1>Publier un trajet</h1>
      <Alert>{error}</Alert>
      <form onSubmit={onSubmit} noValidate>
        <div className="row">
          {zoneSelect('originZoneId', 'Départ')}
          {zoneSelect('destZoneId', 'Destination')}
        </div>
        <Field id="departAt" label="Date et heure de départ" error={errors.departAt} hint="Au moins 30 minutes à l'avance, au plus 60 jours.">
          {(p) => <input {...p} name="departAt" type="datetime-local" value={form.departAt} onChange={onChange} required />}
        </Field>
        <div className="row">
          <Field id="seatsOffered" label="Places offertes" error={errors.seatsOffered}>
            {(p) => (
              <select {...p} name="seatsOffered" value={form.seatsOffered} onChange={onChange}>
                {Array.from({ length: user.vehicle.seats }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            )}
          </Field>
          <Field id="contribution" label="Contribution suggérée ($)" error={errors.contribution} hint="Montant indicatif, aucun paiement en ligne.">
            {(p) => <input {...p} name="contribution" type="number" min="0" max="50" step="0.5" value={form.contribution} onChange={onChange} />}
          </Field>
        </div>
        <Field id="meetingPoint" label="Point de rencontre précis" error={errors.meetingPoint} hint="Visible seulement par les passagers que vous acceptez.">
          {(p) => <input {...p} name="meetingPoint" maxLength={200} value={form.meetingPoint} onChange={onChange} required />}
        </Field>
        <Field id="notes" label="Note aux passagers (facultatif)" error={errors.notes}>
          {(p) => <textarea {...p} name="notes" rows={3} maxLength={500} value={form.notes} onChange={onChange} />}
        </Field>
        <button type="submit" disabled={busy}>{busy ? 'Publication…' : 'Publier le trajet'}</button>
      </form>
    </section>
  );
}
