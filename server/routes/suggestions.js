const db = require('../db');
const { sendJSON, computeStatus, daysUntil } = require('../util');
const { resolveBusiness } = require('./compliance');
const { serialize: serializeClient } = require('./clients');
const { generateSuggestions, countNeedingReview, DISCLAIMER } = require('../services/suggestions');

// Reuses the exact same authorization resolver every other compliance-item
// route uses (see compliance.js) — accountant needs an explicit id they
// own, owner is resolved from their own linked business, no new
// authorization pattern introduced.
function get(req, res, ctx, explicitId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return sendJSON(res, 404, { error: 'Business not found' });

  const items = db.prepare('SELECT * FROM compliance_items WHERE client_id = ?').all(business.id);
  const suggestions = generateSuggestions(serializeClient(business), items, computeStatus, daysUntil);

  sendJSON(res, 200, {
    suggestions,
    needingReviewCount: countNeedingReview(suggestions),
    disclaimer: DISCLAIMER,
  });
}

module.exports = { get };
