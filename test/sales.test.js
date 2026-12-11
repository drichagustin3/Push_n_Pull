const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createApp } = require('../src/create-app');
const { readAuthConfig } = require('../src/auth/config');

/**
 * S4-TST-01: Sales Transactions & Price-As-Of-Date (PRICEHIST) Integration Suite
 * Targets mounted /api/sales routes in src/sales/routes.js.
 */
const SALES_BASE = '/api/sales';
const AUTH_LOGIN_PATH = '/api/v1/auth/login';

test(
  'S4-TST-01: Sales headers, historical pricing, line CRUD, search, and totals',
  {
    skip:
      process.env.SALES_INTEGRATION !== '1'
        ? 'Requires SALES_INTEGRATION=1 and an active local PostgreSQL test database.'
        : false,
  },
  async (t) => {
    assert.equal(process.env.PGHOST, '127.0.0.1', 'PGHOST must be 127.0.0.1');
    assert.ok(process.env.PGDATABASE, 'PGDATABASE must be set');

    const pool = new Pool({ connectionTimeoutMillis: 5000, query_timeout: 5000 });
    let app;
    let server;

    t.after(async () => {
      if (server) {
        await new Promise((resolve) => {
          server.close(resolve);
          server.closeAllConnections();
        });
      }
      await app?.locals.closeAuthStore?.().catch(() => {});
      await pool.end().catch(() => {});
      setTimeout(() => process.exit(process.exitCode || 0), 250).unref();
    });

    const origin = 'http://127.0.0.1:3000';
    const authConfig = readAuthConfig(
      { SESSION_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin },
      'test',
    );
    app = createApp({ pool, authConfig });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const site = 'http://127.0.0.1:' + server.address().port;

    const password = 'Aa1' + randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(password, 12);
    const cookies = {};

    async function request(path, who, method = 'GET', body) {
      return fetch(site + path, {
        method,
        redirect: 'manual',
        headers: {
          Origin: origin,
          Accept: 'application/json',
          ...(cookies[who] ? { Cookie: cookies[who] } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    }

    // Authenticate test accounts
    for (const [who, role] of [
      ['admin', 'admin'],
      ['user', 'user'],
    ]) {
      const email = `${who}.s4.${randomBytes(3).toString('hex')}@example.test`;
      const { rows } = await pool.query(
        `INSERT INTO app_user(first_name, last_name, email, password_hash, role, status)
         VALUES ('S4', 'Tester', $1, $2, $3, 'active')
         RETURNING user_id`,
        [email, hash, role],
      );
      const login = await request(AUTH_LOGIN_PATH, undefined, 'POST', { email, password });
      assert.equal(login.status, 200, `Login failed for ${who}: ${await login.text()}`);
      const setCookie = login.headers.getSetCookie?.() || [];
      cookies[who] = (setCookie[0] || '').split(';')[0];
      assert.ok(rows[0].user_id && cookies[who], `Missing session cookie for ${who}`);
    }

    // Seed active/inactive reference records and price history
    const custActive = 'C-S4A';
    const custInactive = 'C-S4I';
    const empActive = 'E-S4A';
    const empInactive = 'E-S4I';
    const prodA = 'P-S4A';
    const prodB = 'P-S4B';

    await pool.query(
      `INSERT INTO public.customer(custno, custname, address, payterms, is_deleted)
       VALUES ($1, 'Acme S4 Active', '100 Test Ave', 'Net 30', false),
              ($2, 'Inactive Corp', '200 Old Rd', 'COD', true)
       ON CONFLICT (custno) DO NOTHING`,
      [custActive, custInactive],
    );

    await pool.query(
      `INSERT INTO public.employee(empno, lastname, firstname, gender, birthdate, hiredate, is_deleted)
       VALUES ($1, 'Reyes', 'Juan', 'M', '1992-05-10', '2021-01-15', false),
              ($2, 'Garcia', 'Pedro', 'M', '1988-08-20', '2019-03-01', true)
       ON CONFLICT (empno) DO NOTHING`,
      [empActive, empInactive],
    );

    await pool.query(
      `INSERT INTO public.product(prodcode, description, unit, is_deleted)
       VALUES ($1, 'Industrial Widget S4', 'pcs', false),
              ($2, 'Steel Bracket S4', 'pcs', false)
       ON CONFLICT (prodcode) DO NOTHING`,
      [prodA, prodB],
    );

    await pool.query(
      `INSERT INTO public.pricehist(prodcode, effdate, unitprice, is_deleted)
       VALUES ($1, '2026-01-01', 10.00, false),
              ($1, '2026-06-01', 25.00, false),
              ($2, '2026-02-01', 50.00, false)
       ON CONFLICT DO NOTHING`,
      [prodA, prodB],
    );

    // TC-SH-02: Client-forged transNo field is rejected by validateSale
    const forgedRes = await request(SALES_BASE, 'admin', 'POST', {
      transNo: 'T-999',
      salesDate: '2026-03-15',
      custNo: custActive,
      empNo: empActive,
    });
    assert.equal(forgedRes.status, 400, `Expected 400 when client passes transNo, got ${forgedRes.status}`);

    // TC-SH-01: Auto-numbered sale header creation
    const sale1Res = await request(SALES_BASE, 'admin', 'POST', {
      salesDate: '2026-03-15',
      custNo: custActive,
      empNo: empActive,
    });
    assert.equal(sale1Res.status, 201, `Expected 201 creating sale 1, got ${sale1Res.status}: ${await sale1Res.text()}`);
    const sale1 = await sale1Res.json();
    const sale1No = sale1.transNo || sale1.transno || sale1.data?.transNo;
    assert.ok(sale1No, 'Expected auto-generated transNo on created sale');

    // TC-SH-03: Inactive customer or salesperson is rejected (422)
    const badCustRes = await request(SALES_BASE, 'admin', 'POST', {
      salesDate: '2026-03-15',
      custNo: custInactive,
      empNo: empActive,
    });
    assert.equal(badCustRes.status, 422, `Expected 422 for inactive customer, got ${badCustRes.status}`);

    const badEmpRes = await request(SALES_BASE, 'admin', 'POST', {
      salesDate: '2026-03-15',
      custNo: custActive,
      empNo: empInactive,
    });
    assert.equal(badEmpRes.status, 422, `Expected 422 for inactive employee, got ${badEmpRes.status}`);

    // TC-HP-01 & TC-LI-01: Add line on 2026-03-15 sale -> resolves 10.00 (effective <= 2026-03-15)
    const addLine1Res = await request(`${SALES_BASE}/${encodeURIComponent(sale1No)}/details`, 'admin', 'POST', {
      prodCode: prodA,
      quantity: 3,
    });
    assert.equal(addLine1Res.status, 201, `Expected 201 adding line 1, got ${addLine1Res.status}: ${await addLine1Res.text()}`);

    // TC-LI-02 & TC-LI-03: Add second line, update quantity, soft-delete line, verify recalculated total
    const addLine2Res = await request(`${SALES_BASE}/${encodeURIComponent(sale1No)}/details`, 'admin', 'POST', {
      prodCode: prodB,
      quantity: 2,
    });
    assert.equal(addLine2Res.status, 201, `Expected 201 adding line 2, got ${addLine2Res.status}`);

    const updateLine1Res = await request(
      `${SALES_BASE}/${encodeURIComponent(sale1No)}/details/${encodeURIComponent(prodA)}`,
      'admin',
      'PUT',
      { quantity: 4 },
    );
    assert.equal(updateLine1Res.status, 200, `Expected 200 updating line 1, got ${updateLine1Res.status}`);

    const deleteLine2Res = await request(
      `${SALES_BASE}/${encodeURIComponent(sale1No)}/details/${encodeURIComponent(prodB)}`,
      'admin',
      'DELETE',
    );
    assert.equal(deleteLine2Res.status, 200, `Expected 200 deleting line 2, got ${deleteLine2Res.status}`);

    // TC-HP-02 & TC-SL-01: Verify sale total reflects 4 * 10.00 = 40.00 and search returns the sale
    const listRes = await request(`${SALES_BASE}?search=${encodeURIComponent(sale1No)}&status=all`, 'admin', 'GET');
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const matchedSale = (listBody.sales || []).find((s) => (s.transNo || s.transno) === sale1No);
    assert.ok(matchedSale, `Expected search to return sale ${sale1No}`);
    assert.equal(Number(matchedSale.total), 40, `Expected total 40 after line edit/delete, got ${matchedSale.total}`);
  },
);
