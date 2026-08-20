const { sendJSON, readBody } = require('../util');
const plans = require('../services/plans');

function getAccount(req, res, ctx) {
  sendJSON(res, 200, plans.accountSummary(ctx.user.userId));
}

// Demo upgrade/downgrade — no payment collected. See services/plans.js
// header for how this would connect to a real billing provider.
async function setPlan(req, res, ctx) {
  const body = await readBody(req);
  const { tier } = body;
  if (tier !== 'free' && tier !== 'pro') {
    return sendJSON(res, 400, { error: 'tier must be "free" or "pro"' });
  }
  try {
    const account = plans.setTier(ctx.user.userId, tier);
    sendJSON(res, 200, account);
  } catch (err) {
    sendJSON(res, 400, { error: err.message });
  }
}

module.exports = { getAccount, setPlan };
