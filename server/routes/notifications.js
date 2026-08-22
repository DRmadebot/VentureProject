const { sendJSON, daysUntil, computeStatus } = require('../util');
const notifications = require('../services/notifications');

const MESSAGE_TEMPLATES = {
  expiring_30: (days) => `expires in ${days} days.`,
  expiring_15: (days) => `expires in ${days} days.`,
  expiring_7: (days) => `expires in ${days} days.`,
  expired_today: () => `expires today.`,
  overdue: (days) => `expired ${Math.abs(days)} days ago.`,
};

// Message text is built at read time (not stored) from live data, so it
// never goes stale the way a string frozen at generation time would (e.g.
// "expires in 18 days" written once would be wrong two days later).
// Accountant notifications name the business; an owner's own notifications
// don't need to, since everything they see is already their own business
// (see DATA_MODEL.md permission rules).
function serialize(row, role) {
  const days = daysUntil(row.expiry_date);
  const prefix = role === 'accountant' ? `${row.business_name} — ` : '';
  const tail = (MESSAGE_TEMPLATES[row.type] || (() => 'needs attention.'))(days);
  return {
    id: row.id,
    type: row.type,
    clientId: row.client_id,
    businessName: row.business_name,
    itemName: row.item_name,
    message: `${prefix}${row.item_name} ${tail}`,
    isRead: !!row.read_at,
    createdAt: row.created_at,
    status: computeStatus(row.expiry_date),
  };
}

function list(req, res, ctx) {
  notifications.syncForUser(ctx, daysUntil);
  const rows = notifications.listForUser(ctx.user.userId).map((r) => serialize(r, ctx.user.role));
  const unreadCount = rows.filter((r) => !r.isRead).length;
  sendJSON(res, 200, { notifications: rows, unreadCount });
}

function markRead(req, res, ctx, notificationId) {
  notifications.markRead(ctx.user.userId, notificationId);
  sendJSON(res, 200, { ok: true });
}

module.exports = { list, markRead };
