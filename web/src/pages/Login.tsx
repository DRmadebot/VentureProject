import React, { useState } from 'react';
import { Link, useRouter } from '../router';
import { useAuth } from '../auth-context';
import { api, ApiError } from '../api';

export function Login() {
  const { navigate } = useRouter();
  const { setMe } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const me = await api.login(email, password);
      setMe(me);
      navigate(me.role === 'accountant' ? '/dashboard' : '/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-page">
      <div className="container-narrow">
        <div className="eyebrow">Welcome back</div>
        <h1 style={{ fontSize: 28, marginBottom: 24 }}>Log in to Venture</h1>
        {error && <div className="form-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        <p className="form-note" style={{ marginTop: 20 }}>
          New accountant? <Link to="/register">Create an account</Link>
        </p>
        <p className="form-note">
          Client with an invite link? Use the link your accountant sent you to activate your login.
        </p>
      </div>
    </div>
  );
}
