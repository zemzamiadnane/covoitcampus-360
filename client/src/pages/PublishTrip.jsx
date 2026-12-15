import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';
import { Alert, Field } from '../components.jsx';

const WEEKDAYS = [
  [1, 'Lun', 'lundi'],
  [2, 'Mar', 'mardi'],
  [3, 'Mer', 'mercredi'],
  [4, 'Jeu', 'jeudi'],
  [5, 'Ven', 'vendredi'],
  [6, 'Sam', 'samedi'],
  [7, 'Dim', 'dimanche'],
];

/** Date locale « AAAA-MM-JJ » dans `days` jours. */
function localDateIn(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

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
    recurring: false,
    daysOfWeek: [1, 2, 3, 4, 5],
    departTime: '07:30',
    untilDate: localDateIn(28),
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

  const onChange = (e) => {
    const { name, type, checked, value } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  const toggleDay = (day) =>
    setForm({
      ...form,
      daysOfWeek: form.daysOfWeek.includes(day) ? form.daysOfWeek.filter((d) => d !== day) : [...form.daysOfWeek, day].sort(),
    });

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setErrors({});
    const common = {
      originZoneId: Number(form.originZoneId),
      destZoneId: Number(form.destZoneId),
      seatsOffered: Number(form.seatsOffered),
      contribution: Number(form.contribution),
      meetingPoint: form.meetingPoint,
      notes: form.notes.trim() || undefined,
    };
    try {
      if (form.recurring) {
        const result = await api('/trips/recurring', {
          method: 'POST',
          body: { ...common, daysOfWeek: form.daysOfWeek, departTime: form.departTime, untilDate: form.untilDate },
        });
        navigate('/mes-trajets', { state: { created: result.count } });
      } else {
        const trip = await api('/trips', {
          method: 'POST',
          body: { ...common, departAt: new Date(form.departAt).toISOString() },
        });
        navigate(`/trajets/${trip.id}`, { state: { created: true } });
      }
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
        <div className="checkbox">
          <input id="recurring" name="recurring" type="checkbox" checked={form.recurring} onChange={onChange} />
          <label htmlFor="recurring">Trajet récurrent (le même trajet plusieurs jours par semaine)</label>
        </div>
        {form.recurring ? (
          <>
            <fieldset aria-describedby={errors.daysOfWeek ? 'days-error' : undefined}>
              <legend>Jours de départ</legend>
              <div className="day-picker">
                {WEEKDAYS.map(([day, short, long]) => (
                  <label key={day} className={form.daysOfWeek.includes(day) ? 'on' : ''}>
                    <input type="checkbox" checked={form.daysOfWeek.includes(day)} onChange={() => toggleDay(day)} />
                    <span aria-hidden="true">{short}</span>
                    <span className="visually-hidden">{long}</span>
                  </label>
                ))}
              </div>
              {errors.daysOfWeek && <p id="days-error" className="error-text">{errors.daysOfWeek}</p>}
            </fieldset>
            <div className="row">
              <Field id="departTime" label="Heure de départ" error={errors.departTime}>
                {(p) => <input {...p} name="departTime" type="time" value={form.departTime} onChange={onChange} required />}
              </Field>
              <Field id="untilDate" label="Jusqu'au" error={errors.untilDate} hint="60 jours au maximum.">
                {(p) => <input {...p} name="untilDate" type="date" value={form.untilDate} min={localDateIn(0)} max={localDateIn(59)} onChange={onChange} required />}
              </Field>
            </div>
          </>
        ) : (
          <Field id="departAt" label="Date et heure de départ" error={errors.departAt} hint="Au moins 30 minutes à l'avance, au plus 60 jours.">
            {(p) => <input {...p} name="departAt" type="datetime-local" value={form.departAt} onChange={onChange} required />}
          </Field>
        )}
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
        <button type="submit" disabled={busy}>
          {busy ? 'Publication…' : form.recurring ? 'Publier les trajets récurrents' : 'Publier le trajet'}
        </button>
      </form>
    </section>
  );
}
