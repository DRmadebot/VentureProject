import React, { useEffect, useState } from 'react';
import { useRouter } from '../router';
import {
  api,
  ApiError,
  ClientRecord,
  ComplianceItem,
  ComplianceItemInput,
  certificateUrl,
  AiExtraction,
  exportCsvUrl,
  HealthSummary,
  AccountSummary,
  SuggestionsResponse,
  ActivityEntry,
} from '../api';
import { StatusBadge } from '../components/Shared';
import { CertificateField, CertificateFieldValue, ExistingCertificate } from '../components/CertificateField';
import { AiExtractionReview, AiInsightCard, HealthSummaryCard } from '../components/AiComponents';
import { SuggestionsCard } from '../components/SuggestionsCard';
import { ActivityLog } from '../components/ActivityLog';

export function Portal() {
  const { navigate } = useRouter();
  const [business, setBusiness] = useState<ClientRecord | null>(null);
  const [items, setItems] = useState<ComplianceItem[] | null>(null);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[] | null>(null);
  const [notSetUp, setNotSetUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showItemForm, setShowItemForm] = useState(false);
  const [prefillItem, setPrefillItem] = useState<{ name?: string; category?: string } | null>(null);
  const [editingItem, setEditingItem] = useState<ComplianceItem | null>(null);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [showActivity, setShowActivity] = useState(false);

  function load() {
    api
      .getMyBusiness()
      .then((b) => {
        setBusiness(b);
        return api.listMyItems();
      })
      .then((rows) => setItems(rows.slice().sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry)))
      .catch((e) => {
        if (e instanceof ApiError && e.message === 'not_set_up') {
          setNotSetUp(true);
        } else {
          setError(e.message);
        }
      });
    api.myBusinessHealth().then(setHealth).catch(() => {});
    api.getAccount().then(setAccount).catch(() => {});
    api.myBusinessSuggestions().then(setSuggestions).catch(() => {});
    api.myBusinessActivity().then(setActivity).catch(() => {});
  }

  useEffect(load, []);

  useEffect(() => {
    if (notSetUp) navigate('/business-setup');
  }, [notSetUp]);

  async function handleDeleteItem(itemId: number) {
    if (!confirm('Delete this compliance item?')) return;
    await api.deleteMyItem(itemId);
    load();
  }

  function handleAddFromSuggestion(name?: string, category?: string) {
    setPrefillItem({ name, category });
    setShowItemForm(true);
  }

  if (notSetUp) return <div className="container">Redirecting…</div>;
  if (error) return <div className="container"><div className="form-error">{error}</div></div>;
  if (!business || items === null) return <div className="container">Loading…</div>;

  const total = items.length;
  const activeCount = items.filter((i) => i.status === 'active').length;
  const soonCount = items.filter((i) => i.status === 'expiring_soon').length;
  const expiredCount = items.filter((i) => i.status === 'expired').length;

  return (
    <div className="container">
      <div className="eyebrow">Your business</div>
      <div className="section-head">
        <h1 style={{ fontSize: 26, marginBottom: 0 }}>{business.businessName}</h1>
      </div>
      <p className="form-note" style={{ marginBottom: 24 }}>
        {business.registrationId && <span className="num">{business.registrationId}</span>}
        {business.businessType && <span> · {business.businessType}</span>}
        {business.industry && <span> · {business.industry}</span>}
        {business.location && <span> · {business.location}</span>}
      </p>

      <div className="stat-row stat-row-4">
        <div className="stat-tile">
          <div className="stat-label">Total items</div>
          <div className="stat-value">{total}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Active</div>
          <div className="stat-value" style={{ color: 'var(--active)' }}>{activeCount}</div>
        </div>
        <div className="stat-tile warn">
          <div className="stat-label">Expiring soon</div>
          <div className="stat-value">{soonCount}</div>
        </div>
        <div className="stat-tile danger">
          <div className="stat-label">Expired</div>
          <div className="stat-value">{expiredCount}</div>
        </div>
      </div>

      {health && <HealthSummaryCard title="Compliance Health" health={health} />}

      {suggestions && <SuggestionsCard data={suggestions} onAddCompliance={handleAddFromSuggestion} />}

      {error && <div className="form-error">{error}</div>}

      <div className="section-head">
        <h2 style={{ fontSize: 20 }}>Compliance</h2>
        <div style={{ display: 'flex', gap: 10 }}>
          {account && (
            account.limits.csvExport ? (
              <a href={exportCsvUrl.owner} className="btn btn-secondary">
                Export CSV
              </a>
            ) : (
              <button className="btn btn-secondary" onClick={() => navigate('/plan')} title="Upgrade to Pro to export">
                Export CSV 🔒
              </button>
            )
          )}
          <button className="btn btn-primary" onClick={() => setShowItemForm(true)}>
            Add compliance item
          </button>
        </div>
      </div>

      <div className="card">
        {items.length === 0 ? (
          <div className="empty-state">
            <h3>No compliance items yet</h3>
            <p>Add your licenses, registrations, or certificates with their expiry dates to start tracking them.</p>
            <button className="btn btn-primary" onClick={() => setShowItemForm(true)}>
              Add first item
            </button>
          </div>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th style={{ paddingLeft: 20 }}>Item</th>
                <th>Expires</th>
                <th>Status</th>
                <th style={{ paddingRight: 20 }}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td style={{ paddingLeft: 20, fontWeight: 600 }}>
                    {item.name}
                    {item.hasCertificate && (
                      <a
                        href={certificateUrl('business', item.id)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ marginLeft: 8, fontSize: 12, color: 'var(--brand)', fontWeight: 600 }}
                      >
                        📎
                      </a>
                    )}
                  </td>
                  <td className="num">
                    {item.expiryDate}
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{item.daysLabel}</div>
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                  <td style={{ paddingRight: 20, textAlign: 'right' }}>
                    <button className="btn-ghost btn" onClick={() => setEditingItem(item)}>
                      Edit
                    </button>
                    <button className="btn-ghost btn" onClick={() => handleDeleteItem(item.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card card-pad" style={{ marginTop: 24 }}>
        <div className="section-head">
          <h2 style={{ fontSize: 16 }}>Activity</h2>
          <button className="btn-ghost btn" onClick={() => setShowActivity((s) => !s)}>
            {showActivity ? 'Hide' : 'Show'}
          </button>
        </div>
        {showActivity && (activity ? <ActivityLog entries={activity} /> : <p className="form-note">Loading…</p>)}
      </div>

      <div className="card card-pad" style={{ marginTop: 24 }}>
        <div className="section-head">
          <h2 style={{ fontSize: 16 }}>Account</h2>
          <button className="btn-ghost btn" onClick={() => setShowPasswordForm((s) => !s)}>
            {showPasswordForm ? 'Cancel' : 'Change password'}
          </button>
        </div>
        <div style={{ fontSize: 14, color: 'var(--muted)' }}>
          Contact: {business.contactEmail || '—'} {business.contactPhone ? `· ${business.contactPhone}` : ''}
        </div>
        {showPasswordForm && <ChangePasswordForm onDone={() => setShowPasswordForm(false)} />}
      </div>

      {showItemForm && (
        <ItemModal
          prefill={prefillItem}
          onClose={() => {
            setShowItemForm(false);
            setPrefillItem(null);
          }}
          onSaved={() => {
            setShowItemForm(false);
            setPrefillItem(null);
            load();
          }}
        />
      )}
      {editingItem && (
        <ItemModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ItemModal({
  item,
  prefill,
  onClose,
  onSaved,
}: {
  item?: ComplianceItem;
  prefill?: { name?: string; category?: string } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(item?.name || prefill?.name || '');
  const [issueDate, setIssueDate] = useState(item?.issueDate || '');
  const [expiryDate, setExpiryDate] = useState(item?.expiryDate || '');
  const [notes, setNotes] = useState(item?.notes || '');
  const [category, setCategory] = useState(item?.category || prefill?.category || '');
  const [certValue, setCertValue] = useState<CertificateFieldValue>({ kind: 'unchanged' });
  const [aiExtraction, setAiExtraction] = useState<AiExtraction | null>(null);
  const [extractedDocumentType, setExtractedDocumentType] = useState(item?.extractedDocumentType || '');
  const [extractedCertificateNumber, setExtractedCertificateNumber] = useState(item?.extractedCertificateNumber || '');
  const [extractedIssuingAuthority, setExtractedIssuingAuthority] = useState(item?.extractedIssuingAuthority || '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const existingCert: ExistingCertificate | null =
    item && item.hasCertificate
      ? {
          originalName: item.certificateOriginalName,
          mimeType: item.certificateMimeType,
          viewUrl: certificateUrl('business', item.id),
          downloadUrl: certificateUrl('business', item.id, undefined, true),
        }
      : null;

  function handleAnalyzed(extraction: AiExtraction) {
    setAiExtraction(extraction);
    if (!name && extraction.documentType) setName(extraction.documentType);
    if (!issueDate && extraction.issueDate) setIssueDate(extraction.issueDate);
    if (!expiryDate && extraction.expiryDate) setExpiryDate(extraction.expiryDate);
    if (!category && extraction.complianceCategory) setCategory(extraction.complianceCategory);
    if (!extractedDocumentType && extraction.documentType) setExtractedDocumentType(extraction.documentType);
    if (!extractedCertificateNumber && extraction.certificateNumber) setExtractedCertificateNumber(extraction.certificateNumber);
    if (!extractedIssuingAuthority && extraction.issuingAuthority) setExtractedIssuingAuthority(extraction.issuingAuthority);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const input: ComplianceItemInput = {
        name,
        issueDate,
        expiryDate,
        notes,
        category: category || null,
        extractedDocumentType: extractedDocumentType || null,
        extractedCertificateNumber: extractedCertificateNumber || null,
        extractedIssuingAuthority: extractedIssuingAuthority || null,
      };
      if (certValue.kind === 'new') input.certificate = certValue.payload;
      else if (certValue.kind === 'removed') input.certificate = null;

      if (item) {
        await api.updateMyItem(item.id, input);
      } else {
        await api.createMyItem(input);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 18 }}>{item ? 'Edit compliance item' : 'Add compliance item'}</h3>
        {error && <div className="form-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <CertificateField existing={existingCert} value={certValue} onChange={setCertValue} onAnalyzed={handleAnalyzed} />
          {aiExtraction && <AiExtractionReview extraction={aiExtraction} />}
          {item && !aiExtraction && <AiInsightCard insight={item.aiInsight} />}
          <div className="field" style={{ marginTop: 18 }}>
            <label htmlFor="name">Name</label>
            <input id="name" required placeholder="e.g. GST Registration" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="issueDate">Issue date</label>
            <input id="issueDate" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="expiryDate">Expiry date</label>
            <input id="expiryDate" type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="category">Category</label>
            <input id="category" placeholder="e.g. Tax, Safety, Environmental" value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} style={{ flex: 1 }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
              {busy ? 'Saving…' : item ? 'Save changes' : 'Add item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setOk(true);
      setTimeout(onDone, 1200);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: 16 }}>
      {error && <div className="form-error">{error}</div>}
      {ok && <div className="form-note" style={{ color: 'var(--active)' }}>Password updated.</div>}
      <div className="field">
        <label htmlFor="currentPassword">Current password</label>
        <input
          id="currentPassword"
          type="password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="newPassword">New password</label>
        <input
          id="newPassword"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
      </div>
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? 'Updating…' : 'Update password'}
      </button>
    </form>
  );
}
