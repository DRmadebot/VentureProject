const db = require('../db');
const {
  hashPassword,
  verifyPassword,
  signSession,
  createInviteToken,
  hashInviteToken,
} = require('../auth');
const { sendJSON, setSessionCookie, clearSessionCookie, readBody } = require('../util');
const activity = require('../services/activity');

function myBusiness(userId) {
  return db.prepare('SELECT id, business_name FROM clients WHERE linked_user_id = ?').get(userId);
}

function buildProfile(user) {
  let profile = { email: user.email, role: user.role, userId: user.id };
  if (user.role === 'accountant') {
    const acct = db.prepare('SELECT firm_name FROM accountant_profiles WHERE user_id = ?').get(user.id);
    profile.firmName = acct ? acct.firm_name : null;
  } else if (user.role === 'owner') {
    const business = myBusiness(user.id);
    profile.businessId = business ? business.id : null;
    profile.businessName = business ? business.business_name : null;
  }
  return profile;
}

async function signupAccountant(req, res) {
  const body = await readBody(req);
  const { email, password, firmName } = body;
  if (!email || !password || !firmName) {
    return sendJSON(res, 400, { error: 'email, password, and firmName are required' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return sendJSON(res, 409, { error: 'An account with that email already exists' });

  const insertUser = db.prepare(
    'INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)'
  );
  const result = insertUser.run(email, hashPassword(password), 'accountant');
  const userId = Number(result.lastInsertRowid);
  db.prepare('INSERT INTO accountant_profiles (user_id, firm_name) VALUES (?, ?)').run(
    userId,
    firmName
  );

  const token = signSession({ userId, role: 'accountant' });
  setSessionCookie(res, token);
  sendJSON(res, 201, { userId, role: 'accountant', email, firmName });
}

// A self-registering Business Owner. Creates only the User — the business
// itself is created in a separate step (POST /api/business) so the account
// can exist for a moment with no business yet, same as an accountant-invited
// owner exists as a User before they're linked to a client record.
async function signupOwner(req, res) {
  const body = await readBody(req);
  const { email, password } = body;
  if (!email || !password) {
    return sendJSON(res, 400, { error: 'email and password are required' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return sendJSON(res, 409, { error: 'An account with that email already exists' });

  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');
  const result = insertUser.run(email, hashPassword(password), 'owner');
  const userId = Number(result.lastInsertRowid);

  const token = signSession({ userId, role: 'owner' });
  setSessionCookie(res, token);
  sendJSON(res, 201, { userId, role: 'owner', email, businessId: null, businessName: null });
}

async function login(req, res) {
  const body = await readBody(req);
  const { email, password } = body;
  if (!email || !password) return sendJSON(res, 400, { error: 'email and password are required' });

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return sendJSON(res, 401, { error: 'Invalid email or password' });
  }

  const token = signSession({ userId: user.id, role: user.role });
  setSessionCookie(res, token);
  sendJSON(res, 200, buildProfile(user));
}

function logout(req, res) {
  clearSessionCookie(res);
  sendJSON(res, 200, { ok: true });
}

function me(req, res, ctx) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.userId);
  if (!user) return sendJSON(res, 401, { error: 'Not authenticated' });
  sendJSON(res, 200, buildProfile(user));
}

// --- Invite flow -----------------------------------------------------------
// An Accountant triggers this for a specific client_id they own.
// Enforcement: the UPDATE's WHERE clause requires accountant_id = ctx.user.userId,
// so an accountant can never generate a usable invite for a client they don't own.
async function inviteClient(req, res, ctx, clientId) {
  const client = db
    .prepare('SELECT * FROM clients WHERE id = ? AND accountant_id = ?')
    .get(clientId, ctx.user.userId);
  if (!client) return sendJSON(res, 404, { error: 'Client not found' });
  if (client.linked_user_id) {
    return sendJSON(res, 409, { error: 'This client already has an active login' });
  }

  const { raw, hash, expiresAt } = createInviteToken();
  db.prepare('UPDATE clients SET invite_token_hash = ?, invite_expires_at = ? WHERE id = ?').run(
    hash,
    expiresAt,
    client.id
  );

  // In a real deploy this would be emailed to contact_email. For the MVP we
  // return the raw link so the accountant can copy/share it manually.
  activity.log(client.id, ctx.user.userId, 'owner_invited', `Invite sent for ${client.business_name}`);
  sendJSON(res, 200, {
    inviteUrl: `/activate?token=${raw}&client=${client.id}`,
    expiresAt,
  });
}

// Business owner uses the raw token once to set their own password and
// activate login. No accountant_id / client_id trust is taken from the
// request body — the token itself is the only thing that determines which
// business this claims. Resulting role is 'owner', same as a self-registered
// business owner — see DATA_MODEL.md "Role unification".
async function activateInvite(req, res) {
  const body = await readBody(req);
  const { token, email, password } = body;
  if (!token || !email || !password) {
    return sendJSON(res, 400, { error: 'token, email, and password are required' });
  }

  const hash = hashInviteToken(token);
  const client = db.prepare('SELECT * FROM clients WHERE invite_token_hash = ?').get(hash);
  if (!client) return sendJSON(res, 400, { error: 'Invalid or already-used invite link' });
  if (new Date(client.invite_expires_at) < new Date()) {
    return sendJSON(res, 400, { error: 'This invite link has expired. Ask your accountant to resend it.' });
  }

  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existingEmail) return sendJSON(res, 409, { error: 'An account with that email already exists' });

  const insertUser = db.prepare(
    'INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)'
  );
  const result = insertUser.run(email, hashPassword(password), 'owner');
  const userId = Number(result.lastInsertRowid);

  db.prepare(
    'UPDATE clients SET linked_user_id = ?, invite_token_hash = NULL, invite_expires_at = NULL WHERE id = ?'
  ).run(userId, client.id);

  const sessionToken = signSession({ userId, role: 'owner' });
  setSessionCookie(res, sessionToken);
  sendJSON(res, 201, { userId, role: 'owner', businessId: client.id, businessName: client.business_name });
}

module.exports = { signupAccountant, signupOwner, login, logout, me, inviteClient, activateInvite };
