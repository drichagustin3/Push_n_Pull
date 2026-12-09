(() => {
  const state = {
    rows: [],
    status: 'active',
    search: '',
    isAdmin: false,
    canAdd: true,
    canEdit: true,
    canDelete: true,
    customers: [],
    employees: [],
    lookupsLoaded: false,
  };

  const els = {
    tabsWrap: document.getElementById('salesStatusTabs'),
    tabs: Array.from(document.querySelectorAll('#salesStatusTabs [data-status]')),
    searchInput: document.getElementById('salesSearchInput'),
    statusText: document.getElementById('salesStatusText'),
    actionMsg: document.getElementById('salesActionMsg'),
    errorBox: document.getElementById('salesErrorBox'),
    retryBtn: document.getElementById('salesRetryBtn'),
    table: document.getElementById('salesTable'),
    thead: document.getElementById('salesThead'),
    tbody: document.getElementById('salesTbody'),
    newSaleBtn: document.getElementById('newSaleBtn'),
    dialog: document.getElementById('newSaleDialog'),
    closeBtn: document.getElementById('closeNewSaleBtn'),
    cancelBtn: document.getElementById('cancelNewSaleBtn'),
    form: document.getElementById('newSaleForm'),
    formError: document.getElementById('newSaleFormError'),
    transNoInput: document.getElementById('saleTransNo'),
    dateInput: document.getElementById('saleDate'),
    customerSelect: document.getElementById('saleCustomer'),
    employeeSelect: document.getElementById('saleEmployee'),
    submitBtn: document.getElementById('submitNewSaleBtn'),
  };

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function formatCurrency(amount) {
    const num = Number(amount);
    const safe = Number.isFinite(num) ? num : 0;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(safe);
  }

  function formatStamp(stamp) {
    if (!stamp) return '—';
    const d = new Date(stamp);
    if (Number.isNaN(d.getTime())) return String(stamp);
    return d.toLocaleString();
  }

  function predictNextTransNo(rows = []) {
    let maxNum = 0;
    let prefix = 'TR-';
    let padLen = 4;

    for (const r of rows) {
      const raw = String(r?.transNo || '').trim();
      const match = raw.match(/^([A-Za-z]+-)?(\d+)$/);
      if (match) {
        const n = Number(match[2]);
        if (Number.isFinite(n) && n >= maxNum) {
          maxNum = n;
          if (match[1]) prefix = match[1];
          padLen = Math.max(match[2].length, prefix === 'T-' ? 3 : 4);
        }
      }
    }
    return `${prefix}${String(maxNum + 1).padStart(padLen, '0')}`;
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        'Content-Type': 'application/json',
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

  function applyPermissionState() {
    const perms = window.hopePermissions;
    const hasPermsApi = perms && typeof perms.hasRight === 'function';
    const activeRights = perms && typeof perms.getRights === 'function' ? perms.getRights() : [];

    if (hasPermsApi && activeRights.length) {
      state.canAdd = perms.hasRight('sale.add') || state.isAdmin;
      state.canEdit = perms.hasRight('sale.edit') || state.isAdmin;
      state.canDelete = perms.hasRight('sale.delete') || state.isAdmin;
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

  async function detectPermissions() {
    try {
      const nav = await requestJson('/api/navigation');
      const role = String(nav?.user?.role || '').toLowerCase();
      state.isAdmin = role === 'admin' || role === 'superadmin';
      const rights = Array.isArray(nav?.rights)
        ? nav.rights
        : Array.isArray(nav?.user?.rights)
        ? nav.user.rights
        : null;

      if (window.hopePermissions && typeof window.hopePermissions.sync === 'function') {
        window.hopePermissions.sync({
          role: nav?.user?.role,
          rights: rights || [],
        });
      }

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

    applyPermissionState();
  }

  function renderHead() {
    if (!els.thead) return;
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
    if (!els.tbody || !els.table) return;
    const filtered = getFilteredRows();
    els.tbody.replaceChildren();

    if (!filtered.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = state.isAdmin ? 8 : 6;
      const isFiltered = Boolean(state.search.trim());
      if (window.HopeUI && typeof window.HopeUI.renderEmptyState === 'function') {
        window.HopeUI.renderEmptyState(td, {
          title: isFiltered ? 'No matching sales found' : 'No sales transactions yet',
          message: isFiltered
            ? 'Try clearing your search filter or switching status tabs.'
            : 'Create a new sale transaction to start recording line items and payments.',
          actionLabel: !isFiltered && state.canAdd ? '+ New Sale' : '',
          onAction: !isFiltered && state.canAdd ? () => void openNewSaleModal() : null,
        });
      } else {
        td.textContent = isFiltered
          ? 'No matching sales transactions found.'
          : 'No sales transactions to display.';
      }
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
        if (window.SalesWorkspace && typeof window.SalesWorkspace.openSaleWorkspace === 'function') {
          void window.SalesWorkspace.openSaleWorkspace(row);
        } else if (row.transNo) {
          window.location.assign(`/workspace/sales/${encodeURIComponent(row.transNo)}`);
        }
      });
      actionsWrap.appendChild(detailsBtn);

      if (!isInactive && state.canEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'sales-row-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          if (typeof handleEditSale === 'function') void handleEditSale(row);
        });
        actionsWrap.appendChild(editBtn);
      }

      if (!isInactive && state.canDelete) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'sales-row-btn';
        deleteBtn.textContent = 'Delete';
        deleteBtn.addEventListener('click', () => void handleDeleteSale(row));
        actionsWrap.appendChild(deleteBtn);
      }

      if (state.isAdmin && isInactive) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'sales-row-btn';
        restoreBtn.textContent = 'Restore';
        restoreBtn.addEventListener('click', () => {
          if (typeof handleRestoreSale === 'function') void handleRestoreSale(row);
        });
        actionsWrap.appendChild(restoreBtn);
      }

      actionsTd.appendChild(actionsWrap);
      tr.appendChild(actionsTd);
      els.tbody.appendChild(tr);
    }

    els.table.hidden = false;
    els.table.setAttribute('aria-busy', 'false');
  }

  async function loadSales() {
    if (els.errorBox) els.errorBox.hidden = true;
    if (els.statusText) els.statusText.textContent = 'Loading sales...';
    if (els.table && els.tbody) {
      els.table.hidden = false;
      els.table.setAttribute('aria-busy', 'true');
      if (window.HopeUI && typeof window.HopeUI.renderSkeleton === 'function') {
        window.HopeUI.renderSkeleton(els.tbody, { rows: 4, cols: state.isAdmin ? 8 : 6 });
      }
    }

    try {
      const query = state.isAdmin && state.status ? `?status=${encodeURIComponent(state.status)}` : '';
      const data = await requestJson(`/api/sales${query}`);
      state.rows = Array.isArray(data) ? data : Array.isArray(data?.sales) ? data.sales : [];
      renderRows();
      const count = getFilteredRows().length;
      if (els.statusText) {
        els.statusText.textContent = `${count} ${count === 1 ? 'sale' : 'sales'} shown.`;
      }
    } catch (err) {
      if (els.table) {
        els.table.hidden = true;
        els.table.setAttribute('aria-busy', 'false');
      }
      if (els.errorBox) {
        els.errorBox.textContent = err?.message || 'Unable to load sales transactions.';
        els.errorBox.hidden = false;
      }
      if (els.statusText) els.statusText.textContent = 'Failed to load sales.';
      window.HopeUI?.toast?.(err?.message || 'Unable to load sales transactions.', { type: 'error' });
    }
  }

  async function handleDeleteSale(row) {
    if (!state.canDelete) {
      window.HopeUI?.toast?.('You do not have permission to delete sales.', { type: 'warning' });
      return;
    }

    const confirmed = window.HopeUI && typeof window.HopeUI.confirmDelete === 'function'
      ? await window.HopeUI.confirmDelete({
          title: 'Soft-delete sale transaction',
          message: 'Mark this sale transaction as inactive? Administrators can restore it later.',
          itemLabel: row?.transNo || 'Sale',
          confirmText: 'Mark Inactive',
        })
      : true;

    if (!confirmed) return;

    try {
      await requestJson(`/api/sales/${encodeURIComponent(row.transNo)}`, { method: 'DELETE' });
      if (els.actionMsg) els.actionMsg.textContent = `Sale ${row.transNo} marked as inactive.`;
      window.HopeUI?.notifyMutation?.('delete', row.transNo || 'Sale');
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { transNo: row.transNo, action: 'delete' } }));
    } catch (err) {
      const msg = err?.message || 'Unable to delete sale.';
      if (els.actionMsg) els.actionMsg.textContent = msg;
      window.HopeUI?.toast?.(msg, { type: 'error' });
    }
  }

  function populateSelect(selectEl, items, getValue, getLabel, placeholder) {
    if (!selectEl) return;
    selectEl.innerHTML = '';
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
    if (!state.canAdd) {
      window.HopeUI?.toast?.('You do not have permission to create sales.', { type: 'warning' });
      return;
    }
    if (els.formError) els.formError.textContent = '';
    if (els.transNoInput) els.transNoInput.value = predictNextTransNo(state.rows);
    if (els.dateInput && !els.dateInput.value) {
      els.dateInput.value = todayIso();
    }

    if (els.dialog) {
      if (typeof els.dialog.showModal === 'function' && !els.dialog.open) {
        els.dialog.showModal();
      } else {
        els.dialog.setAttribute('open', '');
      }
    }

    try {
      await ensureLookupsLoaded();
    } catch (err) {
      if (els.formError) els.formError.textContent = err.message || 'Unable to load customers and employees.';
    }
  }

  function closeNewSaleModal() {
    if (els.formError) els.formError.textContent = '';
    if (!els.dialog) return;
    if (typeof els.dialog.close === 'function' && els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute('open');
    }
  }

  async function handleCreateSale(event) {
    event.preventDefault();
    if (els.formError) els.formError.textContent = '';

    const salesDate = els.dateInput ? els.dateInput.value.trim() : '';
    const custNo = els.customerSelect ? els.customerSelect.value.trim() : '';
    const empNo = els.employeeSelect ? els.employeeSelect.value.trim() : '';

    if (!salesDate) {
      if (els.formError) {
        els.formError.textContent = 'Sales date is required.';
        els.dateInput?.focus();
      }
      return;
    }
    if (!custNo) {
      if (els.formError) {
        els.formError.textContent = 'Please select a customer.';
        els.customerSelect?.focus();
      }
      return;
    }
    if (!empNo) {
      if (els.formError) {
        els.formError.textContent = 'Please select an employee.';
        els.employeeSelect?.focus();
      }
      return;
    }

    if (els.submitBtn) els.submitBtn.disabled = true;
    try {
      const res = await requestJson('/api/sales', {
        method: 'POST',
        body: JSON.stringify({ salesDate, custNo, empNo }),
      });
      const createdNo = res?.sale?.transNo || 'New sale';
      closeNewSaleModal();
      if (els.form) els.form.reset();
      if (els.dateInput) els.dateInput.value = todayIso();
      if (els.actionMsg) els.actionMsg.textContent = `Sale ${createdNo} created.`;
      window.HopeUI?.notifyMutation?.('create', createdNo);
      await loadSales();
      document.dispatchEvent(new CustomEvent('sales:changed', { detail: { sale: res?.sale, action: 'create' } }));
    } catch (err) {
      if (els.formError) {
        els.formError.textContent = err.message || 'Unable to create sale.';
        els.formError.focus();
      }
      window.HopeUI?.toast?.(err?.message || 'Unable to create sale.', { type: 'error' });
    } finally {
      if (els.submitBtn) els.submitBtn.disabled = false;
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

    els.searchInput?.addEventListener('input', () => {
      state.search = els.searchInput.value;
      renderRows();
      const count = getFilteredRows().length;
      if (els.statusText) {
        els.statusText.textContent = `${count} ${count === 1 ? 'sale' : 'sales'} shown.`;
      }
    });

    els.retryBtn?.addEventListener('click', () => {
      void loadSales();
    });

    els.newSaleBtn?.addEventListener('click', () => {
      void openNewSaleModal();
    });

    els.closeBtn?.addEventListener('click', closeNewSaleModal);
    els.cancelBtn?.addEventListener('click', closeNewSaleModal);
    els.form?.addEventListener('submit', (e) => {
      void handleCreateSale(e);
    });

    document.addEventListener('hope:permissions-updated', () => {
      applyPermissionState();
      renderRows();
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