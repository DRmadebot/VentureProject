const fs = require('node:fs');
const db = require('../db');
const { sendJSON, readBody, computeStatus, daysUntil, daysLabel } = require('../util');
const { saveCertificate, certificatePath, deleteCertificateFile, CertificateError } = require('../uploads');
const ai = require('../services/ai');
const activity = require('../services/activity');
const { generateSuggestions, countNeedingReview } = require('../services/suggestions');

// Certificates arrive as base64 JSON (no multipart parser available in this
// environment), so item create/update need a larger body cap than the 1MB
// default -- a 5MB file is roughly 6.7MB once base64-encoded.
const ITEM_BODY_MAX_BYTES = 8_000_000;

function serialize(item) {
  const days = daysUntil(item.expiry_date);
  const status = computeStatus(item.expiry_date);
  return {
    id: item.id,
    clientId: item.client_id,
    name: item.name,
    issueDate: item.issue_date,
    expiryDate: item.expiry_date,
    notes: item.notes,
    status,
    daysUntilExpiry: days,
    daysLabel: daysLabel(days),
    hasCertificate: !!item.certificate_filename,
    certificateOriginalName: item.certificate_original_name,
    certificateMimeType: item.certificate_mime_type,
    certificateSize: item.certificate_size,
    // Feature 3/9 — populated only if an AI analysis was reviewed and
    // confirmed at save time; NULL for every item created the manual way.
    extractedDocumentType: item.extracted_document_type,
    extractedCertificateNumber: item.extracted_certificate_number,
    extractedIssuingAuthority: item.extracted_issuing_authority,
    category: item.category,
    // Feature 5 — centralized, rule-based, computed fresh every read.
    aiInsight: ai.generateComplianceInsight({ status, daysUntilExpiry: days, name: item.name }),
  };
}

// The single authorization point for every compliance-item and certificate
// route below. Accountants must own the business via accountant_id and pass
// an explicit id in the URL; owners are resolved via their own linked
// business and never take a business id from the request at all -- there is
// no code path where an owner's request can specify someone else's business.
function resolveBusiness(ctx, explicitId) {
  if (ctx.user.role === 'accountant') {
    if (!explicitId) return null;
    return db.prepare('SELECT * FROM clients WHERE id = ? AND accountant_id = ?').get(explicitId, ctx.user.userId);
  }
  if (ctx.user.role === 'owner') {
    return db.prepare('SELECT * FROM clients WHERE linked_user_id = ?').get(ctx.user.userId);
  }
  return null;
}

function notFound(res) {
  return sendJSON(res, 404, { error: 'Business not found' });
}

function list(req, res, ctx, explicitId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return notFound(res);
  const rows = db
    .prepare('SELECT * FROM compliance_items WHERE client_id = ? ORDER BY expiry_date ASC')
    .all(business.id);
  sendJSON(res, 200, rows.map(serialize));
}

