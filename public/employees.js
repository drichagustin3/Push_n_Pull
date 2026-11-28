(() => {
  const filters = document.getElementById('employeeFilters');
  const search = document.getElementById('employeeSearch');
  const status = document.getElementById('employeeStatus');
  const statusFilter = document.getElementById('employeeStatusFilter');
  const feedback = document.getElementById('employeeFeedback');
  const table = document.getElementById('employeeTable');
  const head = table.querySelector('thead');
  const body = table.querySelector('tbody');
  let generation = 0;
  let timer;

  function cell(tag, value) {
    const item = document.createElement(tag);
    item.textContent = value ?? '—';
    return item;
  }

  function render(data) {
    const metadata = data.capabilities.metadata;
    statusFilter.hidden = !metadata;
    status.value = data.filter.status;
    if (metadata) {
      for (const option of status.options) {
        const label = option.value[0].toUpperCase() + option.value.slice(1);
        option.textContent = label + ' (' + data.counts[option.value] + ')';
      }
    }
    const columns = [['empNo', 'Employee No.'], ['lastName', 'Last name'], ['firstName', 'First name'],
      ['gender', 'Gender'], ['hireDate', 'Hire date'], ['sepDate', 'Separation date']];
    if (metadata) columns.push(['birthDate', 'Birth date'], ['status', 'Status'], ['stamp', 'Stamp']);
    const headings = document.createElement('tr');
    for (const [, label] of columns) {
      const heading = cell('th', label);
      heading.scope = 'col';
      headings.append(heading);
    }
    head.replaceChildren(headings);
    for (const employee of data.employees) {
      const row = document.createElement('tr');
      if (employee.status === 'inactive') row.className = 'employee-inactive';
      for (const [key] of columns) row.append(cell('td', employee[key]));
      body.append(row);
    }
    table.hidden = data.employees.length === 0;
    feedback.textContent = data.employees.length ? data.employees.length + ' employee records.' : 'No employees match these filters.';
  }

  async function load() {
    const version = ++generation;
    clearTimeout(timer);
    head.replaceChildren();
    body.replaceChildren();
    table.hidden = true;
    statusFilter.hidden = true;
    feedback.textContent = 'Loading employees…';
    try {
      const query = new URLSearchParams({ search: search.value.trim(), status: status.value });
      const response = await fetch('/api/hr/employees?' + query, { headers: { Accept: 'application/json' } });
      const data = await response.json();
      if (version !== generation) return;
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (!response.ok) {
        feedback.textContent = response.status === 403 ? 'Employee access is unavailable.' : 'Employees could not be loaded.';
        return;
      }
      render(data);
    } catch {
      if (version === generation) feedback.textContent = 'Check your connection and try again.';
    }
  }

  filters.addEventListener('submit', (event) => { event.preventDefault(); void load(); });
  status.addEventListener('change', () => { void load(); });
  search.addEventListener('input', () => {
    clearTimeout(timer);
    ++generation;
    timer = setTimeout(() => { void load(); }, 250);
  });
  window.addEventListener('focus', () => { void load(); });
  void load();
})();
