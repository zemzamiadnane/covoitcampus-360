import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';
import { Alert, Field, RatingBadge } from '../components.jsx';

export default function Profile() {
  const { user } = useAuth();
  const location = useLocation();
  return (
    <>
      <h1>Mon profil</h1>
      {location.state?.welcome && !user.vehicle && (
        <Alert kind="info">Bienvenue ! Déclarez votre véhicule ci-dessous pour pouvoir publier des trajets.</Alert>
      )}
      <div className="two-columns">
        <ProfileForm />
        <VehicleForm />
      </div>
      <MyRatings />
    </>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone ?? '',
    ...user.preferences,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState({ kind: 'success', text: '' });

  const onChange = (e) => {
    const { name, type, checked, value } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage({ kind: 'success', text: '' });
    try {
      const updated = await api('/me', {
        method: 'PUT',
        body: {
          firstName: form.firstName,
          lastName: form.lastName,
          phone: form.phone.trim() || null,
          preferences: { nonSmoker: form.nonSmoker, luggage: form.luggage, pets: form.pets },
        },
      });
      setUser(updated);
      setMessage({ kind: 'success', text: 'Profil enregistré.' });
    } catch (err) {
      setErrors(err.fieldErrors?.() ?? {});
      setMessage({ kind: 'error', text: err.message });
    }
  }

  return (
    <section className="card">
      <h2>Informations et préférences</h2>
      <Alert kind={message.kind}>{message.text}</Alert>
      <form onSubmit={onSubmit} noValidate>
        <Field id="firstName" label="Prénom" error={errors.firstName}>
          {(p) => <input {...p} name="firstName" value={form.firstName} onChange={onChange} />}
        </Field>
        <Field id="lastName" label="Nom" error={errors.lastName}>
          {(p) => <input {...p} name="lastName" value={form.lastName} onChange={onChange} />}
        </Field>
        <Field id="phone" label="Téléphone" error={errors.phone} hint="Partagé seulement après acceptation d'une réservation.">
          {(p) => <input {...p} name="phone" type="tel" value={form.phone} onChange={onChange} />}
        </Field>
        <fieldset>
          <legend>Préférences de trajet</legend>
          {[
            ['nonSmoker', 'Non-fumeur'],
            ['luggage', "J'accepte les bagages"],
            ['pets', "J'accepte les animaux"],
          ].map(([name, label]) => (
            <div className="checkbox" key={name}>
              <input id={name} name={name} type="checkbox" checked={form[name]} onChange={onChange} />
              <label htmlFor={name}>{label}</label>
            </div>
          ))}
        </fieldset>
        <button type="submit">Enregistrer le profil</button>
      </form>
    </section>
  );
}

function VehicleForm() {
  const { user, setUser } = useAuth();
  const v = user.vehicle;
  const [form, setForm] = useState({
    make: v?.make ?? '',
    model: v?.model ?? '',
    color: v?.color ?? '',
    plate: v?.plate ?? '',
    seats: v?.seats ?? 3,
    smokingAllowed: v?.smokingAllowed ?? false,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState({ kind: 'success', text: '' });

  const onChange = (e) => {
    const { name, type, checked, value } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage({ kind: 'success', text: '' });
    try {
      const updated = await api('/me/vehicle', { method: 'PUT', body: { ...form, seats: Number(form.seats) } });
      setUser(updated);
      setMessage({ kind: 'success', text: 'Véhicule enregistré. Vous pouvez publier des trajets.' });
    } catch (err) {
      setErrors(err.fieldErrors?.() ?? {});
      setMessage({ kind: 'error', text: err.message });
    }
  }

  const input = (name, label, props = {}) => (
    <Field id={`v-${name}`} label={label} error={errors[name]}>
      {(p) => <input {...p} name={name} value={form[name]} onChange={onChange} {...props} />}
    </Field>
  );

  return (
    <section className="card">
      <h2>Mon véhicule</h2>
      <p className="hint">Déclaration sur l'honneur : aucune vérification officielle du permis ni de l'assurance.</p>
      <Alert kind={message.kind}>{message.text}</Alert>
      <form onSubmit={onSubmit} noValidate>
        <div className="row">
          {input('make', 'Marque')}
          {input('model', 'Modèle')}
        </div>
        <div className="row">
          {input('color', 'Couleur')}
          {input('plate', 'Plaque', { autoCapitalize: 'characters' })}
        </div>
        {input('seats', 'Places passagers', { type: 'number', min: 1, max: 7 })}
        <div className="checkbox">
          <input id="smokingAllowed" name="smokingAllowed" type="checkbox" checked={form.smokingAllowed} onChange={onChange} />
          <label htmlFor="smokingAllowed">Fumer est permis dans le véhicule</label>
        </div>
        <button type="submit">{v ? 'Mettre à jour le véhicule' : 'Déclarer mon véhicule'}</button>
      </form>
    </section>
  );
}

/** Évaluations reçues (US-09) : moyenne et derniers commentaires. */
function MyRatings() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    api(`/users/${user.id}/ratings`).then(setData).catch(() => {});
  }, [user.id]);

  if (!data) return null;
  return (
    <section className="card">
      <h2>Mes évaluations</h2>
      <p><RatingBadge rating={data} /></p>
      {data.comments.length > 0 && (
        <ul className="comment-list">
          {data.comments.map((c, i) => (
            <li key={i}>
              <span className="stars" aria-label={`${c.score} sur 5`}>{'★'.repeat(c.score)}{'☆'.repeat(5 - c.score)}</span>{' '}
              « {c.comment} » <span className="hint">— {c.author}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
