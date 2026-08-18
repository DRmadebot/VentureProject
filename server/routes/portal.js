const db = require('../db');
const { sendJSON, computeStatus, daysUntil, readBody } = require('../util');
const { hashPassword, verifyPassword } = require('../auth');

// Resolve the single Client row this logged-in client-role user is linked to.
// This is the ONLY client record this handler ever touches — there is no
// path in this file that accepts a client_id from the request.
function myClient(userId) {
  return db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(userId);
}

function overview(req, res, ctx) {
  const client = myClient(ctx.user.userId);
  if (!client) return sendJSON(res, 404, { error: 'No client record is linked to this login' });

  const items = db
    .prepare('SELECT * FROM compliance_items WHERE client_id = ? ORDER BY expiry_date ASC')
    .all(client.id);

  sendJSON(res, 200, {
    businessName: client.business_name,
    registrationId: client.registration_id,
    contactPerson: client.contact_person,
    contactEmail: client.contact_email,
    contactPhone: client.contact_phone,
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      issueDate: item.issue_date,
      expiryDate: item.expiry_date,
      notes: item.notes,
      status: computeStatus(item.expiry_date),
      daysUntilExpiry: daysUntil(item.expiry_date),
    })),
  });
  // NOTE (Prompt 6 decision): read-only MVP default. Clients can view but not
  // edit compliance items — there is deliberately no write route here.
}

async function changePassword(req, res, ctx) {
  const body = await readBody(req);
  const { currentPassword, newPassword } = body;
  if (!currentPassword || !newPassword) {
    return sendJSON(res, 400, { error: 'currentPassword and newPassword are required' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.userId);
  if (!verifyPassword(currentPassword, user.password_hash)) {
    return sendJSON(res, 401, { error: 'Current password is incorrect' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
  sendJSON(res, 200, { ok: true });
}

module.exports = { overview, changePassword };
