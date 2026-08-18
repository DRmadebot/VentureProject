const crypto = require('node:crypto');

// Session secret: generated at process start. Fine for a single-process MVP;
// document that a real deploy would pin this via env var so sessions survive restarts.
const SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const INVITE_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const check = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'));
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

// Minimal stateless session token: base64url(payload).base64url(hmac)
// Same shape as a JWT, hand-rolled since no jsonwebtoken package was installable.
function signSession(payload) {
  const body = b64url(JSON.stringify({ ...payload, exp: Date.now() + SESSION_TTL_MS }));
  const sig = b64url(crypto.createHmac('sha256', SESSION_SECRET).update(body).digest());
  return `${body}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = b64url(crypto.createHmac('sha256', SESSION_SECRET).update(body).digest());
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp < Date.now()) return null;
    return payload; // { userId, role }
  } catch {
    return null;
  }
}

// Invite tokens: raw token goes in the link, only its hash is stored in the DB.
function createInviteToken() {
  const raw = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return { raw, hash, expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() };
}

function hashInviteToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

module.exports = {
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  createInviteToken,
  hashInviteToken,
};
