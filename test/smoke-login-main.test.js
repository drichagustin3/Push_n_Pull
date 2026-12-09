import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = (process.env.SMOKE_URL || '').replace(/\/$/, '');
const VALID_EMAIL = process.env.SMOKE_EMAIL || '';
const VALID_PASSWORD = process.env.SMOKE_PASSWORD || '';

const LOGIN_PAGE_PATH = '/';
const LOGIN_API_PATH = '/api/v1/auth/login';
const SESSION_API_PATH = '/api/v1/auth/session';
const NAVIGATION_API_PATH = '/api/navigation';
const METRICS_API_PATH = '/api/dashboard/metrics';
const MAIN_PAGE_PATH = '/workspace';

describe('[S1-TST-05] Automated Smoke Test: Login & Main Page', () => {
  it('verifies environment configuration is provided', () => {
    assert.ok(BASE_URL, 'SMOKE_URL must be set (e.g., https://your-app.vercel.app)');
    assert.ok(VALID_EMAIL, 'SMOKE_EMAIL must be set');
    assert.ok(VALID_PASSWORD, 'SMOKE_PASSWORD must be set');
  });

  it('confirms application startup reachability and login form availability', async () => {
    const res = await fetch(`${BASE_URL}${LOGIN_PAGE_PATH}`);
    const html = await res.text();

    assert.equal(res.status, 200, `Expected HTTP 200 on ${LOGIN_PAGE_PATH}, got ${res.status}`);
    assert.match(html, /<form/i, 'Expected login page HTML to contain a <form> element');
    assert.match(html, /type=["']password["']/i, 'Expected login form to include a password input');
  });

  it('rejects invalid credentials cleanly without leaking account details or setting a session', async () => {
    const res = await fetch(`${BASE_URL}${LOGIN_API_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        email: 'nonexistent.smoke.user@hope.com',
        password: 'WrongPassword!123',
      }),
    });

    assert.ok(
      res.status === 400 || res.status === 401,
      `Expected HTTP 400 or 401 for invalid credentials, got ${res.status}`
    );

    const setCookie = res.headers.get('set-cookie') || '';
    assert.ok(
      !setCookie.includes('connect.sid='),
      'Invalid login must not establish an authenticated session cookie'
    );

    const bodyText = await res.text();
    assert.doesNotMatch(
      bodyText,
      /(stack|sql|postgres|supabase|user does not exist|no such user)/i,
      'Error response must not expose internal stack traces or account existence details'
    );
  });

  it('establishes an authenticated session on valid sign-in and renders main workspace & navigation', async () => {
    const loginRes = await fetch(`${BASE_URL}${LOGIN_API_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        email: VALID_EMAIL,
        password: VALID_PASSWORD,
      }),
    });

    assert.equal(loginRes.status, 200, `Expected HTTP 200 on valid login, got ${loginRes.status}`);

    const rawCookies = loginRes.headers.getSetCookie
      ? loginRes.headers.getSetCookie()
      : [loginRes.headers.get('set-cookie')].filter(Boolean);
    const cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');

    assert.ok(cookieHeader.length > 0, 'Expected valid sign-in to return a session cookie');

    // Verify active session
    const sessionRes = await fetch(`${BASE_URL}${SESSION_API_PATH}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(sessionRes.status, 200, `Expected HTTP 200 on ${SESSION_API_PATH}, got ${sessionRes.status}`);

    // Verify primary navigation & dashboard metrics for the authenticated session
    const navRes = await fetch(`${BASE_URL}${NAVIGATION_API_PATH}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(navRes.status, 200, `Expected HTTP 200 on ${NAVIGATION_API_PATH}, got ${navRes.status}`);

    const metricsRes = await fetch(`${BASE_URL}${METRICS_API_PATH}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(metricsRes.status, 200, `Expected HTTP 200 on ${METRICS_API_PATH}, got ${metricsRes.status}`);

    // Verify main workspace page renders cleanly
    const workspaceRes = await fetch(`${BASE_URL}${MAIN_PAGE_PATH}`, {
      headers: { Cookie: cookieHeader },
    });
    const workspaceHtml = await workspaceRes.text();

    assert.equal(workspaceRes.status, 200, `Expected HTTP 200 on ${MAIN_PAGE_PATH}, got ${workspaceRes.status}`);
    assert.match(workspaceHtml, /main page/i, 'Expected main workspace page title/content to render');
  });
});