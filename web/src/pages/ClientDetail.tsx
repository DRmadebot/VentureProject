import React, { useEffect, useState } from 'react';
import { Link } from '../router';
import { api, ApiError, ClientRecord, ComplianceItem, ComplianceItemInput, certificateUrl, AiExtraction, SuggestionsResponse, ActivityEntry } from '../api';
import { StatusBadge, LoginStatusBadge } from '../components/Shared';
import { CertificateField, CertificateFieldValue, ExistingCertificate } from '../components/CertificateField';
import { AiExtractionReview, AiInsightCard } from '../components/AiComponents';
import { SuggestionsCard } from '../components/SuggestionsCard';
import { ActivityLog } from '../components/ActivityLog';

export function ClientDetail({ clientId }: { clientId: number }) {
  const [client, setClient] = useState<ClientRecord | null>(null);
  const [items, setItems] = useState<ComplianceItem[] | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[] | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showItemForm, setShowItemForm] = useState(false);
  const [prefillItem, setPrefillItem] = useState<{ name?: string; category?: string } | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<ComplianceItem | null>(null);

  function load() {
    api.getClient(clientId).then(setClient).catch((e) => setError(e.message));
    api
      .listItems(clientId)
      .then((rows) => rows.slice().sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry))
      .then(setItems)
      .catch((e) => setError(e.message));
    api.clientSuggestions(clientId).then(setSuggestions).catch(() => {});
    api.clientActivity(clientId).then(setActivity).catch(() => {});
  }

  useEffect(load, [clientId]);

  async function handleInvite() {
    setError(null);
    try {
      const res = await api.inviteClient(clientId);
      setInviteUrl(`${window.location.origin}${res.inviteUrl}`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create invite.');
    }
  }

  async function handleDeleteItem(itemId: number) {
    if (!confirm('Delete this compliance item?')) return;
    await api.deleteItem(clientId, itemId);
    load();
  }

  function handleAddFromSuggestion(name?: string, category?: string) {
    setPrefillItem({ name, category });
    setShowItemForm(true);
  }

  if (error && !client) return <div className="container"><div className="form-error">{error}</div></div>;
  if (!client) return <div className="container">Loading…</div>;

  return (
    <div className="container">
      <div className="crumb">
        <Link to="/clients">Clients</Link> / {client.businessName}
      </div>

      <div className="card card-pad" style={{ marginBottom: 24 }}>
        <div className="section-head">
          <div>
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>{client.businessName}</h2>
            <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
              {client.registrationId && <span className="num">{client.registrationId}</span>}
              {client.businessType && <span> · {client.businessType}</span>}
              {client.industry && <span> · {client.industry}</span>}
              {client.location && <span> · {client.location}</span>}
              {client.contactPerson && <span> · {client.contactPerson}</span>}
              {client.contactEmail && <span> · {client.contactEmail}</span>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <LoginStatusBadge status={client.loginStatus} />
            {client.loginStatus === 'not_invited' && (
              <button className="btn btn-secondary" onClick={handleInvite}>
                Invite client
              </button>
            )}
            {client.loginStatus === 'invited' && (
              <button className="btn btn-secondary" onClick={handleInvite}>
                Resend invite
              </button>
            )}
          </div>
        </div>
        {inviteUrl && (
          <div className="form-note" style={{ marginTop: 12, wordBreak: 'break-all' }}>
            Invite link ready — share it with your client:<br />
            <code style={{ fontFamily: 'var(--font-mono)' }}>{inviteUrl}</code>
          </div>
        )}
      </div>

      {error && <div className="form-error">{error}</div>}

      {suggestions && <SuggestionsCard data={suggestions} onAddCompliance={handleAddFromSuggestion} />}

      <div className="section-head">
        <h2 style={{ fontSize: 20 }}>Compliance items</h2>
        <button className="btn btn-primary" onClick={() => setShowItemForm(true)}>
          Add item
        </button>
      </div>

      <div className="card">
        {items === null ? (
          <div className="card-pad">Loading…</div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <h3>No compliance items yet</h3>
            <p>Add this client's licenses, registrations, or certificates with their expiry dates to start tracking them.</p>
            <button className="btn btn-primary" onClick={() => setShowItemForm(true)}>
              Add first item
            </button>
          </div>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th style={{ paddingLeft: 20 }}>Item</th>
                <th>Issued</th>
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
                        href={certificateUrl('client', item.id, clientId)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ marginLeft: 8, fontSize: 12, color: 'var(--brand)', fontWeight: 600 }}
                        title="View certificate"
                      >
                        📎
                      </a>
                    )}
                  </td>
                  <td className="num">{item.issueDate || '—'}</td>
                  <td className="num">
                    {item.expiryDate}
                    <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{item.daysLabel}</div>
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

      {showItemForm && (
        <ItemModal
          clientId={clientId}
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
          clientId={clientId}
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
  clientId,
  item,
  prefill,
  onClose,
  onSaved,
}: {
  clientId: number;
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
          viewUrl: certificateUrl('client', item.id, clientId),
          downloadUrl: certificateUrl('client', item.id, clientId, true),
        }
      : null;

  // Feature 3/4 — the AI's output is only ever a suggestion: it fills in
  // fields the user hasn't already typed something into, and never
  // silently overwrites anything. The user reviews and can edit everything
  // below before Save is what actually persists it.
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
        await api.updateItem(clientId, item.id, input);
      } else {
        await api.createItem(clientId, input);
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