async function create(req, res, ctx, explicitId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return notFound(res);

  let body;
  try {
    body = await readBody(req, ITEM_BODY_MAX_BYTES);
  } catch (err) {
    return sendJSON(res, 413, { error: err.message === 'Body too large' ? 'Upload is too large.' : 'Invalid request body.' });
  }
  const { name, issueDate, expiryDate, notes, certificate, extractedDocumentType, extractedCertificateNumber, extractedIssuingAuthority, category } = body;
  if (!name || !expiryDate) return sendJSON(res, 400, { error: 'name and expiryDate are required' });

  let cert = null;
  if (certificate) {
    try {
      cert = saveCertificate(certificate);
    } catch (err) {
      if (err instanceof CertificateError) return sendJSON(res, err.status, { error: err.message });
      throw err;
    }
  }

  const result = db
    .prepare(
      `INSERT INTO compliance_items
        (client_id, name, issue_date, expiry_date, notes,
         certificate_filename, certificate_original_name, certificate_mime_type, certificate_size,
         extracted_document_type, extracted_certificate_number, extracted_issuing_authority, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      business.id,
      name,
      issueDate || null,
      expiryDate,
      notes || null,
      cert ? cert.filename : null,
      cert ? cert.originalName : null,
      cert ? cert.mimeType : null,
      cert ? cert.size : null,
      // Feature 3/4/9 — only ever written here because the user reviewed
      // and confirmed them by hitting Save; analysis alone never writes
      // to the database (see POST /api/ai/analyze-certificate).
      extractedDocumentType || null,
      extractedCertificateNumber || null,
      extractedIssuingAuthority || null,
      category || null
    );

  const row = db.prepare('SELECT * FROM compliance_items WHERE id = ?').get(Number(result.lastInsertRowid));
  activity.log(business.id, ctx.user.userId, 'item_added', `Compliance item added: ${name}`);
  if (cert) activity.log(business.id, ctx.user.userId, 'certificate_uploaded', `Certificate uploaded for ${name}`);
  sendJSON(res, 201, serialize(row));
}

async function update(req, res, ctx, explicitId, itemId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return notFound(res);
  const existing = db
    .prepare('SELECT * FROM compliance_items WHERE id = ? AND client_id = ?')
    .get(itemId, business.id);
  if (!existing) return sendJSON(res, 404, { error: 'Compliance item not found' });

  let body;
  try {
    body = await readBody(req, ITEM_BODY_MAX_BYTES);
  } catch (err) {
    return sendJSON(res, 413, { error: err.message === 'Body too large' ? 'Upload is too large.' : 'Invalid request body.' });
  }
  const name = body.name ?? existing.name;
  const issueDate = body.issueDate ?? existing.issue_date;
  const expiryDate = body.expiryDate ?? existing.expiry_date;
  const notes = body.notes ?? existing.notes;
  const extractedDocumentType = body.extractedDocumentType ?? existing.extracted_document_type;
  const extractedCertificateNumber = body.extractedCertificateNumber ?? existing.extracted_certificate_number;
  const extractedIssuingAuthority = body.extractedIssuingAuthority ?? existing.extracted_issuing_authority;
  const category = body.category ?? existing.category;

  // certificate: undefined = leave as-is, null = remove, object = replace.
  let certFilename = existing.certificate_filename;
  let certOriginalName = existing.certificate_original_name;
  let certMimeType = existing.certificate_mime_type;
  let certSize = existing.certificate_size;

  if (body.certificate === null) {
    deleteCertificateFile(existing.certificate_filename);
    certFilename = null;
    certOriginalName = null;
    certMimeType = null;
    certSize = null;
  } else if (body.certificate) {
    let cert;
    try {
      cert = saveCertificate(body.certificate);
    } catch (err) {
      if (err instanceof CertificateError) return sendJSON(res, err.status, { error: err.message });
      throw err;
    }
    deleteCertificateFile(existing.certificate_filename); // replace: drop the old file
    certFilename = cert.filename;
    certOriginalName = cert.originalName;
    certMimeType = cert.mimeType;
    certSize = cert.size;
  }

  db.prepare(
    `UPDATE compliance_items SET name = ?, issue_date = ?, expiry_date = ?, notes = ?,
       certificate_filename = ?, certificate_original_name = ?, certificate_mime_type = ?, certificate_size = ?,
       extracted_document_type = ?, extracted_certificate_number = ?, extracted_issuing_authority = ?, category = ?
     WHERE id = ?`
  ).run(
    name, issueDate, expiryDate, notes, certFilename, certOriginalName, certMimeType, certSize,
    extractedDocumentType, extractedCertificateNumber, extractedIssuingAuthority, category,
    itemId
  );

  // Log at most one certificate event plus the general update, not a
  // field-by-field diff — see services/activity.js on why descriptions
  // stay generic.
  if (body.certificate === null) {
    activity.log(business.id, ctx.user.userId, 'certificate_removed', `Certificate removed from ${name}`);
  } else if (body.certificate) {
    activity.log(business.id, ctx.user.userId, 'certificate_uploaded', `Certificate uploaded for ${name}`);
  }
  activity.log(business.id, ctx.user.userId, 'item_updated', `${name} updated`);

  const row = db.prepare('SELECT * FROM compliance_items WHERE id = ?').get(itemId);
  sendJSON(res, 200, serialize(row));
}

function remove(req, res, ctx, explicitId, itemId) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return notFound(res);
  const existing = db
    .prepare('SELECT * FROM compliance_items WHERE id = ? AND client_id = ?')
    .get(itemId, business.id);
  if (!existing) return sendJSON(res, 404, { error: 'Compliance item not found' });

  deleteCertificateFile(existing.certificate_filename);
  db.prepare('DELETE FROM notifications WHERE compliance_item_id = ?').run(itemId);
  db.prepare('DELETE FROM compliance_items WHERE id = ?').run(itemId);
  activity.log(business.id, ctx.user.userId, 'item_removed', `Compliance item removed: ${existing.name}`);
  sendJSON(res, 200, { ok: true });
}

// Authenticated certificate download/preview. The stored filename never
// comes from the request -- it's looked up from the DB row after confirming
// the requester's business owns this item, so guessing a URL or filename
// gets nothing without a valid, authorized session.
function getCertificate(req, res, ctx, explicitId, itemId, query) {
  const business = resolveBusiness(ctx, explicitId);
  if (!business) return notFound(res);
  const item = db.prepare('SELECT * FROM compliance_items WHERE id = ? AND client_id = ?').get(itemId, business.id);
  if (!item) return sendJSON(res, 404, { error: 'Compliance item not found' });
  if (!item.certificate_filename) return sendJSON(res, 404, { error: 'No certificate uploaded for this item' });

  let filePath;
  try {
    filePath = certificatePath(item.certificate_filename);
  } catch {
    return sendJSON(res, 400, { error: 'Invalid file reference' });
  }
  if (!fs.existsSync(filePath)) {
    return sendJSON(res, 404, { error: 'The certificate file is missing from storage' });
  }

  const disposition = query.get('download') === '1' ? 'attachment' : 'inline';
  const safeName = (item.certificate_original_name || 'certificate').replace(/["\\]/g, '_');
  res.writeHead(200, {
    'Content-Type': item.certificate_mime_type || 'application/octet-stream',
    'Content-Disposition': `${disposition}; filename="${safeName}"`,
    'Cache-Control': 'private, max-age=0, no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

// Feature 6 — Compliance Health for the owner's single business. Same
// generatePortfolioSummary() function the accountant dashboard uses, just
// without a businessCount — that's what switches it to the single-business
// summary shape (see services/ai.js).
// Feature 6 — Compliance Health for the owner's single business. Same
// generatePortfolioSummary() function the accountant dashboard uses, just
// without a businessCount — that's what switches it to the single-business
// summary shape (see services/ai.js).
function myHealth(req, res, ctx) {
  const business = resolveBusiness(ctx, undefined);
  if (!business) return notFound(res);
  const rows = db.prepare('SELECT * FROM compliance_items WHERE client_id = ?').all(business.id);
  const items = rows.map((r) => ({ status: computeStatus(r.expiry_date), daysUntilExpiry: daysUntil(r.expiry_date), name: r.name }));

  // Compliance Intelligence — same rules engine and matching logic the
  // suggestions endpoint uses, so this count can never disagree with what
  // the owner sees on their own "Areas to Review" list.
  const suggestions = generateSuggestions(business, rows, computeStatus, daysUntil);
  const reviewCount = countNeedingReview(suggestions);

  sendJSON(res, 200, ai.generatePortfolioSummary({ items, reviewCount }));
}

module.exports = { list, create, update, remove, getCertificate, serialize, resolveBusiness, myHealth };
