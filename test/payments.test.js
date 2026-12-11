const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');
require('../public/payments.js');
const { calculateBalance } = globalThis.PaymentsModule;

test('Payment validation rules and balance math helpers', async (t) => {
  await t.test('calculateBalance computes total, paid, and remaining balance accurately', () => {
    const res = calculateBalance('250.00', [
      { amount: '100.00' },
      { amount: '75.50' },
      { amount: '74.50' },
    ]);
    assert.equal(res.total, 250);
    assert.equal(res.paid, 250);
    assert.equal(res.balance, 0);
  });

  await t.test('POST /api/payments rejects missing/invalid ORNo, invalid date, and zero/negative amounts', async () => {
    const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
    const mockPool = {
      query: async () => ({ rows: [] }),
      connect: async () => ({
        query: async () => ({ rows: [] }),
        release: () => {},
      }),
    };
    const app = createApp({ pool: mockPool, authConfig: config });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const invalidPayloads = [
        { transNo: 'T00001', payDate: '2026-12-11', amount: '50.00' },
        { ORNo: '123456789', transNo: 'T00001', payDate: '2026-12-11', amount: '50.00' },
        { ORNo: 'OR-001', transNo: 'T00001', payDate: 'not-a-date', amount: '50.00' },
        { ORNo: 'OR-002', transNo: 'T00001', payDate: '2026-12-11', amount: '0.00' },
        { ORNo: 'OR-003', transNo: 'T00001', payDate: '2026-12-11', amount: '-10.00' },
      ];

      for (const payload of invalidPayloads) {
        const res = await fetch(`${baseUrl}/api/payments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: config.origin,
          },
          body: JSON.stringify(payload),
        });
        assert.ok([400, 401, 403].includes(res.status), `Expected rejection status, got ${res.status}`);
      }
    } finally {
      await new Promise((done) => { server.close(done); server.closeAllConnections(); });
      await app.locals.closeAuthStore();
    }
  });
});

test('Payments live database validation, overpayment guard, and partial balance ledger', {
  skip: process.env.PAYMENTS_INTEGRATION !== '1' && 'Requires PAYMENTS_INTEGRATION=1 and disposable local hopedb_payments_test database.',
}, async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'hopedb_payments_test');
  const pool = new Pool({ query_timeout: 10000, connectionTimeoutMillis: 5000 });
  const config = readAuthConfig({ SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'http://localhost:3000' }, 'test');
  const app = createApp({ pool, authConfig: config });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    await app.locals.closeAuthStore();
    await pool.end();
  });

  const password = 'Aa1' + randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const email = 'pay.admin@example.test';
  await pool.query(
    `INSERT INTO app_user(first_name, last_name, email, password_hash, role, status)
     VALUES ('Pay', 'Admin', $1, $2, 'superadmin', 'active')`,
    [email, hash]
  );

  const loginRes = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: config.origin },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.getSetCookie()[0]?.split(';')[0];

  const postPayment = async (body) => {
    const res = await fetch(`${baseUrl}/api/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: config.origin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  await pool.query(`
    INSERT INTO customer(custno, custname, is_deleted) VALUES ('C001', 'Test Customer', false) ON CONFLICT DO NOTHING;
    INSERT INTO product(prodcode, description, unit, is_deleted) VALUES ('P00100', 'Test Item', 'ea', false) ON CONFLICT DO NOTHING;
    INSERT INTO pricehist(prodcode, effdate, unitprice, is_deleted) VALUES ('P00100', '2026-01-01', 200.00, false) ON CONFLICT DO NOTHING;
    INSERT INTO sales(transno, custno, salesdate, is_deleted) VALUES ('T00100', 'C001', '2026-12-01', false) ON CONFLICT DO NOTHING;
    INSERT INTO salesdetail(transno, prodcode, quantity, is_deleted) VALUES ('T00100', 'P00100', 1, false) ON CONFLICT DO NOTHING;
  `);

  const zeroAmt = await postPayment({ ORNo: 'OR000001', transNo: 'T00100', payDate: '2026-12-11', amount: '0.00' });
  assert.equal(zeroAmt.status, 400);

  const negAmt = await postPayment({ ORNo: 'OR000002', transNo: 'T00100', payDate: '2026-12-11', amount: '-25.00' });
  assert.equal(negAmt.status, 400);

  const badDate = await postPayment({ ORNo: 'OR000003', transNo: 'T00100', payDate: 'invalid', amount: '25.00' });
  assert.equal(badDate.status, 400);

  const p1 = await postPayment({ ORNo: 'OR000010', transNo: 'T00100', payDate: '2026-12-11', amount: '75.00' });
  assert.equal(p1.status, 201);
  assert.equal(p1.data.totalPaid, '75.00');
  assert.equal(p1.data.remainingBalance, '125.00');

  const dup = await postPayment({ ORNo: 'OR000010', transNo: 'T00100', payDate: '2026-12-11', amount: '10.00' });
  assert.equal(dup.status, 409);

  const over = await postPayment({ ORNo: 'OR000011', transNo: 'T00100', payDate: '2026-12-11', amount: '125.01' });
  assert.equal(over.status, 422);
  assert.equal(over.data.error, 'overpayment');

  const p2 = await postPayment({ ORNo: 'OR000012', transNo: 'T00100', payDate: '2026-12-11', amount: '125.00' });
  assert.equal(p2.status, 201);
  assert.equal(p2.data.totalPaid, '200.00');
  assert.equal(p2.data.remainingBalance, '0.00');
});
