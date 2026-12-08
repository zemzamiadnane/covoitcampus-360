import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { Alert, Field } from '../components.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', isDriver: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onChange = (e) => {
    const { name, type, checked, value } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setErrors({});
    const body = { ...form, phone: form.phone.trim() || undefined };
    try {
      await register(body);
      navigate(form.isDriver ? '/profil' : '/', { replace: true, state: { welcome: true } });
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    } finally {
      setBusy(false);
    }
  }

  const field = (name, label, props = {}, hint) => (
    <Field id={name} label={label} error={errors[name]} hint={hint}>
      {(p) => <input {...p} name={name} value={form[name]} onChange={onChange} {...props} />}
    </Field>
  );

  return (
    <section className="card narrow">
      <h1>Inscription</h1>
      <Alert>{error}</Alert>
      <form onSubmit={onSubmit} noValidate>
        <div className="row">
          {field('firstName', 'Prénom', { autoComplete: 'given-name', required: true })}
          {field('lastName', 'Nom', { autoComplete: 'family-name', required: true })}
        </div>
        {field('email', 'Courriel', { type: 'email', autoComplete: 'email', required: true })}
        {field('phone', 'Téléphone (facultatif)', { type: 'tel', autoComplete: 'tel' }, 'Visible seulement par les personnes dont vous acceptez la réservation.')}
        {field('password', 'Mot de passe', { type: 'password', autoComplete: 'new-password', required: true }, 'Au moins 8 caractères, avec une lettre et un chiffre.')}
        <div className="checkbox">
          <input id="isDriver" name="isDriver" type="checkbox" checked={form.isDriver} onChange={onChange} />
          <label htmlFor="isDriver">Je veux aussi offrir des trajets comme conducteur</label>
        </div>
        <button type="submit" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte'}</button>
      </form>
      <p>Déjà inscrit ? <Link to="/connexion">Connectez-vous</Link></p>
    </section>
  );
}
