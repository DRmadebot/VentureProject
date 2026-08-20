const { sendJSON, readBody } = require('../util');
const ai = require('../services/ai');
const plans = require('../services/plans');
const { ALLOWED_MIME_TYPES, MAX_CERTIFICATE_BYTES } = require('../uploads');

// Analysis is transient — nothing is written to disk or the database here.
// The item is only persisted (certificate + reviewed fields) when the user
// hits Save on the compliance form, via the existing item create/update
// routes in compliance.js. This endpoint's only side effect is
// incrementing the caller's ai_analyses_used counter (Feature 8 tier gate).
async function analyzeCertificate(req, res, ctx) {
  if (!plans.canUseAiAnalysis(ctx.user.userId)) {
    const account = plans.accountSummary(ctx.user.userId);
    return sendJSON(res, 402, {
      error: `You've used all ${account.limits.maxAiAnalyses} AI analyses on the Free plan. Upgrade to Pro for unlimited certificate analysis.`,
      account,
    });
  }

  let body;
  try {
    body = await readBody(req, 8_000_000);
  } catch (err) {
    return sendJSON(res, 413, { error: err.message === 'Body too large' ? 'File is too large.' : 'Invalid request body.' });
  }

  const { fileName, mimeType, dataBase64, businessNameHint } = body;
  if (!mimeType || !ALLOWED_MIME_TYPES[mimeType]) {
    return sendJSON(res, 400, { error: 'Unsupported file type. Use JPG, PNG, WEBP, or PDF.' });
  }
  if (!dataBase64) return sendJSON(res, 400, { error: 'Missing file data' });
  const approxBytes = Math.floor((dataBase64.length * 3) / 4);
  if (approxBytes > MAX_CERTIFICATE_BYTES) {
    return sendJSON(res, 400, { error: `File is too large. Maximum size is ${MAX_CERTIFICATE_BYTES / (1024 * 1024)}MB.` });
  }

  const result = await ai.analyzeCertificate({ fileName, mimeType, dataBase64, businessNameHint });
  plans.recordAiAnalysisUsed(ctx.user.userId);

  sendJSON(res, 200, { ...result, account: plans.accountSummary(ctx.user.userId) });
}

module.exports = { analyzeCertificate };
