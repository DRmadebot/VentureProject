// ---------------------------------------------------------------------------
// Feature (USP): one-click compliance register export.
//
// Accountants and business owners both regularly need to hand a clean,
// dated register of every compliance item — with current status — to an
// auditor, a bank, or a regulator. This turns that from "manually copy a
// table" into a single button. No new dependencies: CSV is built as plain
// strings, matching this project's no-npm-package approach elsewhere.
// ---------------------------------------------------------------------------

const db = require('../db');
const { sendJSON, computeStatus, daysUntil } = require('../util');
const plans = require('../services/plans');

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toRow(fields) {
  return fields.map(csvEscape).join(',') + '\r\n';
}

function sendCsv(res, filename, rows) {
  const body = rows.join('');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, max-age=0, no-cache',
  });
  res.end(body);
}

function gate(req, res, ctx) {
  if (!plans.hasCsvExport(ctx.user.userId)) {
    sendJSON(res, 402, {
      error: 'CSV export is a Pro feature. Upgrade to Pro to export your compliance register.',
      account: plans.accountSummary(ctx.user.userId),
    });
    return false;
  }
  return true;
}

function reviewStatusLabel(row) {
  return row.extracted_document_type || row.extracted_certificate_number || row.extracted_issuing_authority
    ? 'AI-Extracted — Verify'
    : 'Manually Entered';
}

// Accountant: every item across every client they manage.
function accountantExport(req, res, ctx) {
  if (!gate(req, res, ctx)) return;

  const rows = db
    .prepare(
      `SELECT ci.*, c.business_name, c.registration_id
       FROM compliance_items ci
       JOIN clients c ON c.id = ci.client_id
       WHERE c.accountant_id = ?
       ORDER BY c.business_name COLLATE NOCASE, ci.expiry_date ASC`
    )
    .all(ctx.user.userId);

  const out = [toRow(['Business', 'Registration ID', 'Compliance Item', 'Category', 'Issue Date', 'Expiry Date', 'Status', 'Days Until Expiry', 'Certificate Available', 'Review Status'])];
  for (const r of rows) {
    const status = computeStatus(r.expiry_date);
    out.push(
      toRow([
        r.business_name,
        r.registration_id,
        r.name,
        r.category || '',
        r.issue_date || '',
        r.expiry_date,
        status,
        daysUntil(r.expiry_date),
        r.certificate_filename ? 'Yes' : 'No',
        reviewStatusLabel(r),
      ])
    );
  }
  sendCsv(res, `venture-compliance-register-${new Date().toISOString().slice(0, 10)}.csv`, out);
}

// Owner: every item on their one business.
function ownerExport(req, res, ctx) {
  if (!gate(req, res, ctx)) return;

  const business = db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  if (!business) return sendJSON(res, 404, { error: 'not_set_up' });

  const rows = db.prepare('SELECT * FROM compliance_items WHERE client_id = ? ORDER BY expiry_date ASC').all(business.id);

  const out = [toRow(['Compliance Item', 'Category', 'Issue Date', 'Expiry Date', 'Status', 'Days Until Expiry', 'Certificate Available', 'Review Status'])];
  for (const r of rows) {
    const status = computeStatus(r.expiry_date);
    out.push(
      toRow([r.name, r.category || '', r.issue_date || '', r.expiry_date, status, daysUntil(r.expiry_date), r.certificate_filename ? 'Yes' : 'No', reviewStatusLabel(r)])
    );
  }
  sendCsv(res, `${business.business_name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-compliance-register-${new Date().toISOString().slice(0, 10)}.csv`, out);
}

module.exports = { accountantExport, ownerExport };
