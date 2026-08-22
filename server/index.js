const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { verifySession } = require('./auth');
const { sendJSON, parseCookies } = require('./util');

const authRoutes = require('./routes/auth');
const clientRoutes = require('./routes/clients');
const complianceRoutes = require('./routes/compliance');
const dashboardRoutes = require('./routes/dashboard');
const portalRoutes = require('./routes/portal');
const aiRoutes = require('./routes/ai');
const accountRoutes = require('./routes/account');
const exportRoutes = require('./routes/export');
const suggestionsRoutes = require('./routes/suggestions');
const activityRoutes = require('./routes/activity');
const notificationsRoutes = require('./routes/notifications');

const PORT = process.env.PORT || 8787;
const WEB_DIST = path.join(__dirname, '..', 'web', 'dist');

// --- auth context -----------------------------------------------------------
function getContext(req) {
  const cookies = parseCookies(req);
  const session = verifySession(cookies.venture_session);
  return { user: session }; // user is null if not authenticated
}

function requireRole(role) {
  return (handler) => (req, res, ctx, ...params) => {
    if (!ctx.user) return sendJSON(res, 401, { error: 'Not authenticated' });
    if (ctx.user.role !== role) return sendJSON(res, 403, { error: 'Not authorized for this resource' });
    return handler(req, res, ctx, ...params);
  };
}

const requireAccountant = requireRole('accountant');
// A business owner — either self-registered or activated via an
// accountant's invite. Same role, same routes, either way — see
// DATA_MODEL.md "Role unification".
const requireOwner = requireRole('owner');

// Some routes (AI analysis, account/billing info) are identical for both
// roles — just needs *a* logged-in user, not a specific one.
function requireAuth(handler) {
  return (req, res, ctx, ...params) => {
    if (!ctx.user) return sendJSON(res, 401, { error: 'Not authenticated' });
    return handler(req, res, ctx, ...params);
  };
}

