require('dotenv').config();

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { insertClaim, getClaimByRef, listClaims, updateClaimStatus } = require('./db');

const app = express();
const PORT = Number(process.env.PORT) || 1010;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || '';

const DEFAULT_ORIGINS = 'https://usareportfraud-creator.github.io,http://localhost:1010';
const allowedOrigins = (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key']
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function generateReferenceId() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
  return `RF-${year}-${suffix}`;
}

function validateClaimPayload(body) {
  const errors = [];
  const str = (v) => (typeof v === 'string' ? v.trim() : '');

  if (!str(body.firstName)) errors.push('firstName is required');
  if (!str(body.lastName)) errors.push('lastName is required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(body.email))) errors.push('Valid email is required');
  if (str(body.phone).length < 7) errors.push('Valid phone number is required');

  if (!str(body.accountHolderName)) errors.push('accountHolderName is required');
  if (!str(body.bankName)) errors.push('bankName is required');
  if (!str(body.accountType)) errors.push('accountType is required');
  if (!str(body.accountNumber)) errors.push('accountNumber is required');

  if (!str(body.scamType)) errors.push('scamType is required');
  if (!str(body.merchantName)) errors.push('merchantName is required');
  if (!str(body.transactionDate)) errors.push('transactionDate is required');

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push('amount must be a positive number');
  if (!str(body.paymentMethod)) errors.push('paymentMethod is required');

  if (str(body.description).length < 15) {
    errors.push('description must be at least 15 characters');
  }
  if (body.declaration !== true) {
    errors.push('declaration must be accepted');
  }
  if (!str(body.signature)) errors.push('signature is required');

  return errors;
}

function requireAdminKey(req, res, next) {
  if (!ADMIN_API_KEY) {
    return res.status(503).json({ error: 'Admin API key is not configured on server' });
  }
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = String(req.headers['x-api-key'] || bearerToken || '');

  const expectedBuf = Buffer.from(ADMIN_API_KEY);
  const providedBuf = Buffer.from(provided);
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

app.get('/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.post('/api/claims', (req, res) => {
  try {
    const body = req.body || {};
    const errors = validateClaimPayload(body);
    if (errors.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }

    const firstName = body.firstName.trim();
    const middleName = (body.middleName || '').trim();
    const lastName = body.lastName.trim();
    const fullName = (body.fullName || [firstName, middleName, lastName].filter(Boolean).join(' ')).trim();

    let referenceId = typeof body.referenceId === 'string' && /^RF-\d{4}-[A-Z0-9]{4,10}$/.test(body.referenceId.trim())
      ? body.referenceId.trim()
      : generateReferenceId();

    while (getClaimByRef(referenceId)) {
      referenceId = generateReferenceId();
    }

    const generatedAt = body.generatedAt || new Date().toISOString();
    const ipAddress = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    const userAgent = (req.headers['user-agent'] || '').toString().slice(0, 500);

    const saved = insertClaim({
      ...body,
      referenceId,
      firstName,
      middleName,
      lastName,
      fullName,
      email: body.email.trim(),
      phone: body.phone.trim(),
      accountHolderName: body.accountHolderName.trim(),
      bankName: body.bankName.trim(),
      accountType: body.accountType.trim(),
      accountNumber: body.accountNumber.trim(),
      scamType: body.scamType.trim(),
      merchantName: body.merchantName.trim(),
      transactionDate: body.transactionDate.trim(),
      paymentMethod: body.paymentMethod.trim(),
      description: body.description.trim(),
      signature: body.signature.trim(),
      generatedAt,
      ipAddress,
      userAgent
    });

    return res.status(201).json({
      success: true,
      referenceId: saved.referenceId,
      generatedAt: saved.generatedAt,
      claim: saved
    });
  } catch (err) {
    console.error('Error saving claim:', err);
    return res.status(500).json({ error: 'Failed to save claim' });
  }
});

app.get('/api/claims', requireAdminKey, (req, res) => {
  const { limit, offset, search } = req.query;
  const result = listClaims({ limit, offset, search });
  res.json(result);
});

app.get('/api/claims/export/csv', requireAdminKey, (req, res) => {
  const { claims } = listClaims({ limit: 200, offset: 0, search: req.query.search || '' });
  const headers = [
    'referenceId', 'status', 'createdAt', 'fullName', 'email', 'phone',
    'bankName', 'accountType', 'accountNumber', 'scamType', 'merchantName',
    'transactionDate', 'currency', 'amount', 'paymentMethod', 'transactionId',
    'caseNumber', 'signature'
  ];

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [
    headers.join(','),
    ...claims.map((c) => headers.map((h) => escapeCsv(c[h])).join(','))
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="claims-export.csv"');
  res.send(lines.join('\n'));
});

app.get('/api/claims/:referenceId', requireAdminKey, (req, res) => {
  const claim = getClaimByRef(req.params.referenceId);
  if (!claim) {
    return res.status(404).json({ error: 'Claim not found' });
  }
  return res.json(claim);
});

app.patch('/api/claims/:referenceId/status', requireAdminKey, (req, res) => {
  const allowed = ['submitted', 'under_review', 'resolved', 'closed'];
  const status = String(req.body?.status || '').trim();
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Allowed: ${allowed.join(', ')}` });
  }
  const updated = updateClaimStatus(req.params.referenceId, status);
  if (!updated) {
    return res.status(404).json({ error: 'Claim not found' });
  }
  return res.json(updated);
});

app.use((err, req, res, next) => {
  if (err && err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed by CORS' });
  }
  return next(err);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Fraud Claim Backend listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
