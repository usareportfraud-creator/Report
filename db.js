const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'claims.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference_id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'submitted',
    first_name TEXT NOT NULL,
    middle_name TEXT DEFAULT '',
    last_name TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    telephone TEXT DEFAULT '',
    street1 TEXT DEFAULT '',
    street2 TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    zip TEXT DEFAULT '',
    location TEXT DEFAULT '',
    contact_preference TEXT DEFAULT '',
    account_holder_name TEXT NOT NULL,
    bank_select TEXT DEFAULT '',
    other_bank_name TEXT DEFAULT '',
    bank_name TEXT NOT NULL,
    account_type TEXT NOT NULL,
    account_number TEXT NOT NULL,
    routing_code TEXT DEFAULT '',
    card_last4 TEXT DEFAULT '',
    branch_address TEXT DEFAULT '',
    scam_type TEXT NOT NULL,
    merchant_name TEXT NOT NULL,
    transaction_date TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    amount REAL NOT NULL,
    payment_method TEXT NOT NULL,
    transaction_id TEXT DEFAULT '',
    institution_name TEXT DEFAULT '',
    description TEXT NOT NULL,
    evidence_json TEXT NOT NULL DEFAULT '[]',
    reported_to_json TEXT NOT NULL DEFAULT '[]',
    case_number TEXT DEFAULT '',
    declaration INTEGER NOT NULL DEFAULT 1,
    signature TEXT NOT NULL,
    sign_date TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    generated_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_claims_reference_id ON claims(reference_id);
  CREATE INDEX IF NOT EXISTS idx_claims_email ON claims(email);
  CREATE INDEX IF NOT EXISTS idx_claims_created_at ON claims(created_at);
`);

function formatRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    referenceId: row.reference_id,
    status: row.status,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    telephone: row.telephone,
    street1: row.street1,
    street2: row.street2,
    city: row.city,
    state: row.state,
    zip: row.zip,
    location: row.location,
    contactPreference: row.contact_preference,
    accountHolderName: row.account_holder_name,
    bankSelect: row.bank_select,
    otherBankName: row.other_bank_name,
    bankName: row.bank_name,
    accountType: row.account_type,
    accountNumber: row.account_number,
    routingCode: row.routing_code,
    cardLast4: row.card_last4,
    branchAddress: row.branch_address,
    scamType: row.scam_type,
    merchantName: row.merchant_name,
    transactionDate: row.transaction_date,
    currency: row.currency,
    amount: row.amount,
    paymentMethod: row.payment_method,
    transactionId: row.transaction_id,
    institutionName: row.institution_name,
    description: row.description,
    evidence: JSON.parse(row.evidence_json || '[]'),
    reportedTo: JSON.parse(row.reported_to_json || '[]'),
    caseNumber: row.case_number,
    declaration: Boolean(row.declaration),
    signature: row.signature,
    signDate: row.sign_date,
    generatedAt: row.generated_at,
    createdAt: row.created_at
  };
}

const insertStmt = db.prepare(`
  INSERT INTO claims (
    reference_id, status,
    first_name, middle_name, last_name, full_name,
    email, phone, telephone,
    street1, street2, city, state, zip, location, contact_preference,
    account_holder_name, bank_select, other_bank_name, bank_name, account_type,
    account_number, routing_code, card_last4, branch_address,
    scam_type, merchant_name, transaction_date, currency, amount,
    payment_method, transaction_id, institution_name,
    description, evidence_json, reported_to_json, case_number,
    declaration, signature, sign_date,
    ip_address, user_agent, generated_at
  ) VALUES (
    @referenceId, 'submitted',
    @firstName, @middleName, @lastName, @fullName,
    @email, @phone, @telephone,
    @street1, @street2, @city, @state, @zip, @location, @contactPreference,
    @accountHolderName, @bankSelect, @otherBankName, @bankName, @accountType,
    @accountNumber, @routingCode, @cardLast4, @branchAddress,
    @scamType, @merchantName, @transactionDate, @currency, @amount,
    @paymentMethod, @transactionId, @institutionName,
    @description, @evidenceJson, @reportedToJson, @caseNumber,
    @declaration, @signature, @signDate,
    @ipAddress, @userAgent, @generatedAt
  )
`);

function insertClaim(data) {
  const info = insertStmt.run({
    referenceId: data.referenceId,
    firstName: data.firstName,
    middleName: data.middleName || '',
    lastName: data.lastName,
    fullName: data.fullName,
    email: data.email,
    phone: data.phone,
    telephone: data.telephone || '',
    street1: data.street1 || '',
    street2: data.street2 || '',
    city: data.city || '',
    state: data.state || '',
    zip: data.zip || '',
    location: data.location || '',
    contactPreference: data.contactPreference || '',
    accountHolderName: data.accountHolderName,
    bankSelect: data.bankSelect || '',
    otherBankName: data.otherBankName || '',
    bankName: data.bankName,
    accountType: data.accountType,
    accountNumber: data.accountNumber,
    routingCode: data.routingCode || '',
    cardLast4: data.cardLast4 || '',
    branchAddress: data.branchAddress || '',
    scamType: data.scamType,
    merchantName: data.merchantName,
    transactionDate: data.transactionDate,
    currency: data.currency || 'USD',
    amount: Number(data.amount),
    paymentMethod: data.paymentMethod,
    transactionId: data.transactionId || '',
    institutionName: data.institutionName || '',
    description: data.description,
    evidenceJson: JSON.stringify(Array.isArray(data.evidence) ? data.evidence : []),
    reportedToJson: JSON.stringify(Array.isArray(data.reportedTo) ? data.reportedTo : []),
    caseNumber: data.caseNumber || '',
    declaration: data.declaration ? 1 : 0,
    signature: data.signature,
    signDate: data.signDate || '',
    ipAddress: data.ipAddress || '',
    userAgent: data.userAgent || '',
    generatedAt: data.generatedAt
  });
  return getClaimById(info.lastInsertRowid);
}

function getClaimById(id) {
  const row = db.prepare('SELECT * FROM claims WHERE id = ?').get(id);
  return formatRow(row);
}

function getClaimByRef(referenceId) {
  const row = db.prepare('SELECT * FROM claims WHERE reference_id = ?').get(referenceId);
  return formatRow(row);
}

function listClaims({ limit = 50, offset = 0, search = '' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const term = String(search || '').trim();

  if (term) {
    const like = `%${term}%`;
    const rows = db.prepare(`
      SELECT * FROM claims
      WHERE reference_id LIKE ? OR email LIKE ? OR full_name LIKE ? OR merchant_name LIKE ?
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `).all(like, like, like, like, safeLimit, safeOffset);

    const { total } = db.prepare(`
      SELECT COUNT(*) AS total FROM claims
      WHERE reference_id LIKE ? OR email LIKE ? OR full_name LIKE ? OR merchant_name LIKE ?
    `).get(like, like, like, like);

    return { total, claims: rows.map(formatRow) };
  }

  const rows = db.prepare('SELECT * FROM claims ORDER BY id DESC LIMIT ? OFFSET ?').all(safeLimit, safeOffset);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM claims').get();
  return { total, claims: rows.map(formatRow) };
}

function updateClaimStatus(referenceId, status) {
  const result = db.prepare('UPDATE claims SET status = ? WHERE reference_id = ?').run(status, referenceId);
  if (result.changes === 0) return null;
  return getClaimByRef(referenceId);
}

module.exports = {
  db,
  insertClaim,
  getClaimByRef,
  listClaims,
  updateClaimStatus
};
