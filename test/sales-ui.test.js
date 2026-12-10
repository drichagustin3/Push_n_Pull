const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.childNodes = [];
    this.events = {};
    this.disabled = false;
    this.hidden = false;
    this.value = '';
    this.attributes = {};
    this.dataset = {};
    this._text = '';
    this.classList = {
      _set: new Set(),
      add: (...cls) => cls.forEach((c) => this.classList._set.add(c)),
      remove: (...cls) => cls.forEach((c) => this.classList._set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (this.classList._set.has(c)) this.classList._set.delete(c);
          else this.classList._set.add(c);
        } else if (force) {
          this.classList._set.add(c);
        } else {
          this.classList._set.delete(c);
        }
      },
      contains: (c) => this.classList._set.has(c),
    };
  }
  set textContent(value) { this._text = value; this.childNodes = []; }
  get textContent() { return this._text; }
  append(...elements) { this.childNodes.push(...elements); }
  appendChild(el) { this.childNodes.push(el); return el; }
  replaceChildren(...elements) { this.childNodes = elements; }
  addEventListener(event, callback) { this.events[event] = callback; }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  reset() { this.value = ''; }
  focus() {}
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mountSales(fetch) {
  const ids = [
    'newSaleBtn', 'salesStatusTabs', 'salesSearchInput', 'salesStatusText', 'salesRetryBtn',
    'salesErrorBox', 'salesTable', 'salesThead', 'salesTbody', 'salesActionMsg',
    'newSaleDialog', 'newSaleForm', 'closeNewSaleBtn', 'cancelNewSaleBtn', 'submitNewSaleBtn',
    'saleTransNo', 'saleDate', 'saleCustomer', 'saleEmployee', 'newSaleFormError',
  ];
  const nodes = Object.fromEntries(ids.map((id) => [id, new Element()]));
  nodes.salesSearch = nodes.salesSearchInput;
  nodes.salesStatus = nodes.salesStatusText;
  nodes.salesRetry = nodes.salesRetryBtn;
  nodes.salesHead = nodes.salesThead;
  nodes.salesRows = nodes.salesTbody;
  nodes.salesActionMessage = nodes.salesActionMsg;
  nodes.newSaleError = nodes.newSaleFormError;

  const tabs = ['active', 'inactive', 'all'].map((status) => {
    const tab = new Element('button');
    tab.dataset.status = status;
    tab.classList.add('sales-tab');
    if (status === 'active') tab.classList.add('is-active');
    return tab;
  });
  const docEvents = {};
  const redirects = [];

  const hopePermissions = {
    getRole: () => 'user',
    getRights: () => [],
    hasRight: () => false,
    isAdminOrAbove: () => false,
    sync: async () => {},
  };

  const HopeUI = {
    renderSkeleton: () => {},
    renderEmptyState: () => {},
    toast: () => {},
    confirm: async () => true,
  };

  vm.runInNewContext(readFileSync(path.resolve(__dirname, '../public/sales.js'), 'utf8'), {
    document: {
      getElementById: (id) => nodes[id] || null,
      querySelectorAll: (sel) => (sel.includes('.sales-tab') ? tabs : []),
      createElement: (tag) => new Element(tag),
      addEventListener: (event, fn) => { docEvents[event] = fn; },
      dispatchEvent: (ev) => { if (docEvents[ev.type]) docEvents[ev.type](ev); },
    },
    window: {
      location: { pathname: '/workspace/sales', assign: (url) => redirects.push(url) },
      prompt: () => null,
      hopePermissions,
      HopeUI,
    },
    hopePermissions,
    HopeUI,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
    },
    URLSearchParams,
    fetch,
    setTimeout,
    clearTimeout,
  });

  return { nodes, tabs, docEvents, redirects };
}

test('standard user sees active sales and filters by search query', async () => {
  const sampleSales = [
    { transNo: 'T-001', salesDate: '2026-12-01', customerName: 'Acme Corp', employeeName: 'Jane Doe', total: 1500, status: 'active' },
    { transNo: 'T-002', salesDate: '2026-12-02', customerName: 'Beta Ltd', employeeName: 'John Smith', total: 250, status: 'active' },
  ];
  const ui = mountSales(async (url) => {
    if (url === '/api/navigation') return response({ user: { role: 'user' }, rights: ['sale.add', 'sale.edit', 'sale.delete'] });
    if (url.startsWith('/api/sales')) return response({ sales: sampleSales });
  });
  await flush();
  await flush();

  assert.equal(ui.nodes.salesRows.childNodes.length, 2);
  assert.equal(ui.nodes.salesStatusTabs.hidden, true);
  assert.equal(ui.nodes.salesHead.childNodes[0].childNodes.length, 6);

  ui.nodes.salesSearch.value = 'Acme';
  ui.nodes.salesSearch.events.input();
  assert.equal(ui.nodes.salesRows.childNodes.length, 1);
  assert.equal(ui.nodes.salesRows.childNodes[0].childNodes[0].textContent, 'T-001');
});

test('admin sees status tabs and stamp column, and new sale modal creates a record', async () => {
  const calls = [];
  const sales = [
    { transNo: 'T-001', salesDate: '2026-12-01', customerName: 'Acme Corp', employeeName: 'Jane Doe', total: 100, status: 'active', stamp: 'admin ? 2026-12-01' },
    { transNo: 'T-002', salesDate: '2026-12-02', customerName: 'Old Co', employeeName: 'Jane Doe', total: 50, status: 'inactive', stamp: 'admin ? 2026-12-02' },
  ];

  const ui = mountSales(async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET' });
    if (url === '/api/navigation') return response({ user: { role: 'admin' } });
    if (url.startsWith('/api/sales?')) return response({ sales });
    if (url === '/api/sales/lookups/customers') return response({ customers: [{ custNo: 'C-01', customerName: 'Acme Corp' }] });
    if (url === '/api/sales/lookups/employees') return response({ employees: [{ empNo: 'E-01', employeeName: 'Jane Doe' }] });
    if (url === '/api/sales' && opts.method === 'POST') {
      const created = { transNo: 'T-003', salesDate: '2026-12-07', customerName: 'Acme Corp', employeeName: 'Jane Doe', total: 0, status: 'active' };
      sales.push(created);
      return response({ sale: created }, 201);
    }
    return response({});
  });

  await flush();
  await flush();
  assert.equal(ui.nodes.salesStatusTabs.hidden, false);
  assert.equal(ui.nodes.salesHead.childNodes[0].childNodes.length, 8);

  await ui.nodes.newSaleBtn.events.click();
  await flush();
  assert.equal(ui.nodes.saleTransNo.value, 'T-003');
  assert.equal(ui.nodes.saleCustomer.childNodes.length, 2);

  ui.nodes.saleDate.value = '2026-12-07';
  ui.nodes.saleCustomer.value = 'C-01';
  ui.nodes.saleEmployee.value = 'E-01';
  await ui.nodes.newSaleForm.events.submit({ preventDefault() {} });
  for (let i = 0; i < 6; i += 1) await flush();

  assert.equal(calls.some((c) => c.url === '/api/sales' && c.method === 'POST'), true);
  assert.match(ui.nodes.salesActionMessage.textContent, /Sale T-003 created/);
});

