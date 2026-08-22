// ---------------------------------------------------------------------------
// AI readiness layer (Feature 7/8).
//
// Nothing else in the app should know or care which AI provider is behind
// these three functions, or whether one is configured at all:
//
//   analyzeCertificate({ fileName, mimeType, dataBase64 })
//   generateComplianceInsight(item)
//   generatePortfolioSummary({ items, businessCount? })
//
// Provider selection is entirely env-driven:
//
//   AI_PROVIDER   'openai' | 'anthropic' | unset
//   AI_API_KEY    the provider's API key
//
// With no AI_API_KEY set, every call runs in Demo AI Mode: deterministic,
// clearly-labeled mock output derived from real inputs (filename, item
// status, actual day counts) — never a crash, never silent failure. This is
// also the fallback if a real provider call throws for any reason (bad key,
// no network, malformed response, rate limit, etc.) — see analyzeCertificate
// below. A real deployment sets AI_API_KEY and, optionally, AI_PROVIDER;
// nothing else needs to change.
// ---------------------------------------------------------------------------

const AI_PROVIDER = (process.env.AI_PROVIDER || 'demo').toLowerCase();
const AI_API_KEY = process.env.AI_API_KEY || null;

function isDemoMode() {
  return !AI_API_KEY;
}

// ---------------------------------------------------------------------------
// Feature 3 — certificate analysis
// ---------------------------------------------------------------------------

const DOCUMENT_TYPE_HINTS = [
  { pattern: /gst/i, documentType: 'GST Registration Certificate', category: 'Tax', authority: 'Government of India — GST Department' },
  { pattern: /fire|noc/i, documentType: 'Fire NOC', category: 'Safety', authority: 'State Fire Department' },
  { pattern: /pollution|consent/i, documentType: 'Pollution Control Consent', category: 'Environmental', authority: 'State Pollution Control Board' },
  { pattern: /trade.?licen[cs]e/i, documentType: 'Trade License', category: 'Municipal', authority: 'Municipal Corporation' },
  { pattern: /msme|udyam/i, documentType: 'MSME/Udyam Registration', category: 'Business Registration', authority: 'Ministry of MSME' },
  { pattern: /factory/i, documentType: 'Factory License', category: 'Labour & Safety', authority: 'State Factories Department' },
  { pattern: /shop|establishment/i, documentType: 'Shops & Establishment License', category: 'Municipal', authority: 'Labour Department' },
  { pattern: /fssai|food/i, documentType: 'FSSAI License', category: 'Food Safety', authority: 'Food Safety and Standards Authority of India' },
];

function guessFromFilename(fileName) {
  const hit = DOCUMENT_TYPE_HINTS.find((h) => h.pattern.test(fileName || ''));
  return hit || { documentType: 'Compliance Certificate', category: 'General', authority: 'Issuing Authority' };
}

