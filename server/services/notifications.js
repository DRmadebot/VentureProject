// ---------------------------------------------------------------------------
// In-app reminders. Generated lazily — there is no cron/background worker
// in this architecture (a single request-driven HTTP process), so instead
// of a scheduler ticking daily, notifications are (re)synced every time
// GET /api/notifications is called: cheap, always fresh, and the UNIQUE
// constraint on the notifications table (see db.js) is what actually
// guarantees no duplicates — not app-level bookkeeping. Missing a day
// between visits is harmless: thresholds are "daysUntilExpiry <= N", so a
// notification that should have appeared a few days ago still appears the
// next time anyone loads the page, just as urgently as it should.
//
// email_sent_at exists on the table and is never written to here — a
// future email worker would query WHERE email_sent_at IS NULL and mark
// rows as it sends them, without needing a schema change.
// ---------------------------------------------------------------------------

const db = require('../db');

const THRESHOLDS = [
  { type: 'expiring_30', test: (days) => days <= 30 && days > 15 },
  { type: 'expiring_15', test: (days) => days <= 15 && days > 7 },
  { type: 'expiring_7', test: (days) => days <= 7 && days >= 1 },
  { type: 'expired_today', test: (days) => days === 0 },
  { type: 'overdue', test: (days) => days < 0 },
];

// Business-level thresholds are evaluated independently (not "the most
// urgent one only") so a business owner who ignores the 30-day notice
// still gets a fresh, more urgent one at 15 and 7 days and at expiry —
// each type can only ever be inserted once per (user, item) thanks to the
// UNIQUE constraint, so revisiting daily doesn't spam duplicates of the
// same threshold.
function syncForItem({ item, clientId, recipientUserIds, daysUntil }) {
  const days = daysUntil(item.expiry_date);
  for (const { type, test } of THRESHOLDS) {
    if (!test(days)) continue;
    for (const userId of recipientUserIds) {
      if (!userId) continue;
      const exists = db
        .prepare('SELECT id FROM notifications WHERE user_id = ? AND compliance_item_id = ? AND type = ?')
        .get(userId, item.id, type);
      if (!exists) {
        db.prepare(
          'INSERT INTO notifications (user_id, client_id, compliance_item_id, type) VALUES (?, ?, ?, ?)'
        ).run(userId, clientId, item.id, type);
      }
    }
  }
}

// Syncs notifications for every compliance item belonging to `clientId`,
// for whichever of {accountant, owner} recipients that business actually
// has (a business may have one, the other, or both — see DATA_MODEL.md).
function syncForClient(clientId, daysUntil) {
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
  if (!client) return;
  const recipientUserIds = [client.accountant_id, client.linked_user_id].filter(Boolean);
  if (recipientUserIds.length === 0) return;

  const items = db.prepare('SELECT * FROM compliance_items WHERE client_id = ?').all(clientId);
  for (const item of items) {
    syncForItem({ item, clientId, recipientUserIds, daysUntil });
  }
}

// Called from GET /api/notifications — syncs only the clients this user
// can actually see (their own clients if accountant, their own business if
// owner), then returns that user's rows. Scoping the sync itself (not just
// the final SELECT) means this never touches or generates rows for a
// business the caller isn't authorized to see.
function syncForUser(ctx, daysUntil) {
  let clientIds = [];
  if (ctx.user.role === 'accountant') {
    clientIds = db.prepare('SELECT id FROM clients WHERE accountant_id = ?').all(ctx.user.userId).map((r) => r.id);
  } else if (ctx.user.role === 'owner') {
    const row = db.prepare('SELECT id FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
    if (row) clientIds = [row.id];
  }
  for (const clientId of clientIds) syncForClient(clientId, daysUntil);
}

function listForUser(userId) {
  return db
    .prepare(
      `SELECT n.*, ci.name AS item_name, ci.expiry_date, c.business_name
       FROM notifications n
       JOIN compliance_items ci ON ci.id = n.compliance_item_id
       JOIN clients c ON c.id = n.client_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC, n.id DESC`
    )
    .all(userId);
}

function markRead(userId, notificationId) {
  db.prepare('UPDATE notifications SET read_at = datetime(\'now\') WHERE id = ? AND user_id = ?').run(notificationId, userId);
}

module.exports = { syncForUser, listForUser, markRead };
