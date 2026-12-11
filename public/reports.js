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

  function resolveRightCodes(explicitRightCodes) {
    if (Array.isArray(explicitRightCodes) && explicitRightCodes.length > 0) {
      return explicitRightCodes;
    }
    const perms = window.hopePermissions;
    if (perms && typeof perms.getRights === 'function') {
      const liveRights = perms.getRights();
      if (Array.isArray(liveRights) && liveRights.length > 0) {
        return liveRights;
      }
    }
    return Array.isArray(explicitRightCodes) ? explicitRightCodes : [];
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

  function mount(container, { rightCodes = [], fetchImpl = fetch, printImpl = () => window.print() } = {}) {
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
    const titleEl = container.querySelector('#reportActiveTitle');
    const metaEl = container.querySelector('#reportMetaInfo');
    const summaryEl = container.querySelector('#reportSummaryMetric');
    const theadEl = container.querySelector('#reportTableHead');
    const tbodyEl = container.querySelector('#reportTableBody');

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 8)}01`;
    if (fromInput && !fromInput.value) fromInput.value = monthStart;
    if (toInput && !toInput.value) toInput.value = today;

    let currentRightCodes = resolveRightCodes(rightCodes);
    let permitted = getPermittedReports(currentRightCodes);
    let activeReport = permitted[0] || null;
    let employeesLoaded = false;

    function setStatus(message, isError = false) {
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.style.color = isError ? '#991b1b' : '';
    }

    function showLoadingSkeleton(cols = 4) {
      if (!tbodyEl) return;
      if (window.HopeUI && typeof window.HopeUI.renderSkeleton === 'function') {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = Math.max(1, cols);
        window.HopeUI.renderSkeleton(td, { rows: 4, cols });
        tr.append(td);
        tbodyEl.replaceChildren(tr);
      }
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
      try {
        const res = await fetchImpl('/api/employees', { headers: { Accept: 'application/json' } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Unable to load employees.');
        const list = Array.isArray(data) ? data : (data.employees || data.rows || []);
        empSelect.innerHTML = '<option value="">Select an employeeâ€¦</option>';
        for (const emp of list) {
          const empNo = emp.empNo ?? emp.empno ?? emp.emp_no ?? '';
          const name = emp.employeeName ?? emp.name ?? [emp.firstname ?? emp.first_name, emp.lastname ?? emp.last_name].filter(Boolean).join(' ');
          if (!empNo) continue;
          const opt = document.createElement('option');
          opt.value = String(empNo);
          opt.textContent = name ? `${empNo} â€” ${name}` : String(empNo);
          empSelect.append(opt);
        }
        employeesLoaded = true;
      } catch (err) {
        const msg = err.message || 'Could not load employee list.';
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
      if (!activeReport) {
        setStatus('You do not currently have permissions for any report.', true);
        renderTable([], {
          emptyTitle: 'Reports locked',
          emptyMessage: 'Your current role does not have permission to view this report.',
        });
        return;
      }
      try {
        const url = buildReportRequestUrl(activeReport, {
          fromDate: fromInput?.value,
          toDate: toInput?.value,
          topN: topNInput?.value,
          empNo: empSelect?.value,
        });
        setStatus(`Loading ${activeReport.label}â€¦`);
        const existingCols = theadEl ? theadEl.querySelectorAll('th').length : 4;
        showLoadingSkeleton(existingCols || 4);

        const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.message || payload.error || 'Failed to load report.');

        if (titleEl) titleEl.textContent = payload.reportTitle || activeReport.label;
        const metaParts = [];
        if (payload.generatedBy) metaParts.push(`By ${payload.generatedBy}`);
        if (payload.generatedAt) metaParts.push(`Generated ${new Date(payload.generatedAt).toLocaleString()}`);
        metaParts.push(`${payload.recordCount ?? (payload.rows?.length || 0)} record(s)`);
        if (metaEl) metaEl.textContent = metaParts.join(' â€¢ ');
        if (summaryEl) {
          summaryEl.textContent = payload.grandTotalSales !== undefined ? `Grand Total Sales: ${payload.grandTotalSales}` : '';
        }

        renderTable(payload.rows || [], {
          emptyTitle: `No ${activeReport.label} records`,
          emptyMessage: 'No records match the current report filters.',
        });
        setStatus(`${titleEl ? titleEl.textContent : activeReport.label} updated.`);
      } catch (err) {
        const msg = err.message || 'Unable to run report.';
        setStatus(msg, true);
        renderTable([], {
          emptyTitle: 'Unable to load report',
          emptyMessage: msg,
        });
        window.HopeUI?.toast?.(msg, { type: 'error' });
      }
    }

    function renderTabs() {
      if (!tabsEl) return;
      tabsEl.replaceChildren();
      if (!permitted.length) {
        setStatus('No report permissions assigned to your account.', true);
        renderTable([], {
          emptyTitle: 'No permitted reports',
          emptyMessage: 'Contact an administrator if you need access to sales, inventory, or HR reports.',
        });
        return;
      }
      for (const report of permitted) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'tab';
        btn.className = 'erp-report-tab';
        btn.dataset.reportId = report.id;
        btn.textContent = report.label;
        btn.setAttribute('aria-selected', String(activeReport?.id === report.id));
        btn.addEventListener('click', () => {
          activeReport = report;
          tabsEl.querySelectorAll('[role="tab"]').forEach((tab) => {
            tab.setAttribute('aria-selected', String(tab.dataset.reportId === report.id));
          });
          syncFilterVisibility();
          if (report.filterMode === 'none') {
            void runActiveReport();
          } else {
            if (titleEl) titleEl.textContent = report.label;
            if (metaEl) metaEl.textContent = 'Set filters and click Run Report.';
            if (summaryEl) summaryEl.textContent = '';
            setStatus(`Ready: ${report.label}.`);
          }
        });
        tabsEl.append(btn);
      }
    }

    function refreshPermissions(nextCodes) {
      currentRightCodes = resolveRightCodes(nextCodes ?? rightCodes);
      permitted = getPermittedReports(currentRightCodes);
      if (!permitted.some((r) => r.id === activeReport?.id)) {
        activeReport = permitted[0] || null;
      }
      renderTabs();
      syncFilterVisibility();
      if (activeReport && activeReport.filterMode === 'none') {
        void runActiveReport();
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
      if (activeReport?.filterMode === 'none') void runActiveReport();
      else setStatus('Filters reset.');
    });

    printBtn?.addEventListener('click', () => {
      printImpl();
    });

    pdfBtn?.addEventListener('click', () => {
      setStatus('Use the print dialog destination "Save as PDF" to export this report.');
      printImpl();
    });

    document.addEventListener('permissions:refresh', () => {
      refreshPermissions();
    });

    document.addEventListener('hope:permissions-updated', (event) => {
      refreshPermissions(event?.detail?.rights);
    });

    renderTabs();
    syncFilterVisibility();
    if (activeReport && activeReport.filterMode === 'none') {
      void runActiveReport();
    }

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
