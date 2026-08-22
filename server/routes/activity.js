const { sendJSON } = require('../util');
const { resolveBusiness } = require('./compliance');
const activity = require('../services/activity');

function list(req, res, ctx, explicitId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return sendJSON(res, 404, { error: 'Business not found' });
  const rows = activity.listForClient(business.id).map(activity.serialize);
  sendJSON(res, 200, rows);
}

module.exports = { list };
