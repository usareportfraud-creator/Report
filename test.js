const assert = require('assert');
const fs = require('fs');
const path = require('path');

const testDbPath = path.join(__dirname, 'data', 'test-claims.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

process.env.DB_PATH = testDbPath;
process.env.ADMIN_API_KEY = 'test-secret-key';
process.env.ALLOWED_ORIGINS = 'https://usareportfraud-creator.github.io,http://localhost:1010';

const app = require('./server');

async function runTests() {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.strictEqual(healthRes.status, 200);
    const health = await healthRes.json();
    assert.strictEqual(health.ok, true);

    // 2. Validation error on empty POST
    const badRes = await fetch(`${baseUrl}/api/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.strictEqual(badRes.status, 400);

    // 3. Valid claim submission
    const samplePayload = {
      firstName: 'Jordan',
      middleName: 'Lee',
      lastName: 'Taylor',
      fullName: 'Jordan Lee Taylor',
      email: 'jordan.taylor@example.com',
      phone: '+1 (404) 555-0192',
      telephone: '+1 (404) 555-0144',
      street1: '123 Peachtree St NE',
      street2: 'Suite 400',
      city: 'Atlanta',
      state: 'GA',
      zip: '30303',
      location: '123 Peachtree St NE, Suite 400, Atlanta, GA, 30303',
      contactPreference: 'Email',
      accountHolderName: 'Jordan Lee Taylor',
      bankSelect: 'JPMorgan Chase Bank',
      otherBankName: '',
      bankName: 'JPMorgan Chase Bank',
      accountType: 'Checking Account',
      accountNumber: '****6789',
      routingCode: '021000021',
      cardLast4: '4242',
      branchAddress: 'Atlanta Midtown Branch',
      scamType: 'Online Shopping / Non-Delivery',
      merchantName: 'DirectDealsOutlet-Shop.com',
      transactionDate: '2026-12-10',
      currency: 'USD',
      amount: '249.99',
      paymentMethod: 'Credit Card',
      transactionId: 'TXN-88412093',
      institutionName: 'Chase Visa',
      description: 'Purchased electronics from the website listed above. Received a fake tracking number.',
      evidence: ['Bank / Card Statement', 'Screenshots / Chat Logs'],
      reportedTo: ['Bank / Card Issuer'],
      caseNumber: 'BNK-2026-9910',
      declaration: true,
      signature: 'Jordan Taylor',
      signDate: '2026-12-10'
    };

    const postRes = await fetch(`${baseUrl}/api/claims`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://usareportfraud-creator.github.io'
      },
      body: JSON.stringify(samplePayload)
    });
    assert.strictEqual(postRes.status, 201);
    assert.strictEqual(postRes.headers.get('access-control-allow-origin'), 'https://usareportfraud-creator.github.io');
    const created = await postRes.json();
    assert.strictEqual(created.success, true);
    assert.match(created.referenceId, /^RF-\d{4}-[A-Z0-9]+$/);
    assert.strictEqual(created.claim.amount, 249.99);
    assert.deepStrictEqual(created.claim.evidence, ['Bank / Card Statement', 'Screenshots / Chat Logs']);

    // 4. Unauthorized admin access
    const unauthRes = await fetch(`${baseUrl}/api/claims`);
    assert.strictEqual(unauthRes.status, 401);

    // 5. Authorized list + search
    const listRes = await fetch(`${baseUrl}/api/claims?search=Jordan`, {
      headers: { 'x-api-key': 'test-secret-key' }
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.total, 1);
    assert.strictEqual(listData.claims[0].referenceId, created.referenceId);

    // 6. Get single claim
    const getRes = await fetch(`${baseUrl}/api/claims/${created.referenceId}`, {
      headers: { Authorization: 'Bearer test-secret-key' }
    });
    assert.strictEqual(getRes.status, 200);
    const single = await getRes.json();
    assert.strictEqual(single.email, 'jordan.taylor@example.com');

    // 7. Update status
    const patchRes = await fetch(`${baseUrl}/api/claims/${created.referenceId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'test-secret-key'
      },
      body: JSON.stringify({ status: 'under_review' })
    });
    assert.strictEqual(patchRes.status, 200);
    const updated = await patchRes.json();
    assert.strictEqual(updated.status, 'under_review');

    // 8. Export CSV
    const csvRes = await fetch(`${baseUrl}/api/claims/export/csv`, {
      headers: { 'x-api-key': 'test-secret-key' }
    });
    assert.strictEqual(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert(csvText.includes(created.referenceId));
    assert(csvText.includes('DirectDealsOutlet-Shop.com'));

    console.log('All 8 backend API tests passed!');
  } finally {
    server.close();
    const { db } = require('./db');
    db.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
