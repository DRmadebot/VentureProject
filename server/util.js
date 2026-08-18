function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  });
  return out;
}

function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `venture_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'venture_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}

// maxBytes default (1MB) covers plain JSON bodies. Routes that may carry a
// base64-encoded certificate pass a larger explicit limit (see compliance.js).
//
// On overflow we stop accumulating and reject, but deliberately do NOT
// req.destroy() — destroying the request also kills the underlying socket,
// which prevents the server from ever writing the 413 response back (the
// client just sees a raw connection reset). Draining and discarding the
// rest of an oversized body is cheap; losing the ability to respond isn't.
function readBody(req, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    let data = '';
    let settled = false;
    let overflowed = false;

    req.on('data', (chunk) => {
      if (overflowed) return; // still draining; ignore further bytes
      data += chunk;
      if (data.length > maxBytes) {
        overflowed = true;
        data = ''; // release what we buffered, no longer needed
        if (!settled) {
          settled = true;
          reject(new Error('Body too large'));
        }
      }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

// Single source of truth for status thresholds — mirrors DATA_MODEL.md.
const SOON_WINDOW_DAYS = 30;

function daysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function computeStatus(expiryDate) {
  const days = daysUntil(expiryDate);
  if (days < 0) return 'expired';
  if (days <= SOON_WINDOW_DAYS) return 'expiring_soon';
  return 'active';
}

// "247 days remaining" / "33 days overdue" / "Expires today" — computed
// fresh from daysUntil each time, never stored.
function daysLabel(daysUntilExpiry) {
  if (daysUntilExpiry === 0) return 'Expires today';
  if (daysUntilExpiry > 0) return `${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'} remaining`;
  const overdue = Math.abs(daysUntilExpiry);
  return `${overdue} day${overdue === 1 ? '' : 's'} overdue`;
}

module.exports = {
  sendJSON,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  readBody,
  computeStatus,
  daysUntil,
  daysLabel,
  SOON_WINDOW_DAYS,
};
