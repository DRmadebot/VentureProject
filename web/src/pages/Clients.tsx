import React, { useEffect, useState } from 'react';
import { useRouter } from '../router';
import { api, ApiError, ClientRecord } from '../api';
import { LoginStatusBadge } from '../components/Shared';

export function Clients() {
  const { navigate } = useRouter();
  const [clients, setClients] = useState<ClientRecord[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    api.listClients().then(setClients).catch((e) => setError(e.message));
  }

  useEffect(load, []);

  return (
    <div className="container">
      <div className="section-head">
        <h2 style={{ fontSize: 26 }}>Clients</h2>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}>
          Add client
        </button>
      </div>

      {error && <div className="form-error">{error}</div>}

      <div className="card">
        {clients === null ? (
          <div className="card-pad">Loading…</div>
        ) : clients.length === 0 ? (
          <div className="empty-state">
            <h3>No clients yet</h3>
            <p>Add your first client to start tracking their licenses and certificates. You can invite them to their own login any time after.</p>
            <button className="btn btn-primary" onClick={() => setShowForm(true)}>
              Add your first client
            </button>
          </div>
        ) : (
          <table className="ledger" style={{ padding: '4px 0' }}>
            <thead>
              <tr>
                <th style={{ paddingLeft: 20 }}>Business</th>
                <th>Registration ID</th>
                <th>Contact</th>
                <th style={{ paddingRight: 20 }}>Login</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => navigate(`/clients/${c.id}`)}>
                  <td style={{ paddingLeft: 20, fontWeight: 600 }}>{c.businessName}</td>
                  <td className="num">{c.registrationId || '—'}</td>
                  <td>{c.contactPerson || c.contactEmail || '—'}</td>
                  <td style={{ paddingRight: 20 }}>
                    <LoginStatusBadge status={c.loginStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && <AddClientModal onClose={() => setShowForm(false)} onCreated={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

function AddClientModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [registrationId, setRegistrationId] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.createClient({
        businessName,
        businessType,
        industry,
        location,
        registrationId,
        contactPerson,
        contactEmail,
        contactPhone,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add client.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 18 }}>Add a client</h3>
        {error && <div className="form-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="businessName">Business name</label>
            <input id="businessName" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="businessType">Business type</label>
            <input id="businessType" placeholder="e.g. Private Limited" value={businessType} onChange={(e) => setBusinessType(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="industry">Industry</label>
            <input id="industry" placeholder="e.g. Textiles" value={industry} onChange={(e) => setIndustry(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="location">Location</label>
            <input id="location" placeholder="City, State" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="registrationId">GSTIN / MSME registration ID</label>
            <input id="registrationId" value={registrationId} onChange={(e) => setRegistrationId(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="contactPerson">Contact person</label>
            <input id="contactPerson" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="contactEmail">Contact email</label>
            <input id="contactEmail" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="contactPhone">Contact phone</label>
            <input id="contactPhone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} style={{ flex: 1 }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
              {busy ? 'Adding…' : 'Add client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
