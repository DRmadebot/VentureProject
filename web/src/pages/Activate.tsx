import React, { useState } from 'react';
import { useRouter } from '../router';
import { useAuth } from '../auth-context';
import { api, ApiError } from '../api';

export function Activate() {
  const { navigate } = useRouter();
  const { setMe } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const me = await api.activate(token, email, password);
      setMe(me);
      navigate('/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="center-page">
        <div className="container-narrow">
          <div className="form-error">This invite link is missing its token. Ask your accountant to resend it.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="center-page">
      <div className="container-narrow">
        <div className="eyebrow">Activate your login</div>
        <h1 style={{ fontSize: 28, marginBottom: 8 }}>Set up your account</h1>
        <p className="form-note" style={{ marginBottom: 24 }}>
          Your accountant added your business to Venture. Choose your login email and a
          password to see your compliance status any time.
        </p>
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
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'Activating…' : 'Activate account'}
          </button>
        </form>
      </div>
    </div>
  );
}
