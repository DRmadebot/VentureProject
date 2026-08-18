const db = require('../db');
const { sendJSON, computeStatus, daysUntil } = require('../util');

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

  for (const item of items) {
    const status = computeStatus(item.expiry_date);
    if (status === 'active') active++;
    if (status === 'expiring_soon') expiringSoon++;
    if (status === 'expired') expired++;
    if (status !== 'active') {
      urgent.push({
        id: item.id,
        clientId: item.client_id,
        clientName: item.business_name,
        name: item.name,
        expiryDate: item.expiry_date,
        status,
        daysUntilExpiry: daysUntil(item.expiry_date),
      });
    }
  }

  urgent.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  sendJSON(res, 200, {
    totalClients,
    totalItems: items.length,
    active,
    expiringSoon,
    expired,
    urgentItems: urgent,
  });
}

module.exports = { summary };
