(() => {
  const state = {
    rows: [],
    status: 'active',
    search: '',
    isAdmin: false,
    canAdd: false,
    canEdit: false,
    canDelete: false,
    customers: [],
    employees: [],
    lookupsLoaded: false,
    loading: false,
  };

  const els = {
    newSaleBtn: document.getElementById('newSaleBtn'),
    tabsWrap: document.getElementById('salesStatusTabs'),
    tabs: Array.from(document.querySelectorAll('#salesStatusTabs .sales-tab')),
    searchInput: document.getElementById('salesSearch'),
    statusText: document.getElementById('salesStatus'),
    retryBtn: document.getElementById('salesRetry'),
    table: document.getElementById('salesTable'),
    thead: document.getElementById('salesHead'),
    tbody: document.getElementById('salesRows'),
    actionMsg: document.getElementById('salesActionMessage'),
    dialog: document.getElementById('newSaleDialog'),
    form: document.getElementById('newSaleForm'),
    closeBtn: document.getElementById('closeNewSaleBtn'),
    cancelBtn: document.getElementById('cancelNewSaleBtn'),
    submitBtn: document.getElementById('submitNewSaleBtn'),
    transNoInput: document.getElementById('saleTransNo'),
    dateInput: document.getElementById('saleDate'),
    customerSelect: document.getElementById('saleCustomer'),
    employeeSelect: document.getElementById('saleEmployee'),
    formError: document.getElementById('newSaleError'),
  };

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function predictNextTransNo(rows) {
    let maxNum = 0;
    for (const row of rows || []) {
      const match = /^T-(\d+)$/i.exec(String(row.transNo || '').trim());
      if (match) {
        const val = Number.parseInt(match[1], 10);
        if (Number.isFinite(val) && val > maxNum) maxNum = val;
      }
    }
    return `T-${String(maxNum + 1).padStart(3, '0')}`;
  }

  function formatCurrency(value) {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatStamp(stamp) {
    if (!stamp) return '—';
    if (typeof stamp === 'string') return stamp;
    const parts = [stamp.by, stamp.at].filter(Boolean);
    return parts.length ? parts.join(' · ') : JSON.stringify(stamp);
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || `Request failed (${response.status}).`);
      err.status = response.status;
      err.code = data.error;
      throw err;
    }
    return data;
  }

  async function detectPermissions() {
    try {
      const nav = await requestJson('/api/navigation');
      const role = String(nav?.user?.role || '').toLowerCase();
      state.isAdmin = role === 'admin' || role === 'superadmin';
      const rights = Array.isArray(nav?.rights) ? nav.rights : (Array.isArray(nav?.user?.rights) ? nav.user.rights : null);
      if (rights) {
        state.canAdd = rights.includes('sale.add') || state.isAdmin;
        state.canEdit = rights.includes('sale.edit') || state.isAdmin;
        state.canDelete = rights.includes('sale.delete') || state.isAdmin;
      } else {
        state.canAdd = true;
        state.canEdit = true;
        state.canDelete = true;
      }
    } catch {
      state.isAdmin = false;
      state.canAdd = true;
      state.canEdit = true;
      state.canDelete = true;
    }

    if (els.tabsWrap) {
      els.tabsWrap.hidden = !state.isAdmin;
      if (!state.isAdmin) state.status = 'active';
    }
    if (els.newSaleBtn) {
      els.newSaleBtn.hidden = !state.canAdd;
      els.newSaleBtn.disabled = !state.canAdd;
    }
  }

  function renderHead() {
    const tr = document.createElement('tr');
    const cols = ['TRANS NO', 'SALES DATE', 'CUSTOMER', 'EMPLOYEE', 'TOTAL'];
    if (state.isAdmin) {
      cols.push('STATUS', 'STAMP');
    }
    cols.push('ACTIONS');

    for (const label of cols) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      if (label === 'TOTAL') th.className = 'sales-num';
      tr.appendChild(th);
    }
    els.thead.replaceChildren(tr);
  }

  function getFilteredRows() {
    const q = state.search.trim().toLowerCase();
    return state.rows.filter((row) => {
      const rowStatus = String(row.status || (row.is_deleted ? 'inactive' : 'active')).toLowerCase();
      if (!state.isAdmin && rowStatus !== 'active') return false;
      if (state.isAdmin && state.status !== 'all' && rowStatus !== state.status) return false;
      if (!q) return true;
      return [row.transNo, row.salesDate, row.customerName, row.employeeName, row.custNo, row.empNo]
        .some((field) => String(field || '').toLowerCase().includes(q));
    });
  }

  function renderRows() {
    renderHead();
    const filtered = getFilteredRows();
    els.tbody.replaceChildren();

    if (!filtered.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = state.isAdmin ? 8 : 6;
      td.textContent = state.search.trim()
        ? 'No matching sales transactions found.'
        : 'No sales transactions to display.';
      tr.appendChild(td);
      els.tbody.appendChild(tr);
      els.table.hidden = false;
      els.table.setAttribute('aria-busy', 'false');
      return;
    }

    for (const row of filtered) {
      const rowStatus = String(row.status || (row.is_deleted ? 'inactive' : 'active')).toLowerCase();
      const isInactive = rowStatus === 'inactive';

      const tr = document.createElement('tr');
      if (state.isAdmin && isInactive) {
        tr.classList.add('sales-row-inactive');
      }

      const cells = [
        { text: row.transNo || '—' },
        { text: row.salesDate || '—' },
        { text: row.customerName || row.custNo || '—' },
        { text: row.employeeName || row.empNo || '—' },
        { text: formatCurrency(row.total), className: 'sales-num' },
      ];

      if (state.isAdmin) {
        cells.push({ text: isInactive ? 'Inactive' : 'Active' });
        cells.push({ text: formatStamp(row.stamp) });
      }

      for (const c of cells) {
        const td = document.createElement('td');
        if (c.className) td.className = c.className;
        td.textContent = c.text;
        tr.appendChild(td);
      }

      const actionsTd = document.createElement('td');
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'sales-row-actions';

      const detailsBtn = document.createElement('button');
      detailsBtn.type = 'button';
      detailsBtn.className = 'sales-row-btn';
      detailsBtn.textContent = 'Details';
      detailsBtn.addEventListener('click', () => {
        window.location.assign(`/workspace/sales/${encodeURIComponent(row.transNo)}`);
      });
      actionsWrap.appendChild(detailsBtn);

      if (!isInactive && state.canEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'sales-row-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => handleEditSale(row));
        actionsWrap.appendChild(editBtn);
      }

      if (!isInactive && state.canDelete) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'sales-row-btn';
        deleteBtn.textContent = 'Delete';
        deleteBtn.addEventListener('click', () => handleDeleteSale(row));
        actionsWrap.appendChild(deleteBtn);
      }

      if (state.isAdmin && isInactive) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'sales-row-btn';
        restoreBtn.textContent = 'Restore';
        restoreBtn.addEventListener('click', () => handleRestoreSale(row));
        actionsWrap.appendChild(restoreBtn);
      }

      actionsTd.appendChild(actionsWrap);
      tr.appendChild(actionsTd);
      els.tbody.appendChild(tr);
    }

    els.table.hidden = false;
    els.table.setAttribute('aria-busy', 'false');
  }

  async function handleDeleteSale(row) {
    try {
      await requestJson(`/api/sales/${encodeURIComponent(row.transNo)}`, { method: 'DELETE' });
      els.actionMsg.textContent = `Sale ${row.transNo} marked as inactive.`;
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { transNo: row.transNo, action: 'delete' } }));
    } catch (err) {
      els.actionMsg.textContent = err.message || 'Unable to delete sale.';
    }
  }

  async function handleRestoreSale(row) {
    try {
      await requestJson(`/api/sales/${encodeURIComponent(row.transNo)}/restore`, { method: 'POST' });
      els.actionMsg.textContent = `Sale ${row.transNo} restored.`;
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { transNo: row.transNo, action: 'restore' } }));
    } catch (err) {
      els.actionMsg.textContent = err.message || 'Unable to restore sale.';
    }
  }

  async function handleEditSale(row) {
    const nextDate = window.prompt(`Update sales date for ${row.transNo} (YYYY-MM-DD):`, row.salesDate || '');
    if (!nextDate) return;
    try {
      await requestJson(`/api/sales/${encodeURIComponent(row.transNo)}`, {
        method: 'PUT',
        body: JSON.stringify({
          salesDate: nextDate.trim(),
          custNo: row.custNo,
          empNo: row.empNo,
        }),
      });
      els.actionMsg.textContent = `Sale ${row.transNo} updated.`;
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { transNo: row.transNo, action: 'edit' } }));
    } catch (err) {
      els.actionMsg.textContent = err.message || 'Unable to update sale.';
    }
  }

  async function loadSales() {
    if (state.loading) return;
    state.loading = true;
    els.retryBtn.hidden = true;
    els.statusText.textContent = 'Loading sales…';
    els.table.setAttribute('aria-busy', 'true');

    try {
      const params = new URLSearchParams({
        status: state.isAdmin ? state.status : 'active',
        limit: '100',
        offset: '0',
      });
      const data = await requestJson(`/api/sales?${params.toString()}`);
      state.rows = Array.isArray(data.sales) ? data.sales : [];
      renderRows();
      const count = getFilteredRows().length;
      els.statusText.textContent = `${count} ${count === 1 ? 'sale' : 'sales'} shown.`;
    } catch (err) {
      els.table.hidden = true;
      els.table.setAttribute('aria-busy', 'false');
      els.retryBtn.hidden = false;
      els.statusText.textContent = err.status === 403
        ? 'You do not have permission to view sales records.'
        : (err.message || 'Unable to load sales.');
    } finally {
      state.loading = false;
    }
  }

  function populateSelect(selectEl, items, getValue, getLabel, placeholder) {
    selectEl.replaceChildren();
    const optDefault = document.createElement('option');
    optDefault.value = '';
    optDefault.textContent = placeholder;
    selectEl.appendChild(optDefault);

    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = getValue(item);
      opt.textContent = getLabel(item);
      selectEl.appendChild(opt);
    }
  }

  async function ensureLookupsLoaded() {
    if (state.lookupsLoaded) return;
    const [custRes, empRes] = await Promise.all([
      requestJson('/api/sales/lookups/customers'),
      requestJson('/api/sales/lookups/employees'),
    ]);
    state.customers = Array.isArray(custRes.customers) ? custRes.customers : [];
    state.employees = Array.isArray(empRes.employees) ? empRes.employees : [];
    populateSelect(
      els.customerSelect,
      state.customers,
      (c) => c.custNo,
      (c) => `${c.customerName} (${c.custNo})`,
      'Select customer'
    );
    populateSelect(
      els.employeeSelect,
      state.employees,
      (e) => e.empNo,
      (e) => `${e.employeeName} (${e.empNo})`,
      'Select employee'
    );
    state.lookupsLoaded = true;
  }

  async function openNewSaleModal() {
    els.formError.textContent = '';
    els.transNoInput.value = predictNextTransNo(state.rows);
    if (!els.dateInput.value) {
      els.dateInput.value = todayIso();
    }

    if (typeof els.dialog.showModal === 'function' && !els.dialog.open) {
      els.dialog.showModal();
    } else {
      els.dialog.setAttribute('open', '');
    }

    try {
      await ensureLookupsLoaded();
    } catch (err) {
      els.formError.textContent = err.message || 'Unable to load customers and employees.';
    }
  }

  function closeNewSaleModal() {
    els.formError.textContent = '';
    if (typeof els.dialog.close === 'function' && els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute('open');
    }
  }

  async function handleCreateSale(event) {
    event.preventDefault();
    els.formError.textContent = '';

    const salesDate = els.dateInput.value.trim();
    const custNo = els.customerSelect.value.trim();
    const empNo = els.employeeSelect.value.trim();

    if (!salesDate) {
      els.formError.textContent = 'Sales date is required.';
      els.dateInput.focus();
      return;
    }
    if (!custNo) {
      els.formError.textContent = 'Please select a customer.';
      els.customerSelect.focus();
      return;
    }
    if (!empNo) {
      els.formError.textContent = 'Please select an employee.';
      els.employeeSelect.focus();
      return;
    }

    els.submitBtn.disabled = true;
    try {
      const res = await requestJson('/api/sales', {
        method: 'POST',
        body: JSON.stringify({ salesDate, custNo, empNo }),
      });
      const createdNo = res?.sale?.transNo || 'New sale';
      closeNewSaleModal();
      els.form.reset();
      els.dateInput.value = todayIso();
      els.actionMsg.textContent = `Sale ${createdNo} created.`;
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { sale: res?.sale, action: 'create' } }));
    } catch (err) {
      els.formError.textContent = err.message || 'Unable to create sale.';
      els.formError.focus();
    } finally {
      els.submitBtn.disabled = false;
    }
  }

  function bindEvents() {
    for (const tab of els.tabs) {
      tab.addEventListener('click', async () => {
        const nextStatus = tab.dataset.status;
        if (!nextStatus || nextStatus === state.status) return;
        state.status = nextStatus;
        for (const t of els.tabs) {
          const active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
        }
        await loadSales();
      });
    }

    els.searchInput.addEventListener('input', () => {
      state.search = els.searchInput.value;
      renderRows();
      const count = getFilteredRows().length;
      els.statusText.textContent = `${count} ${count === 1 ? 'sale' : 'sales'} shown.`;
    });

    els.retryBtn.addEventListener('click', () => {
      void loadSales();
    });

    els.newSaleBtn.addEventListener('click', () => {
      void openNewSaleModal();
    });

    els.closeBtn.addEventListener('click', closeNewSaleModal);
    els.cancelBtn.addEventListener('click', closeNewSaleModal);
    els.form.addEventListener('submit', (e) => {
      void handleCreateSale(e);
    });
  }

  (function attachSalesDetailsAndPayments() {
    const doc = typeof document !== 'undefined' ? document : null;
    if (!doc) return;

    let salesDetailsController = null;
    let paymentsController = null;
    let currentSelectedSale = null;

    function setDialogOpen(dialog, open) {
      if (!dialog) return;
      if (open) {
        dialog.classList.remove('hidden');
        if (typeof dialog.showModal === 'function' && !dialog.open) {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      } else {
        dialog.classList.add('hidden');
        if (typeof dialog.close === 'function' && dialog.open) {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    }

    function initControllers() {
      if (
        typeof window === 'undefined' ||
        !window.SalesDetailsModule ||
        !window.PaymentsModule ||
        salesDetailsController
      ) {
        return;
      }

      paymentsController = window.PaymentsModule.createPaymentsController({
        doc,
        fetchFn: typeof fetch === 'function' ? fetch.bind(window) : null,
        onBalanceUpdated: ({ total, paid, balance, sale }) => {
          if (currentSelectedSale && sale) {
            currentSelectedSale.total = total;
            currentSelectedSale.paidAmount = paid;
            currentSelectedSale.balance = balance;
          }
        },
      });

      salesDetailsController = window.SalesDetailsModule.createSalesDetailsController({
        doc,
        fetchFn: typeof fetch === 'function' ? fetch.bind(window) : null,
        onSaleUpdated: (updatedSale) => {
          if (!currentSelectedSale) return;
          currentSelectedSale.total = updatedSale.total;
          if (paymentsController) {
            paymentsController.loadPaymentsForSale(currentSelectedSale);
          }
        },
      });

      const origOpenDetails = salesDetailsController.openSaleDetails;
      salesDetailsController.openSaleDetails = async (sale) => {
        await origOpenDetails(sale);
        setDialogOpen(doc.getElementById('saleDetailsDialog'), true);
      };
      salesDetailsController.closeSaleDetails = () => {
        setDialogOpen(doc.getElementById('saleDetailsDialog'), false);
      };

      const origOpenAddLine = salesDetailsController.openAddLineItemModal;
      salesDetailsController.openAddLineItemModal = async () => {
        await origOpenAddLine();
        setDialogOpen(doc.getElementById('addLineItemDialog'), true);
      };
      salesDetailsController.closeAddLineItemModal = () => {
        setDialogOpen(doc.getElementById('addLineItemDialog'), false);
      };

      const origOpenPayment = paymentsController.openRecordPaymentModal;
      paymentsController.openRecordPaymentModal = (sale) => {
        origOpenPayment(sale || currentSelectedSale);
        setDialogOpen(doc.getElementById('recordPaymentDialog'), true);
      };
      paymentsController.closeRecordPaymentModal = () => {
        setDialogOpen(doc.getElementById('recordPaymentDialog'), false);
      };

      salesDetailsController.bindEvents();
      paymentsController.bindEvents();
    }

    async function openSaleWorkspace(sale) {
      initControllers();
      if (!sale) return;
      currentSelectedSale = { ...sale };
      if (salesDetailsController) {
        await salesDetailsController.openSaleDetails(currentSelectedSale);
      }
      if (paymentsController) {
        await paymentsController.loadPaymentsForSale(currentSelectedSale);
      }
    }

    if (typeof window !== 'undefined') {
      window.SalesWorkspace = {
        initControllers,
        openSaleWorkspace,
        getControllers: () => ({ salesDetailsController, paymentsController }),
      };
    }
  })();

  async function init() {
    bindEvents();
    if (typeof window !== 'undefined' && window.SalesWorkspace) {
      window.SalesWorkspace.initControllers();
    }
    await detectPermissions();
    await loadSales();
  }

  void init();
})();