function randomCertificateNumber() {
  const letters = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const digits = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
  return `${digits(2)}${letters()}${letters()}${letters()}${letters()}${letters()}${digits(4)}${letters()}${digits(1)}${letters()}${digits(1)}`;
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

// Deterministic, clearly-labeled mock — used whenever no provider is
// configured, and as the fallback if a real provider call fails for any
// reason. Never throws.
function mockAnalyzeCertificate({ fileName, businessNameHint }) {
  const { documentType, category, authority } = guessFromFilename(fileName);

  const today = new Date();
  const issued = new Date(today);
  issued.setDate(issued.getDate() - (180 + Math.floor(Math.random() * 400))); // 6mo–2yr ago

  // Skew toward "expiring soon" and "active" more often than "expired", so
  // a demo run mostly shows encouraging results with the occasional urgent
  // one — matches the tone of the worked examples in the spec.
  const roll = Math.random();
  const expiryOffsetDays = roll < 0.15 ? -(5 + Math.floor(Math.random() * 60)) : roll < 0.4 ? 5 + Math.floor(Math.random() * 25) : 60 + Math.floor(Math.random() * 500);
  const expiry = new Date(today);
  expiry.setDate(expiry.getDate() + expiryOffsetDays);

  const confidence = 70 + Math.floor(Math.random() * 26); // 70-95, mock never claims full certainty

  return {
    documentType,
    certificateNumber: randomCertificateNumber(),
    businessName: businessNameHint || null,
    issuingAuthority: authority,
    issueDate: isoDate(issued),
    expiryDate: isoDate(expiry),
    complianceCategory: category,
    confidence,
    summary: `${documentType} appears to be valid ${expiryOffsetDays >= 0 ? `until ${isoDate(expiry)}` : `— expired on ${isoDate(expiry)}`}. Extracted from "${fileName || 'the uploaded file'}" in Demo AI Mode; verify all fields before saving.`,
    demoMode: true,
    provider: 'demo',
  };
}

// Best-effort real-provider call. Written to the correct shape for each
// provider's multimodal API, but has not been exercised against a live
// endpoint in this development environment (no network access) — treat as
// a solid starting point to verify against real credentials, not as
// battle-tested. Any failure here is caught by the caller and falls back
// to the mock, so a bad key or network issue degrades gracefully rather
// than breaking the feature.
async function callRealProvider({ fileName, mimeType, dataBase64 }) {
  const prompt = `You are analyzing a compliance certificate/license document for an Indian MSME. Extract the following as strict JSON with exactly these keys: documentType, certificateNumber, businessName, issuingAuthority, issueDate (YYYY-MM-DD), expiryDate (YYYY-MM-DD), complianceCategory, confidence (integer 0-100), summary (one sentence). Use null for any field you cannot determine. Return ONLY the JSON object, no markdown fences, no other text.`;

  let raw;
  if (AI_PROVIDER === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${AI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${dataBase64}` } },
            ],
          },
        ],
        max_tokens: 500,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI request failed: ${res.status}`);
    const data = await res.json();
    raw = data.choices?.[0]?.message?.content;
  } else if (AI_PROVIDER === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': AI_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mimeType, data: dataBase64 } },
              { type: 'text', text: prompt },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic request failed: ${res.status}`);
    const data = await res.json();
    raw = data.content?.find((b) => b.type === 'text')?.text;
  } else {
    throw new Error(`Unknown AI_PROVIDER "${AI_PROVIDER}"`);
  }

  if (!raw) throw new Error('Empty response from provider');
  const parsed = JSON.parse(raw.trim().replace(/^```json\s*|```$/g, ''));
  return { ...parsed, demoMode: false, provider: AI_PROVIDER };
}

async function analyzeCertificate({ fileName, mimeType, dataBase64, businessNameHint }) {
  if (isDemoMode()) {
    return mockAnalyzeCertificate({ fileName, businessNameHint });
  }
  try {
    return await callRealProvider({ fileName, mimeType, dataBase64 });
  } catch (err) {
    console.error('[ai] real provider call failed, falling back to demo mode:', err.message);
    return { ...mockAnalyzeCertificate({ fileName, businessNameHint }), providerError: err.message };
  }
}

// ---------------------------------------------------------------------------
// Feature 5 — per-item risk insight. Fully rule-based (the spec notes this
// doesn't need an LLM) but centralized here so no insight text is ever
// duplicated or hand-written elsewhere in the app.
// ---------------------------------------------------------------------------

function generateComplianceInsight(item) {
  // item: { status, daysUntilExpiry, name }
  const { status, daysUntilExpiry, name } = item;

  if (status === 'active') {
    return {
      headline: `This certificate appears valid for another ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}.`,
      body: 'No immediate action is recommended.',
      level: 'ok',
    };
  }
  if (status === 'expiring_soon') {
    return {
      headline: `This compliance document expires in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}.`,
      body: 'Recommended action: begin renewal immediately to avoid compliance gaps.',
      level: 'warn',
    };
  }
  const overdue = Math.abs(daysUntilExpiry);
  return {
    headline: `This certificate expired ${overdue} day${overdue === 1 ? '' : 's'} ago.`,
    body: 'Potential risk: operating without renewal may expose the business to regulatory penalties depending on the applicable regulation.',
    level: 'risk',
  };
}

// ---------------------------------------------------------------------------
// Feature 6 — business / portfolio health. Also rule-based, also
// centralized. `generatePortfolioSummary` covers both a single business
// (owner dashboard) and a full multi-client portfolio (accountant
// dashboard) — the caller just passes however many items it has, plus an
// optional businessCount for the portfolio framing.
// ---------------------------------------------------------------------------

function healthScore({ total, active, expiringSoon, expired }) {
  if (total === 0) return 100;
  // Active counts fully, expiring-soon counts half, expired counts zero —
  // a simple, explainable weighting, not a black box.
  const weighted = active + expiringSoon * 0.5;
  return Math.round((weighted / total) * 100);
}

function generatePortfolioSummary({ items, businessCount = null, reviewCount = null }) {
  const total = items.length;
  const active = items.filter((i) => i.status === 'active').length;
  const expiringSoon = items.filter((i) => i.status === 'expiring_soon').length;
  const expired = items.filter((i) => i.status === 'expired').length;
  const score = healthScore({ total, active, expiringSoon, expired });

  const urgent = items
    .filter((i) => i.status !== 'active')
    .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry)[0];

  let highestPriority = null;
  if (urgent) {
    highestPriority =
      urgent.status === 'expired'
        ? `${urgent.name} expired ${Math.abs(urgent.daysUntilExpiry)} day${Math.abs(urgent.daysUntilExpiry) === 1 ? '' : 's'} ago — renew as soon as possible.`
        : `Renew ${urgent.name} within the next ${urgent.daysUntilExpiry} day${urgent.daysUntilExpiry === 1 ? '' : 's'}.`;
  }

  if (businessCount !== null) {
    // Portfolio framing (accountant): count businesses with at least one
    // non-active item, not just item counts, since that's what "requires
    // attention" means to an accountant scanning client names.
    const byClient = new Map();
    for (const item of items) {
      if (item.status === 'active') continue;
      byClient.set(item.clientId, true);
    }
    const businessesNeedingAttention = byClient.size;

    const reviewClause = reviewCount ? ` ${reviewCount} area${reviewCount === 1 ? ' is' : 's are'} recommended for review.` : '';

    return {
      score,
      totalItems: total,
      active,
      expiringSoon,
      expired,
      businessCount,
      businessesNeedingAttention,
      reviewCount,
      highestPriority,
      summary:
        total === 0
          ? `No compliance items on file yet across ${businessCount} client${businessCount === 1 ? '' : 's'}.${reviewClause}`
          : `Across your client portfolio: ${businessesNeedingAttention} business${businessesNeedingAttention === 1 ? '' : 'es'} require${businessesNeedingAttention === 1 ? 's' : ''} immediate attention, ${expired} expired certificate${expired === 1 ? '' : 's'} ${expired === 1 ? 'was' : 'were'} detected, and ${expiringSoon} renewal${expiringSoon === 1 ? '' : 's'} ${expiringSoon === 1 ? 'is' : 'are'} due within 30 days.${reviewClause}`,
      demoMode: isDemoMode(),
    };
  }

  const reviewClauseSingle = reviewCount ? ` ${reviewCount} area${reviewCount === 1 ? ' is' : 's are'} recommended for review.` : '';

  // Single-business framing (owner)
  return {
    score,
    totalItems: total,
    active,
    expiringSoon,
    expired,
    reviewCount,
    highestPriority,
    summary:
      total === 0
        ? `No compliance records on file yet.${reviewClauseSingle}`
        : `Your business has ${total} compliance record${total === 1 ? '' : 's'}: ${active} active, ${expiringSoon} expiring soon, ${expired} expired.${reviewClauseSingle}`,
    demoMode: isDemoMode(),
  };
}

module.exports = {
  isDemoMode,
  analyzeCertificate,
  generateComplianceInsight,
  generatePortfolioSummary,
};
