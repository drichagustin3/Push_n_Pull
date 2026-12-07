const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadModules() {
  const sandbox = {
    window: null,
    document: null,
    fetch: null,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  const detailsCode = fs.readFileSync(path.join(__dirname, '../public/sales-details.js'), 'utf8');
  const paymentsCode = fs.readFileSync(path.join(__dirname, '../public/payments.js'), 'utf8');

  vm.runInContext(detailsCode, ctx, { filename: 'public/sales-details.js' });
  vm.runInContext(paymentsCode, ctx, { filename: 'public/payments.js' });

  return {
    SalesDetailsModule: ctx.SalesDetailsModule,
    PaymentsModule: ctx.PaymentsModule,
  };
}

function createFakeDom(initialMap = {}) {
  const listeners = new Map();
  const elements = new Map();

  function makeEl(id, extra = {}) {
    const classSet = new Set(extra.classes || []);
    const el = {
      id,
      value: extra.value ?? '',
      textContent: extra.textContent ?? '',
      innerHTML: extra.innerHTML ?? '',
      disabled: false,
      classList: {
        add: (...cls) => cls.forEach((c) => classSet.add(c)),
        remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
        toggle: (c, force) => {
          if (force === undefined) {
            if (classSet.has(c)) classSet.delete(c);
            else classSet.add(c);
          } else if (force) {
            classSet.add(c);
          } else {
            classSet.delete(c);
          }
        },
        contains: (c) => classSet.has(c),
      },
      addEventListener(type, fn) {
        const key = `${id}:${type}`;
        const list = listeners.get(key) || [];
        list.push(fn);
        listeners.set(key, list);
      },
      appendChild(child) {
        el.children.push(child);
      },
      children: [],
      ...extra,
    };
    elements.set(id, el);
    return el;
  }

  for (const [id, cfg] of Object.entries(initialMap)) {
    makeEl(id, cfg);
  }

  const doc = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tag) {
      return makeEl(`${tag}-${elements.size + 1}`, { tagName: tag.toUpperCase() });
    },
    trigger(id, type, event = {}) {
      const key = `${id}:${type}`;
      for (const fn of listeners.get(key) || []) {
        fn(event);
      }
    },
  };

  return { doc, elements };
}

describe('SalesDetailsModule', () => {
  it('resolves price by effective date window and falls back to base price', () => {
    const { SalesDetailsModule } = loadModules();
    const product = {
      id: 'P-100',
      name: 'Widget Pro',
      unitPrice: 50,
      priceHistory: [
        { effectiveDate: '2026-01-01', endDate: '2026-06-30', unitPrice: 40 },
        { effectiveDate: '2026-07-01', unitPrice: 65 },
      ],
    };

    assert.equal(SalesDetailsModule.resolvePriceForDate(product, '2026-03-15'), 40);
    assert.equal(SalesDetailsModule.resolvePriceForDate(product, '2026-09-10'), 65);
    assert.equal(SalesDetailsModule.resolvePriceForDate(product, '2025-11-01'), 50);
  });

  it('validates quantity and posts new line item to /api/sales/:transNo/details', async () => {
    const { SalesDetailsModule } = loadModules();
    const { doc, elements } = createFakeDom({
      saleDetailsModal: { classes: ['hidden'] },
      saleDetailsTitle: {},
      saleDetailsMeta: {},
      saleHeaderSummary: {},
      saleLineItemsBody: {},
      saleLiveTotal: {},
      addLineItemModal: { classes: ['hidden'] },
      lineItemProductSelect: { value: 'P-1' },
      lineItemQty: { value: '0' },
      lineItemUnitPrice: { value: '25.00' },
      lineItemPreviewTotal: {},
      addLineItemError: { classes: ['hidden'], textContent: '' },
    });

    const calls = [];
    const fetchFn = async (url, opts) => {
      calls.push({ url, opts });
      if (url.endsWith('/details') && (!opts || opts.method !== 'POST')) {
        return { ok: true, json: async () => [] };
      }
      if (url === '/api/products') {
        return {
          ok: true,
          json: async () => [{ id: 'P-1', name: 'Starter Kit', unitPrice: 25 }],
        };
      }
      return {
        ok: true,
        json: async () => ({ id: 'LI-1', productId: 'P-1', qty: 3, unitPrice: 25 }),
      };
    };

    const ctrl = SalesDetailsModule.createSalesDetailsController({ doc, fetchFn });
    await ctrl.openSaleDetails({ transNo: 'T-501', salesDate: '2026-10-01', items: [] });

    const invalidResult = await ctrl.handleAddLineItemSubmit({ preventDefault() {} });
    assert.equal(invalidResult, false);
    assert.equal(elements.get('addLineItemError').classList.contains('hidden'), false);

    elements.get('lineItemQty').value = '3';
    const validResult = await ctrl.handleAddLineItemSubmit({ preventDefault() {} });
    assert.equal(validResult, true);
    assert.equal(elements.get('saleLiveTotal').textContent, '$75.00');
    assert.ok(calls.some((c) => c.url === '/api/sales/T-501/details' && c.opts?.method === 'POST'));
  });
});

describe('PaymentsModule', () => {
  it('calculates remaining balance and records payment via POST /api/payments', async () => {
    const { PaymentsModule } = loadModules();
    const bal = PaymentsModule.calculateBalance(200, [{ amount: 50 }, { amount: 25.5 }]);
    assert.equal(bal.total, 200);
    assert.equal(bal.paid, 75.5);
    assert.equal(bal.balance, 124.5);

    const { doc, elements } = createFakeDom({
      salePaymentSummary: {},
      salePaymentsBody: {},
      recordPaymentModal: { classes: ['hidden'] },
      recordPaymentError: { classes: ['hidden'], textContent: '' },
      paymentOrNo: { value: 'OR-9001' },
      paymentDate: { value: '2026-11-15' },
      paymentAmount: { value: '60' },
      paymentModalTotal: {},
      paymentModalPaid: {},
      paymentModalBalance: {},
    });

    const posted = [];
    const fetchFn = async (url, opts) => {
      if (url.startsWith('/api/payments?')) {
        return { ok: true, json: async () => [{ ORNo: 'OR-8000', payDate: '2026-11-01', amount: 40 }] };
      }
      if (url === '/api/payments' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        posted.push(body);
        return { ok: true, json: async () => body };
      }
      return { ok: true, json: async () => ({}) };
    };

    const ctrl = PaymentsModule.createPaymentsController({ doc, fetchFn });
    await ctrl.loadPaymentsForSale({ transNo: 'T-501', total: 200 });
    assert.equal(elements.get('paymentModalBalance').textContent, '$160.00');

    const ok = await ctrl.handleRecordPaymentSubmit({ preventDefault() {} });
    assert.equal(ok, true);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].ORNo, 'OR-9001');
    assert.equal(elements.get('paymentModalPaid').textContent, '$100.00');
    assert.equal(elements.get('paymentModalBalance').textContent, '$100.00');
  });
});