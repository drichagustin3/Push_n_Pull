(() => {
  const REPORT_DEFINITIONS = Object.freeze([
    {
      id: 'top-customers',
      label: 'Top Customers',
      right: 'report.top_customers',
      endpoint: '/api/reports/top-customers',
      filterMode: 'analytics',
    },
    {
      id: 'product-master',
      label: 'Product Master List',
      right: 'report.product_master',
      endpoint: '/api/reports/product-master',
      filterMode: 'none',
    },
    {
      id: 'top-products',
      label: 'Top Products',
      right: 'report.top_products',
      endpoint: '/api/reports/top-products',
      filterMode: 'analytics',
    },
    {
      id: 'active-employees',
      label: 'Active Employees',
      right: 'report.active_emp',
      endpoint: '/api/reports/active-employees',
      filterMode: 'none',
    },
    {
      id: 'all-employees',
      label: 'All Employees',
      right: 'report.all_emp',
      endpoint: '/api/reports/all-employees',
      filterMode: 'none',
    },
    {
      id: 'employee-job-history',
      label: 'Employee Job History',
      right: 'report.emp_job_history',
      endpoint: '/api/reports/employee-job-history',
      filterMode: 'employee',
    },
    {
      id: 'top-sales',
      label: 'Top Sales',
      right: 'report.top_sales',
      endpoint: '/api/reports/top-sales',
      filterMode: 'analytics',
    },
  ]);

  function getPermittedReports(rightCodes) {
    const granted = new Set(Array.isArray(rightCodes) ? rightCodes : []);
    return REPORT_DEFINITIONS.filter((item) => granted.has(item.right));
  }

  function reportErrorMessage(status) {
    switch (status) {
      case 400: return 'Check the report filters and try again.';
      case 401: return 'Sign in again to run this report.';
      case 403: return 'You do not currently have permission to run this report.';
      case 409: return 'Sales revenue is unavailable for the selected dates because pricing or quantity is incomplete.';
      default: return 'Reports are temporarily unavailable. Try again.';
    }
  }

  function validReport(payload, report) {
    return payload?.reportTitle === report.label &&
      typeof payload.generatedBy === 'string' &&
      typeof payload.generatedAt === 'string' && Number.isFinite(Date.parse(payload.generatedAt)) &&
      Array.isArray(payload.rows) && payload.recordCount === payload.rows.length &&
      payload.rows.every((row) => row && typeof row === 'object' && !Array.isArray(row)) &&
      (report.filterMode !== 'analytics' ||
        (typeof payload.grandTotalSales === 'string' && /^-?[0-9]+(?:[.][0-9]+)?$/.test(payload.grandTotalSales)));
  }

  function buildReportRequestUrl(report, { fromDate, toDate, topN, empNo } = {}) {
    if (!report) throw new Error('A report definition is required.');
    if (report.filterMode === 'employee') {
      const cleanEmpNo = String(empNo ?? '').trim();
      if (!cleanEmpNo) throw new Error('Please select an employee for Employee Job History.');
      return `${report.endpoint}/${encodeURIComponent(cleanEmpNo)}`;
    }
    if (report.filterMode === 'analytics') {
      if (!fromDate || !toDate) throw new Error('Both From Date and To Date are required.');
      if (fromDate > toDate) throw new Error('From Date must be on or before To Date.');
      const params = new URLSearchParams({ fromDate, toDate });
      if (topN !== undefined && topN !== null && String(topN).trim() !== '') {
        const parsed = Number(topN);
        if (!Number.isInteger(parsed) || parsed < 1) {
          throw new Error('Top N must be a positive whole number.');
        }
        params.set('topN', String(parsed));
      }
      return `${report.endpoint}?${params.toString()}`;
    }
    return report.endpoint;
  }

  function formatColumnHeader(key) {
    return String(key)
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .trim();
  }

  function mount(container, { rightCodes = window.hopePermissions?.getRights?.() ?? [], fetchImpl = fetch, printImpl = () => window.print() } = {}) {
    if (!container) return null;
    const tabsEl = container.querySelector('#reportTabs');
    const statusEl = container.querySelector('#reportsStatus');
    const formEl = container.querySelector('#reportFilterForm');
    const analyticsGroup = container.querySelector('#analyticsFilterGroup');
    const employeeGroup = container.querySelector('#employeeFilterGroup');
    const fromInput = container.querySelector('#reportFromDate');
    const toInput = container.querySelector('#reportToDate');
    const topNInput = container.querySelector('#reportTopN');
    const empSelect = container.querySelector('#reportEmployeeSelect');
    const resetBtn = container.querySelector('#reportResetBtn');
    const printBtn = container.querySelector('#reportPrintBtn');
    const pdfBtn = container.querySelector('#reportPdfBtn');
    const sheet = container.querySelector('#reportSheet');
    const titleEl = container.querySelector('#reportActiveTitle');
    const metaEl = container.querySelector('#reportMetaInfo');
    const summaryEl = container.querySelector('#reportSummaryMetric');
    const theadEl = container.querySelector('#reportTableHead');
    const tbodyEl = container.querySelector('#reportTableBody');

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 8)}01`;
    if (fromInput && !fromInput.value) fromInput.value = monthStart;
    if (toInput && !toInput.value) toInput.value = today;

    let currentRightCodes = Array.isArray(rightCodes) ? rightCodes : [];
    let permitted = getPermittedReports(currentRightCodes);
    let activeReport = permitted[0] || null;
    let employeesLoaded = false;
    let employeeGeneration = 0;
    let generation = 0;
    let state = 'idle';
    let renderedUrl = null;
    let permissionsPending = false;

    function setStatus(message, isError = false) {
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.style.color = isError ? '#991b1b' : '';
    }

    function setState(nextState) {
      state = nextState;
      const printable = state === 'success';
      if (sheet) sheet.dataset.printable = String(printable);
      if (printBtn) printBtn.disabled = !printable;
      if (pdfBtn) pdfBtn.disabled = !printable;
    }

    function clearOutput(nextState, message) {
      generation++;
      renderedUrl = null;
      setState(nextState);
      if (titleEl) titleEl.textContent = activeReport?.label ?? 'No Report Selected';
      if (metaEl) metaEl.textContent = '';
      if (summaryEl) summaryEl.textContent = '';
      setStatus(message, nextState === 'error' || nextState === 'locked');
      renderTable([], { emptyTitle: titleEl?.textContent, emptyMessage: message });
    }

    function showPending() {
      if (!activeReport) {
        clearOutput('locked', 'No report permissions assigned to your account.');
      } else {
        const message = activeReport.filterMode === 'employee'
          ? 'Select an employee and click Run Report.'
          : 'Set filters and click Run Report.';
        clearOutput('idle', message);
      }
    }

    function currentUrl() {
      return buildReportRequestUrl(activeReport, {
        fromDate: fromInput?.value,
        toDate: toInput?.value,
        topN: topNInput?.value,
        empNo: empSelect?.value,
      });
    }

    function isCurrentUrl(url) {
      try { return currentUrl() === url; } catch { return false; }
    }

    function canPrint() {
      if (state !== 'success') return false;
      if (!isCurrentUrl(renderedUrl)) {
        showPending();
        return false;
      }
      return true;
    }

    function syncFilterVisibility() {
      const mode = activeReport?.filterMode || 'none';
      if (analyticsGroup) analyticsGroup.hidden = mode !== 'analytics';
      if (employeeGroup) employeeGroup.hidden = mode !== 'employee';
      if (mode === 'employee' && !employeesLoaded) {
        void loadEmployees();
      }
    }

    async function loadEmployees() {
      if (!empSelect) return;
      const version = employeeGeneration;
      try {
        const res = await fetchImpl('/api/employees', { headers: { Accept: 'application/json' } });
        const data = await res.json().catch(() => ({}));
        if (version !== employeeGeneration) return;
        if (!res.ok) throw new Error('Unable to load employees.');
        const list = Array.isArray(data) ? data : (data.employees || data.rows || []);
        empSelect.innerHTML = '<option value="">Select an employee...</option>';
        for (const emp of list) {
          const empNo = emp.empNo ?? emp.empno ?? emp.emp_no ?? '';
          const name = emp.employeeName ?? emp.name ?? [emp.firstname ?? emp.first_name, emp.lastname ?? emp.last_name].filter(Boolean).join(' ');
          if (!empNo) continue;
          const opt = document.createElement('option');
          opt.value = String(empNo);
          opt.textContent = name ? `${empNo} - ${name}` : String(empNo);
          empSelect.append(opt);
        }
        employeesLoaded = true;
      } catch {
        if (version !== employeeGeneration || state !== 'idle') return;
        const msg = 'Could not load employee list. Try selecting the report again.';
        setStatus(msg, true);
        window.HopeUI?.toast?.(msg, { type: 'error' });
      }
    }

    function renderTable(rows, { emptyTitle = 'No records found', emptyMessage = 'No records match the current selection.' } = {}) {
      if (!theadEl || !tbodyEl) return;
      theadEl.replaceChildren();
      tbodyEl.replaceChildren();
      if (!Array.isArray(rows) || rows.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.className = 'erp-empty-cell';
        if (window.HopeUI && typeof window.HopeUI.renderEmptyState === 'function') {
          window.HopeUI.renderEmptyState(td, {
            title: emptyTitle,
            message: emptyMessage,
          });
        } else {
          td.textContent = emptyMessage;
        }
        tr.append(td);
        tbodyEl.append(tr);
        return;
      }
      const columns = Object.keys(rows[0]);
      const headRow = document.createElement('tr');
      for (const col of columns) {
        const th = document.createElement('th');
        th.textContent = formatColumnHeader(col);
        headRow.append(th);
      }
      theadEl.append(headRow);

      for (const row of rows) {
        const tr = document.createElement('tr');
        for (const col of columns) {
          const td = document.createElement('td');
          const val = row[col];
          td.textContent = val === null || val === undefined ? '' : String(val);
          tr.append(td);
        }
        tbodyEl.append(tr);
      }
    }

    async function runActiveReport() {
      if (permissionsPending) return;
      if (!activeReport) {
        showPending();
        return;
      }

      const report = activeReport;
      clearOutput('loading', `Loading ${report.label}...`);
      const version = generation;
      let url;
      function fail(message, nextState = 'error') {
        clearOutput(nextState, message);
        window.HopeUI?.toast?.(message, { type: 'error' });
      }
      try {
        url = currentUrl();
      } catch (error) {
        fail(error.message);
        return;
      }
      function isCurrentRequest() {
        if (version !== generation) return false;
        if (isCurrentUrl(url)) return true;
        showPending();
        return false;
      }

      try {
        const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
        if (!isCurrentRequest()) return;
        if (!res.ok) {
          fail(reportErrorMessage(res.status), res.status === 401 || res.status === 403 ? 'locked' : 'error');
          return;
        }
        const payload = await res.json();
        if (!isCurrentRequest()) return;
        if (!validReport(payload, report)) {
          fail('The report returned invalid data. Try again.');
          return;
        }

        const metaParts = [
          `By ${payload.generatedBy}`,
          `Generated ${new Date(payload.generatedAt).toLocaleString()}`,
          `${payload.recordCount} record(s)`,
        ];
        if (metaEl) metaEl.textContent = metaParts.join(' | ');
        if (summaryEl && report.filterMode === 'analytics') {
          summaryEl.textContent = `Grand Total Sales: ${payload.grandTotalSales}`;
        }
        renderTable(payload.rows, {
          emptyTitle: `No ${report.label} records`,
          emptyMessage: 'No records match the current report filters.',
        });
        renderedUrl = url;
        setState('success');
        setStatus(`${report.label} updated.`);
      } catch {
        if (isCurrentRequest()) fail('Unable to load the report. Try again.');
      }
    }

    function renderTabs() {
      if (!tabsEl) return;
      tabsEl.replaceChildren();
      for (const report of permitted) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'tab';
        btn.className = 'erp-report-tab';
        btn.dataset.reportId = report.id;
        btn.textContent = report.label;
        btn.setAttribute('aria-selected', String(activeReport?.id === report.id));
        btn.addEventListener('click', () => {
          if (permissionsPending || !permitted.includes(report)) return;
          activeReport = report;
          tabsEl.querySelectorAll('[role="tab"]').forEach((tab) => {
            tab.setAttribute('aria-selected', String(tab.dataset.reportId === report.id));
          });
          prepareReport();
        });
        tabsEl.append(btn);
      }
    }

    function prepareReport() {
      employeeGeneration++;
      if (activeReport?.filterMode === 'none') void runActiveReport();
      else showPending();
      syncFilterVisibility();
    }

    function refreshPermissions(nextCodes = window.hopePermissions?.getRights?.() ?? currentRightCodes) {
      const prior = activeReport;
      const oldHrAccess = currentRightCodes.includes('jobhistory.view');
      const wasPending = permissionsPending;
      permissionsPending = false;
      currentRightCodes = Array.isArray(nextCodes) ? nextCodes : [];
      permitted = getPermittedReports(currentRightCodes);
      if (!permitted.includes(activeReport)) activeReport = permitted[0] || null;
      renderTabs();
      const hrChanged = oldHrAccess !== currentRightCodes.includes('jobhistory.view');
      if (hrChanged) {
        employeesLoaded = false;
        if (empSelect) {
          const option = document.createElement('option');
          option.value = '';
          option.textContent = 'Select an employee...';
          empSelect.replaceChildren(option);
          empSelect.value = '';
        }
      }
      if (wasPending || prior !== activeReport || (activeReport?.filterMode === 'employee' && hrChanged)) {
        prepareReport();
      }
    }

    function invalidateFilters() {
      if (!permissionsPending && activeReport?.filterMode !== 'none') showPending();
    }

    for (const [input, mode] of [[fromInput, 'analytics'], [toInput, 'analytics'], [topNInput, 'analytics'], [empSelect, 'employee']]) {
      for (const event of ['input', 'change']) {
        input?.addEventListener(event, () => {
          if (activeReport?.filterMode === mode) invalidateFilters();
        });
      }
    }

    formEl?.addEventListener('submit', (event) => {
      event.preventDefault();
      void runActiveReport();
    });

    resetBtn?.addEventListener('click', () => {
      if (fromInput) fromInput.value = monthStart;
      if (toInput) toInput.value = today;
      if (topNInput) topNInput.value = '';
      if (empSelect) empSelect.value = '';
      if (!permissionsPending) prepareReport();
    });

    printBtn?.addEventListener('click', () => {
      if (canPrint()) printImpl();
    });

    pdfBtn?.addEventListener('click', () => {
      if (!canPrint()) return;
      setStatus('Use the print dialog destination "Save as PDF" to export this report.');
      printImpl();
    });

    window.addEventListener('beforeprint', canPrint);
    document.addEventListener('permissions:refresh', () => {
      permissionsPending = true;
      employeeGeneration++;
      clearOutput('locked', 'Checking report permissions...');
    });
    document.addEventListener('hope:permissions-updated', (event) => {
      refreshPermissions(event?.detail?.rights);
    });

    renderTabs();
    prepareReport();

    return {
      getPermittedReports: () => permitted,
      runActiveReport,
      refreshPermissions,
    };
  }

  window.HopeReports = {
    REPORT_DEFINITIONS,
    getPermittedReports,
    buildReportRequestUrl,
    mount,
  };

  function autoMount() {
    const container = document.querySelector('.erp-reports');
    if (!container || container.dataset.reportsMounted === 'true') return;
    container.dataset.reportsMounted = 'true';
    mount(container);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount);
  } else {
    autoMount();
  }
})();
