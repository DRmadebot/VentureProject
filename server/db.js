const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'venture.db'));

db.exec(`PRAGMA foreign_keys = ON;`);

// ---------------------------------------------------------------------------
// Fresh-install schema. Role has no CHECK constraint (validated in app code
// instead) so new roles/values don't require a future table rebuild.
// `clients` is the historical table name; it now represents "Business" for
// both accountant-managed and self-managed (owner) businesses — see
// DATA_MODEL.md. accountant_id is nullable: a business can exist with no
// accountant at all.
// ---------------------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS accountant_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
    firm_name TEXT NOT NULL,
    phone TEXT
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    accountant_id INTEGER REFERENCES users(id),
    business_name TEXT NOT NULL,
    business_type TEXT,
    industry TEXT,
    location TEXT,
    registration_id TEXT,
    contact_person TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    linked_user_id INTEGER UNIQUE REFERENCES users(id),
    invite_token_hash TEXT,
    invite_expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS compliance_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    name TEXT NOT NULL,
    issue_date TEXT,
    expiry_date TEXT NOT NULL,
    notes TEXT,
    certificate_filename TEXT,
    certificate_original_name TEXT,
    certificate_mime_type TEXT,
    certificate_size INTEGER,
    -- Reserved for a future OCR/AI extraction pipeline (see DATA_MODEL.md).
    -- Always NULL today; nothing writes to these yet.
    extracted_document_type TEXT,
    extracted_certificate_number TEXT,
    extracted_issuing_authority TEXT,
    category TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_clients_accountant ON clients(accountant_id);
  CREATE INDEX IF NOT EXISTS idx_items_client ON compliance_items(client_id);

  -- Feature: in-app reminders. Generated lazily (on read), not by a cron —
  -- see server/routes/notifications.js. The UNIQUE constraint is what
  -- actually prevents duplicates; app code never has to track "did I
  -- already send this" separately. email_sent_at is unused today and
  -- exists so a future worker can pick up unsent rows without a migration.
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    compliance_item_id INTEGER NOT NULL REFERENCES compliance_items(id),
    type TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    read_at TEXT,
    email_sent_at TEXT,
    UNIQUE(user_id, compliance_item_id, type)
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);

  -- Feature: lightweight activity log. Descriptions are deliberately
  -- generic (item names, not certificate contents or file paths) — see
  -- server/services/activity.js.
  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    actor_user_id INTEGER REFERENCES users(id),
    event_type TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_activity_client ON activity_log(client_id);
`);

// ---------------------------------------------------------------------------
// Migrations for databases created before this change. Each is idempotent
// and safe to run on every boot — they check current state before acting so
// re-running them on an already-migrated DB is a no-op.
// ---------------------------------------------------------------------------

function tableSql(name) {
  const row = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`).get(name);
  return row ? row.sql : null;
}

function columnExists(table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === column);
}

function addColumnIfMissing(table, column, columnDefSql) {
  if (!columnExists(table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDefSql}`);
  }
}

// 1. users.role: old DBs have a CHECK(role IN ('accountant','client')).
//    Rebuild without the CHECK and remap 'client' -> 'owner' (an invited
//    business login is the same concept as a self-registered business
//    owner in the new model — see DATA_MODEL.md "Role unification").
function migrateUsersRole() {
  const sql = tableSql('users');
  if (sql && sql.includes("'client'")) {
    // Renaming a table that other tables reference by FK trips SQLite's FK
    // checker mid-migration even though the rebuilt table has the same
    // rows under the same ids. Toggling the pragma must happen outside a
    // transaction, then re-enabled once the swap is complete.
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(`ALTER TABLE users RENAME TO users_old_migrating`);
      db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);
      db.exec(`
        INSERT INTO users (id, email, password_hash, role, created_at)
        SELECT id, email, password_hash,
               CASE WHEN role = 'client' THEN 'owner' ELSE role END,
               created_at
        FROM users_old_migrating
      `);
      db.exec(`DROP TABLE users_old_migrating`);
      db.exec('COMMIT');
      console.log('[migrate] users.role: dropped CHECK constraint, remapped client -> owner');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

// 2. clients.accountant_id: old DBs have NOT NULL. Rebuild nullable so a
//    business can exist with no accountant. Also ensures the new business_*
//    columns exist even if step 3 below didn't run yet for some reason.
function migrateClientsAccountantNullable() {
  const sql = tableSql('clients');
  if (sql && /accountant_id\s+INTEGER\s+NOT\s+NULL/i.test(sql)) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(`ALTER TABLE clients RENAME TO clients_old_migrating`);
      db.exec(`
        CREATE TABLE clients (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          accountant_id INTEGER REFERENCES users(id),
          business_name TEXT NOT NULL,
          business_type TEXT,
          industry TEXT,
          location TEXT,
          registration_id TEXT,
          contact_person TEXT,
          contact_email TEXT,
          contact_phone TEXT,
          linked_user_id INTEGER UNIQUE REFERENCES users(id),
          invite_token_hash TEXT,
          invite_expires_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);
      db.exec(`
        INSERT INTO clients (id, accountant_id, business_name, registration_id,
                              contact_person, contact_email, contact_phone,
                              linked_user_id, invite_token_hash, invite_expires_at, created_at)
        SELECT id, accountant_id, business_name, registration_id,
               contact_person, contact_email, contact_phone,
               linked_user_id, invite_token_hash, invite_expires_at, created_at
        FROM clients_old_migrating
      `);
      db.exec(`DROP TABLE clients_old_migrating`);
      db.exec(`CREATE INDEX IF NOT EXISTS idx_clients_accountant ON clients(accountant_id)`);
      db.exec('COMMIT');
      console.log('[migrate] clients.accountant_id is now nullable; added business_type/industry/location');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  } else {
    // Table already nullable (fresh install or already migrated) — just
    // make sure the newer optional columns are present.
    addColumnIfMissing('clients', 'business_type', 'business_type TEXT');
    addColumnIfMissing('clients', 'industry', 'industry TEXT');
    addColumnIfMissing('clients', 'location', 'location TEXT');
  }
}

// 3. compliance_items: add certificate + reserved-for-later columns.
function migrateComplianceItemColumns() {
  addColumnIfMissing('compliance_items', 'certificate_filename', 'certificate_filename TEXT');
  addColumnIfMissing('compliance_items', 'certificate_original_name', 'certificate_original_name TEXT');
  addColumnIfMissing('compliance_items', 'certificate_mime_type', 'certificate_mime_type TEXT');
  addColumnIfMissing('compliance_items', 'certificate_size', 'certificate_size INTEGER');
  addColumnIfMissing('compliance_items', 'extracted_document_type', 'extracted_document_type TEXT');
  addColumnIfMissing('compliance_items', 'extracted_certificate_number', 'extracted_certificate_number TEXT');
  addColumnIfMissing('compliance_items', 'extracted_issuing_authority', 'extracted_issuing_authority TEXT');
  addColumnIfMissing('compliance_items', 'category', 'category TEXT');
}

// 4. users: subscription tier + a simple lifetime AI-analysis usage counter
//    (illustrative gating for Free/Pro — see README "Subscription tiers").
function migrateSubscriptionColumns() {
  addColumnIfMissing('users', 'subscription_tier', "subscription_tier TEXT NOT NULL DEFAULT 'free'");
  addColumnIfMissing('users', 'ai_analyses_used', 'ai_analyses_used INTEGER NOT NULL DEFAULT 0');
}

migrateUsersRole();
migrateClientsAccountantNullable();
migrateComplianceItemColumns();
migrateSubscriptionColumns();

module.exports = db;
