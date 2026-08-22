const db = require('../db');
const { sendJSON, computeStatus, daysUntil } = require('../util');
const ai = require('../services/ai');
const { generateSuggestions, countNeedingReview } = require('../services/suggestions');
const { serialize: serializeClient } = require('./clients');

// Everything here is scoped by joining through clients.accountant_id — an
// accountant only ever sees rows for clients they own.
function summary(req, res, ctx) {
  const accountantId = ctx.user.userId;

  const totalClients = db
    .prepare('SELECT COUNT(*) AS n FROM clients WHERE accountant_id = ?')
    .get(accountantId).n;

  const items = db
    .prepare(
      `SELECT ci.*, c.business_name, c.id AS client_id
       FROM compliance_items ci
       JOIN clients c ON c.id = ci.client_id
       WHERE c.accountant_id = ?`
    )
    .all(accountantId);

  let active = 0;
  let expiringSoon = 0;
  let expired = 0;
  const urgent = [];
  const aiItems = []; // shape generatePortfolioSummary expects

  for (const item of items) {
    const status = computeStatus(item.expiry_date);
    const days = daysUntil(item.expiry_date);
    if (status === 'active') active++;
    if (status === 'expiring_soon') expiringSoon++;
    if (status === 'expired') expired++;
    aiItems.push({ status, daysUntilExpiry: days, name: item.name, clientId: item.client_id });
    if (status !== 'active') {
      urgent.push({
        id: item.id,
        clientId: item.client_id,
        clientName: item.business_name,
        name: item.name,
        expiryDate: item.expiry_date,
        status,
        daysUntilExpiry: days,
      });
    }
  }

  urgent.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  // Compliance Intelligence — aggregate "areas to review" across every
  // client in the portfolio. Reuses the exact same rules engine and
  // matching logic a single client detail page uses (services/suggestions.js),
  // just run once per client and summed, so a suggestion here can never
  // disagree with what the accountant sees on that client's own page.
  const clients = db.prepare('SELECT * FROM clients WHERE accountant_id = ?').all(accountantId);
  let reviewCount = 0;
  for (const client of clients) {
    const clientItems = items.filter((i) => i.client_id === client.id);
    const suggestions = generateSuggestions(serializeClient(client), clientItems, computeStatus, daysUntil);
    reviewCount += countNeedingReview(suggestions);
  }

  // Feature 6 — Portfolio Health. Rule-based, computed from the same data
  // above; centralized in services/ai.js so this text is never duplicated.
  const portfolioHealth = ai.generatePortfolioSummary({ items: aiItems, businessCount: totalClients, reviewCount });

  sendJSON(res, 200, {
    totalClients,
    totalItems: items.length,
    active,
    expiringSoon,
    expired,
    reviewSuggestionsCount: reviewCount,
    urgentItems: urgent,
    portfolioHealth,
  });
}

module.exports = { summary };
