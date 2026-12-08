import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { Alert, Field } from '../components.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(form);
      navigate(location.state?.from ?? '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <h1>Connexion</h1>
      <Alert>{error}</Alert>
      <form onSubmit={onSubmit} noValidate>
        <Field id="email" label="Courriel">
          {(p) => <input {...p} name="email" type="email" autoComplete="email" required value={form.email} onChange={onChange} />}
        </Field>
        <Field id="password" label="Mot de passe">
          {(p) => <input {...p} name="password" type="password" autoComplete="current-password" required value={form.password} onChange={onChange} />}
        </Field>
        <button type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <p>Pas encore de compte ? <Link to="/inscription">Inscrivez-vous</Link></p>
    </section>
  );
}
