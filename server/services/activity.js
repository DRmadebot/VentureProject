// ---------------------------------------------------------------------------
// Lightweight activity log. Deliberately minimal: a client_id, who did it,
// a short generic description, and a timestamp. Never logs certificate
// contents, file paths, or field-level diffs — just "what kind of thing
// happened", which is what an accountant actually wants to see ("Fire NOC
// certificate uploaded"), not a forensic audit trail.
// ---------------------------------------------------------------------------

const db = require('../db');

function log(clientId, actorUserId, eventType, description) {
  db.prepare(
    'INSERT INTO activity_log (client_id, actor_user_id, event_type, description) VALUES (?, ?, ?, ?)'
  ).run(clientId, actorUserId || null, eventType, description);
}

function listForClient(clientId, limit = 50) {
  return db
    .prepare('SELECT * FROM activity_log WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(clientId, limit);
}

function serialize(row) {
  return {
    id: row.id,
    eventType: row.event_type,
    description: row.description,
    createdAt: row.created_at,
  };
}

module.exports = { log, listForClient, serialize };
