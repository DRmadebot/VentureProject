const db = require('../db');
const { sendJSON, readBody } = require('../util');
const plans = require('../services/plans');
const activity = require('../services/activity');

function loginStatus(client) {
  if (client.linked_user_id) return 'active';
  if (client.invite_token_hash) return 'invited';
  return 'not_invited';
}

function serialize(client) {
  return {
    id: client.id,
    businessName: client.business_name,
    businessType: client.business_type,
    industry: client.industry,
    location: client.location,
    registrationId: client.registration_id,
    contactPerson: client.contact_person,
    contactEmail: client.contact_email,
    contactPhone: client.contact_phone,
    hasAccountant: !!client.accountant_id,
    loginStatus: loginStatus(client),
    createdAt: client.created_at,
  };
}

// ---------------------------------------------------------------------------
// Accountant-scoped client management (unchanged behavior from the original
// MVP — every query below is still scoped by accountant_id in the WHERE
// clause, never a broader fetch filtered client-side).
// ---------------------------------------------------------------------------

function list(req, res, ctx) {
  const rows = db
    .prepare('SELECT * FROM clients WHERE accountant_id = ? ORDER BY business_name COLLATE NOCASE')
    .all(ctx.user.userId);
  sendJSON(res, 200, rows.map(serialize));
}

async function create(req, res, ctx) {
  if (!plans.canAddClient(ctx.user.userId)) {
    const account = plans.accountSummary(ctx.user.userId);
    return sendJSON(res, 402, {
      error: `Free plan is limited to ${account.limits.maxClients} clients. Upgrade to Pro to add more.`,
      account,
    });
  }

  const body = await readBody(req);
  const { businessName, businessType, industry, location, registrationId, contactPerson, contactEmail, contactPhone } = body;
  if (!businessName) return sendJSON(res, 400, { error: 'businessName is required' });

  const result = db
    .prepare(
      `INSERT INTO clients (accountant_id, business_name, business_type, industry, location, registration_id, contact_person, contact_email, contact_phone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      ctx.user.userId,
      businessName,
      businessType || null,
      industry || null,
      location || null,
      registrationId || null,
      contactPerson || null,
      contactEmail || null,
      contactPhone || null
    );

  const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(result.lastInsertRowid));
  activity.log(row.id, ctx.user.userId, 'business_created', `Client added: ${businessName}`);
  sendJSON(res, 201, serialize(row));
}

function get(req, res, ctx, clientId) {
  const row = db
    .prepare('SELECT * FROM clients WHERE id = ? AND accountant_id = ?')
    .get(clientId, ctx.user.userId);
  if (!row) return sendJSON(res, 404, { error: 'Client not found' });
  sendJSON(res, 200, serialize(row));
}

async function update(req, res, ctx, clientId) {
  const existing = db
    .prepare('SELECT * FROM clients WHERE id = ? AND accountant_id = ?')
    .get(clientId, ctx.user.userId);
  if (!existing) return sendJSON(res, 404, { error: 'Client not found' });

  const body = await readBody(req);
  const businessName = body.businessName ?? existing.business_name;
  const businessType = body.businessType ?? existing.business_type;
  const industry = body.industry ?? existing.industry;
  const location = body.location ?? existing.location;
  const registrationId = body.registrationId ?? existing.registration_id;
  const contactPerson = body.contactPerson ?? existing.contact_person;
  const contactEmail = body.contactEmail ?? existing.contact_email;
  const contactPhone = body.contactPhone ?? existing.contact_phone;

  db.prepare(
    `UPDATE clients SET business_name = ?, business_type = ?, industry = ?, location = ?,
       registration_id = ?, contact_person = ?, contact_email = ?, contact_phone = ?
     WHERE id = ? AND accountant_id = ?`
  ).run(businessName, businessType, industry, location, registrationId, contactPerson, contactEmail, contactPhone, clientId, ctx.user.userId);

  const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
  sendJSON(res, 200, serialize(row));
}

function remove(req, res, ctx, clientId) {
  const existing = db
    .prepare('SELECT * FROM clients WHERE id = ? AND accountant_id = ?')
    .get(clientId, ctx.user.userId);
  if (!existing) return sendJSON(res, 404, { error: 'Client not found' });

  db.prepare('DELETE FROM notifications WHERE client_id = ?').run(clientId);
  db.prepare('DELETE FROM activity_log WHERE client_id = ?').run(clientId);
  db.prepare('DELETE FROM compliance_items WHERE client_id = ?').run(clientId);
  db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);
  sendJSON(res, 200, { ok: true });
}

// ---------------------------------------------------------------------------
// Owner self-service: a business-owner user manages exactly one business,
// resolved via clients.linked_user_id — never via an id in the request, so
// there is no URL an owner could manipulate to reach another business.
// ---------------------------------------------------------------------------

function getMine(req, res, ctx) {
  const row = db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  if (!row) return sendJSON(res, 404, { error: 'not_set_up' });
  sendJSON(res, 200, serialize(row));
}

async function createMine(req, res, ctx) {
  const existing = db.prepare('SELECT id FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  if (existing) return sendJSON(res, 409, { error: 'Your business is already set up' });

  const body = await readBody(req);
  const { businessName, businessType, industry, location, registrationId, contactPerson, contactEmail, contactPhone } = body;
  if (!businessName) return sendJSON(res, 400, { error: 'businessName is required' });

  const result = db
    .prepare(
      `INSERT INTO clients (accountant_id, business_name, business_type, industry, location, registration_id, contact_person, contact_email, contact_phone, linked_user_id)
       VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      businessName,
      businessType || null,
      industry || null,
      location || null,
      registrationId || null,
      contactPerson || null,
      contactEmail || null,
      contactPhone || null,
      ctx.user.userId
    );

  const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(result.lastInsertRowid));
  activity.log(row.id, ctx.user.userId, 'business_created', `Business created: ${businessName}`);
  sendJSON(res, 201, serialize(row));
}

async function updateMine(req, res, ctx) {
  const existing = db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  if (!existing) return sendJSON(res, 404, { error: 'not_set_up' });

  const body = await readBody(req);
  const businessName = body.businessName ?? existing.business_name;
  const businessType = body.businessType ?? existing.business_type;
  const industry = body.industry ?? existing.industry;
  const location = body.location ?? existing.location;
  const registrationId = body.registrationId ?? existing.registration_id;
  const contactPerson = body.contactPerson ?? existing.contact_person;
  const contactEmail = body.contactEmail ?? existing.contact_email;
  const contactPhone = body.contactPhone ?? existing.contact_phone;

  db.prepare(
    `UPDATE clients SET business_name = ?, business_type = ?, industry = ?, location = ?,
       registration_id = ?, contact_person = ?, contact_email = ?, contact_phone = ?
     WHERE linked_user_id = ?`
  ).run(businessName, businessType, industry, location, registrationId, contactPerson, contactEmail, contactPhone, ctx.user.userId);

  const row = db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  sendJSON(res, 200, serialize(row));
}

module.exports = { list, create, get, update, remove, serialize, getMine, createMine, updateMine };
