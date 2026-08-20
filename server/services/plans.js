// ---------------------------------------------------------------------------
// Subscription tiers — Free / Pro.
//
// This is a deliberately simple, illustrative gating layer: a tier flag on
// the user row, a small set of limits, and a demo "upgrade" endpoint that
// just flips the flag. There is no real payment processing here — wiring
// this to a real billing provider (Stripe, Razorpay, etc.) would replace
// only POST /api/account/upgrade's body, not the limits/gating logic below,
// which is provider-agnostic on purpose (same spirit as server/services/ai.js).
// ---------------------------------------------------------------------------

const db = require('../db');

const PLANS = {
  free: {
    label: 'Free',
    maxClients: 2, // accountant only — an owner always has exactly one business
    maxAiAnalyses: 5, // lifetime, for demo purposes (see README — no reset/billing-cycle logic)
    csvExport: false,
    portfolioHealthAI: true, // insights are free everywhere; export and scale are what's gated
  },
  pro: {
    label: 'Pro',
    maxClients: Infinity,
    maxAiAnalyses: Infinity,
    csvExport: true,
    portfolioHealthAI: true,
  },
};

function limitsFor(tier) {
  return PLANS[tier] || PLANS.free;
}

function getUser(userId) {
  return db.prepare('SELECT id, role, subscription_tier, ai_analyses_used FROM users WHERE id = ?').get(userId);
}

function accountSummary(userId) {
  const user = getUser(userId);
  if (!user) return null;
  const tier = user.subscription_tier || 'free';
  const limits = limitsFor(tier);
  return {
    tier,
    label: limits.label,
    limits: {
      maxClients: Number.isFinite(limits.maxClients) ? limits.maxClients : null,
      maxAiAnalyses: Number.isFinite(limits.maxAiAnalyses) ? limits.maxAiAnalyses : null,
      csvExport: limits.csvExport,
    },
    aiAnalysesUsed: user.ai_analyses_used,
    aiAnalysesRemaining: Number.isFinite(limits.maxAiAnalyses) ? Math.max(0, limits.maxAiAnalyses - user.ai_analyses_used) : null,
  };
}

function canUseAiAnalysis(userId) {
  const user = getUser(userId);
  const limits = limitsFor(user.subscription_tier || 'free');
  return user.ai_analyses_used < limits.maxAiAnalyses;
}

function recordAiAnalysisUsed(userId) {
  db.prepare('UPDATE users SET ai_analyses_used = ai_analyses_used + 1 WHERE id = ?').run(userId);
}

function canAddClient(accountantId) {
  const user = getUser(accountantId);
  const limits = limitsFor(user.subscription_tier || 'free');
  if (!Number.isFinite(limits.maxClients)) return true;
  const count = db.prepare('SELECT COUNT(*) AS n FROM clients WHERE accountant_id = ?').get(accountantId).n;
  return count < limits.maxClients;
}

function hasCsvExport(userId) {
  const user = getUser(userId);
  return limitsFor(user.subscription_tier || 'free').csvExport;
}

// Demo-only: no payment collected, just flips the flag. See file header.
function setTier(userId, tier) {
  if (!PLANS[tier]) throw new Error('Unknown plan');
  db.prepare('UPDATE users SET subscription_tier = ? WHERE id = ?').run(tier, userId);
  return accountSummary(userId);
}

module.exports = {
  PLANS,
  limitsFor,
  accountSummary,
  canUseAiAnalysis,
  recordAiAnalysisUsed,
  canAddClient,
  hasCsvExport,
  setTier,
};
