import React, { useRef, useState, useEffect } from 'react';
import { ACCEPTED_CERTIFICATE_TYPES, MAX_CERTIFICATE_BYTES, CertificatePayload, fileToCertificatePayload, api, ApiError, AiExtraction } from '../api';

const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';

export interface ExistingCertificate {
  originalName: string | null;
  mimeType: string | null;
  viewUrl: string;
  downloadUrl: string;
}

export type CertificateFieldValue =
  | { kind: 'unchanged' }
  | { kind: 'removed' }
  | { kind: 'new'; payload: CertificatePayload; previewUrl: string | null; fileName: string; mimeType: string };

export function CertificateField({
  existing,
  value,
  onChange,
  onAnalyzed,
}: {
  existing: ExistingCertificate | null;
  value: CertificateFieldValue;
  onChange: (value: CertificateFieldValue) => void;
  /** Feature 2/3 — called with the AI extraction result once analysis completes. Omit to hide the Analyze button entirely. */
  onAnalyzed?: (extraction: AiExtraction) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Revoke object URLs we created so we don't leak memory across selections.
  useEffect(() => {
    return () => {
      if (value.kind === 'new' && value.previewUrl) URL.revokeObjectURL(value.previewUrl);
    };
  }, [value]);

  async function handleFile(file: File) {
    setError(null);
    setAnalyzeError(null);
    if (!ACCEPTED_CERTIFICATE_TYPES.includes(file.type)) {
      setError('Unsupported file type. Use JPG, PNG, WEBP, or PDF.');
      return;
    }
    if (file.size > MAX_CERTIFICATE_BYTES) {
      setError(`File is too large. Maximum size is ${MAX_CERTIFICATE_BYTES / (1024 * 1024)}MB.`);
      return;
    }
    const payload = await fileToCertificatePayload(file);
    const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    onChange({ kind: 'new', payload, previewUrl, fileName: file.name, mimeType: file.type });
  }

  async function handleAnalyze() {
    if (value.kind !== 'new' || !onAnalyzed) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const extraction = await api.analyzeCertificate(value.payload);
      onAnalyzed(extraction);
    } catch (err) {
      setAnalyzeError(err instanceof ApiError ? err.message : 'Could not analyze this certificate.');
    } finally {
      setAnalyzing(false);
    }
  }

  const showingExisting = value.kind === 'unchanged' && !!existing;
  const showingNew = value.kind === 'new';
  const showingNothing = !showingExisting && !showingNew;

  return (
    <div className="field">
      <label>Certificate / Document</label>
      {error && <div className="form-error" style={{ marginBottom: 8 }}>{error}</div>}

      {showingNothing && (
        <div className="cert-empty">
          <span>No certificate uploaded</span>
          <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()}>
            Upload certificate
          </button>
        </div>
      )}

      {showingExisting && existing && (
        <div className="cert-preview-row">
          {existing.mimeType?.startsWith('image/') ? (
            <img src={existing.viewUrl} alt="Certificate preview" className="cert-thumb" />
          ) : (
            <div className="cert-thumb cert-thumb-pdf">PDF</div>
          )}
          <div className="cert-meta">
            <div className="cert-name">{existing.originalName || 'Certificate'}</div>
            <div className="cert-links">
              <a href={existing.viewUrl} target="_blank" rel="noreferrer">
                View certificate
              </a>
              <a href={existing.downloadUrl}>Download</a>
              <button type="button" className="btn-ghost btn" onClick={() => onChange({ kind: 'removed' })}>
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {showingNew && value.kind === 'new' && (
        <div className="cert-preview-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div style={{ display: 'flex', gap: 14 }}>
            {value.previewUrl ? (
              <img src={value.previewUrl} alt="Selected certificate preview" className="cert-thumb" />
            ) : (
              <div className="cert-thumb cert-thumb-pdf">PDF</div>
            )}
            <div className="cert-meta">
              <div className="cert-name">{value.fileName}</div>
              <div className="cert-links">
                <button type="button" className="btn-ghost btn" onClick={() => inputRef.current?.click()}>
                  Replace
                </button>
                <button type="button" className="btn-ghost btn" onClick={() => onChange({ kind: existing ? 'removed' : 'unchanged' })}>
                  Remove
                </button>
              </div>
            </div>
          </div>
          {onAnalyzed && (
            <div className="analyze-row">
              <button type="button" className="btn btn-secondary" onClick={handleAnalyze} disabled={analyzing}>
                {analyzing ? (
                  <>
                    <span className="spinner" /> Analyzing certificate...
                  </>
                ) : (
                  'Analyze Certificate'
                )}
              </button>
            </div>
          )}
          {analyzeError && <div className="form-error" style={{ marginTop: 8 }}>{analyzeError}</div>}
        </div>
      )}

      {value.kind === 'removed' && (
        <div className="cert-empty">
          <span>Certificate will be removed on save</span>
          <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()}>
            Upload certificate
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = '';
        }}
      />
      <div className="form-note">Optional. JPG, PNG, WEBP, or PDF, up to 5MB.</div>
    </div>
  );
}
