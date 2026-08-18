import React, { useState } from 'react';
import { useRouter } from '../router';
import { useAuth } from '../auth-context';
import { api, ApiError } from '../api';

export function BusinessSetup() {
  const { navigate } = useRouter();
  const { setMe, me } = useAuth();

  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState(me?.email || '');
  const [contactPhone, setContactPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const business = await api.createMyBusiness({
        businessName,
        businessType,
        industry,
        location,
        contactPerson,
        contactEmail,
        contactPhone,
      });
      setMe({ ...me!, businessId: business.id, businessName: business.businessName });
      navigate('/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-page">
      <div className="container-narrow">
        <div className="eyebrow">Almost there</div>
        <h1 style={{ fontSize: 26, marginBottom: 8 }}>Set up your business</h1>
        <p className="form-note" style={{ marginBottom: 24 }}>
          This is the business you'll track compliance for. You can update these details any time.
        </p>
        {error && <div className="form-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="businessName">Business name</label>
            <input id="businessName" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="businessType">Business type</label>
            <input
              id="businessType"
              placeholder="e.g. Private Limited, Proprietorship, Partnership"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="industry">Industry</label>
            <input
              id="industry"
              placeholder="e.g. Textiles, Manufacturing, Retail"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="location">Location</label>
            <input id="location" placeholder="City, State" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="contactPerson">Contact person</label>
            <input id="contactPerson" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="contactEmail">Contact email</label>
            <input
              id="contactEmail"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="contactPhone">Contact phone</label>
            <input id="contactPhone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'Setting up…' : 'Create business'}
          </button>
        </form>
      </div>
    </div>
  );
}