// --- route table -------------------------------------------------------------
// [method, regex, handler]. Named groups become positional params, passed
// to the handler in order. The last element of `params` passed to a handler
// is always the parsed query string (a URLSearchParams), appended below.
const routes = [
  ['POST', /^\/api\/auth\/signup-accountant$/, authRoutes.signupAccountant],
  ['POST', /^\/api\/auth\/signup-owner$/, authRoutes.signupOwner],
  ['POST', /^\/api\/auth\/login$/, authRoutes.login],
  ['POST', /^\/api\/auth\/logout$/, authRoutes.logout],
  ['GET', /^\/api\/auth\/me$/, (req, res, ctx) => {
    if (!ctx.user) return sendJSON(res, 401, { error: 'Not authenticated' });
    return authRoutes.me(req, res, ctx);
  }],
  ['POST', /^\/api\/auth\/activate$/, authRoutes.activateInvite],
  ['POST', /^\/api\/clients\/(\d+)\/invite$/, requireAccountant(authRoutes.inviteClient)],

  // --- Accountant: client (business) management, unchanged from the original MVP ---
  ['GET', /^\/api\/clients$/, requireAccountant(clientRoutes.list)],
  ['POST', /^\/api\/clients$/, requireAccountant(clientRoutes.create)],
  ['GET', /^\/api\/clients\/(\d+)$/, requireAccountant(clientRoutes.get)],
  ['PUT', /^\/api\/clients\/(\d+)$/, requireAccountant(clientRoutes.update)],
  ['DELETE', /^\/api\/clients\/(\d+)$/, requireAccountant(clientRoutes.remove)],

  ['GET', /^\/api\/clients\/(\d+)\/items$/, requireAccountant(complianceRoutes.list)],
  ['POST', /^\/api\/clients\/(\d+)\/items$/, requireAccountant(complianceRoutes.create)],
  ['PUT', /^\/api\/clients\/(\d+)\/items\/(\d+)$/, requireAccountant(complianceRoutes.update)],
  ['DELETE', /^\/api\/clients\/(\d+)\/items\/(\d+)$/, requireAccountant(complianceRoutes.remove)],
  ['GET', /^\/api\/clients\/(\d+)\/items\/(\d+)\/certificate$/, requireAccountant(complianceRoutes.getCertificate)],
  ['GET', /^\/api\/clients\/(\d+)\/suggestions$/, requireAccountant(suggestionsRoutes.get)],
  ['GET', /^\/api\/clients\/(\d+)\/activity$/, requireAccountant(activityRoutes.list)],

  ['GET', /^\/api\/dashboard\/summary$/, requireAccountant(dashboardRoutes.summary)],
  ['GET', /^\/api\/dashboard\/export\.csv$/, requireAccountant(exportRoutes.accountantExport)],

  // --- Owner: self-service business + compliance items ---
  // No id ever comes from the request — resolved via the caller's own
  // linked business — so these handlers receive `undefined` where the
  // accountant equivalents above receive an explicit :id.
  ['GET', /^\/api\/business$/, requireOwner(clientRoutes.getMine)],
  ['POST', /^\/api\/business$/, requireOwner(clientRoutes.createMine)],
  ['PUT', /^\/api\/business$/, requireOwner(clientRoutes.updateMine)],

  ['GET', /^\/api\/business\/items$/, requireOwner((req, res, ctx) => complianceRoutes.list(req, res, ctx, undefined))],
  ['POST', /^\/api\/business\/items$/, requireOwner((req, res, ctx) => complianceRoutes.create(req, res, ctx, undefined))],
  ['PUT', /^\/api\/business\/items\/(\d+)$/, requireOwner((req, res, ctx, itemId) => complianceRoutes.update(req, res, ctx, undefined, itemId))],
  ['DELETE', /^\/api\/business\/items\/(\d+)$/, requireOwner((req, res, ctx, itemId) => complianceRoutes.remove(req, res, ctx, undefined, itemId))],
  ['GET', /^\/api\/business\/items\/(\d+)\/certificate$/, requireOwner((req, res, ctx, itemId, query) => complianceRoutes.getCertificate(req, res, ctx, undefined, itemId, query))],
  ['GET', /^\/api\/business\/health$/, requireOwner(complianceRoutes.myHealth)],
  ['GET', /^\/api\/business\/export\.csv$/, requireOwner(exportRoutes.ownerExport)],
  ['GET', /^\/api\/business\/suggestions$/, requireOwner((req, res, ctx) => suggestionsRoutes.get(req, res, ctx, undefined))],
  ['GET', /^\/api\/business\/activity$/, requireOwner((req, res, ctx) => activityRoutes.list(req, res, ctx, undefined))],

  // --- AI (Feature 1-8) — available to either role ---
  ['POST', /^\/api\/ai\/analyze-certificate$/, requireAuth(aiRoutes.analyzeCertificate)],

  // --- Account / subscription tier (Free / Pro) — available to either role ---
  ['GET', /^\/api\/account$/, requireAuth(accountRoutes.getAccount)],
  ['POST', /^\/api\/account\/plan$/, requireAuth(accountRoutes.setPlan)],

  // --- Notifications — either role, scoped to the caller's own clients/business ---
  ['GET', /^\/api\/notifications$/, requireAuth(notificationsRoutes.list)],
  ['POST', /^\/api\/notifications\/(\d+)\/read$/, requireAuth(notificationsRoutes.markRead)],

  // Legacy path, kept working for backward compatibility — same data as
  // GET /api/business now covers, in the original read-only shape.
  ['GET', /^\/api\/portal\/overview$/, requireOwner(portalRoutes.overview)],
  ['POST', /^\/api\/portal\/change-password$/, requireOwner(portalRoutes.changePassword)],
];

// --- static file serving (built frontend) ------------------------------------
const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

function serveStatic(req, res, pathname) {
  let filePath = path.join(WEB_DIST, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(WEB_DIST)) {
    filePath = path.join(WEB_DIST, 'index.html');
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback: any non-API, non-file route serves index.html so the
    // client-side router can handle it.
    filePath = path.join(WEB_DIST, 'index.html');
  }
  const ext = path.extname(filePath);
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(content);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    const match = routes.find(([method, regex]) => method === req.method && regex.test(pathname));
    if (!match) return sendJSON(res, 404, { error: 'Not found' });
    const [, regex, handler] = match;
    const params = regex.exec(pathname).slice(1).map((p) => (/^\d+$/.test(p) ? Number(p) : p));
    const ctx = getContext(req);
    try {
      await handler(req, res, ctx, ...params, url.searchParams);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) sendJSON(res, 500, { error: 'Internal server error' });
    }
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`Venture server listening on http://localhost:${PORT}`);
});
