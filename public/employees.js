(() => {
  const filters = document.getElementById('employeeFilters');
  const search = document.getElementById('employeeSearch');
  const status = document.getElementById('employeeStatus');
  const statusFilter = document.getElementById('employeeStatusFilter');
  const feedback = document.getElementById('employeeFeedback');
  const table = document.getElementById('employeeTable');
  const head = table.querySelector('thead');
  const body = table.querySelector('tbody');
  const add = document.getElementById('employeeAdd');
  const dialog = document.getElementById('employeeEditor');
  const form = document.getElementById('employeeForm');
  const error = document.getElementById('employeeError');
  const notice = document.getElementById('employeeNotice');
  const save = document.getElementById('employeeSave');
  let editing = null;
  let saving = false;
  let nextEmpNo = '';
  const pendingState = new Set();
  let generation = 0;
  let timer;

  function cell(tag, value) {
    const item = document.createElement(tag);
    item.textContent = value ?? '—';
    return item;
  }

  function render(data) {
    const { metadata, add: canAdd, edit: canEdit, delete: canDelete, restore: canRestore } = data.capabilities;
    nextEmpNo = data.nextEmpNo || '';
    statusFilter.hidden = !metadata;
    add.hidden = !canAdd;
    if (dialog.open && !saving && !(editing ? canEdit : canAdd)) clearEditor();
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
    const actionsHeading = cell('th', 'Actions');
    actionsHeading.scope = 'col';
    headings.append(actionsHeading);
    head.replaceChildren(headings);
    for (const employee of data.employees) {
      const row = document.createElement('tr');
      if (employee.status === 'inactive') row.className = 'employee-inactive';
      for (const [key] of columns) row.append(cell('td', employee[key]));
      const actions = document.createElement('td');
      const profile = cell('a', 'Profile');
      profile.href = '/workspace/human_resources/employees/' + encodeURIComponent(employee.empNo);
      profile.setAttribute('aria-label', 'View profile for ' + employee.empNo);
      actions.append(profile);
      if (canEdit && employee.status !== 'inactive') {
        const edit = cell('button', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', () => openEditor(employee));
        actions.append(edit);
      }
      const restore = employee.status === 'inactive';
      if (restore ? canRestore : canDelete) {
        const toggle = cell('button', restore ? 'Restore' : 'Delete');
        toggle.type = 'button';
        toggle.disabled = pendingState.has(employee.empNo);
        toggle.addEventListener('click', () => { void changeState(employee.empNo, restore, toggle); });
        actions.append(toggle);
      }
      row.append(actions);
      body.append(row);
    }
    table.hidden = data.employees.length === 0;
    feedback.textContent = data.employees.length ? data.employees.length + ' employee records.' : 'No employees match these filters.';
  }

  async function changeState(empNo, restore, button) {
    if (pendingState.has(empNo) || !window.confirm(restore ? 'Restore employee ' + empNo + '?' : 'Make employee ' + empNo + ' inactive? Existing history is retained.')) return;
    pendingState.add(empNo);
    button.disabled = true;
    try {
      const response = await fetch('/api/hr/employees/' + encodeURIComponent(empNo) + (restore ? '/restore' : ''), {
        method: restore ? 'POST' : 'DELETE', headers: { Accept: 'application/json' },
      });
      const result = await response.json();
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (response.ok) notice.textContent = restore ? 'Employee restored.' : 'Employee made inactive.';
      else notice.textContent = response.status === 403 ? 'Employee access has changed.' : result.message || 'Employee state could not be changed.';
      if (response.ok || [403,404,409].includes(response.status)) void load();
    } catch {
      notice.textContent = 'The change could not be confirmed. Refresh before retrying.';
    } finally {
      pendingState.delete(empNo);
      button.disabled = false;
    }
  }

  function clearRows() {
    nextEmpNo = '';
    head.replaceChildren();
    body.replaceChildren();
    table.hidden = true;
    statusFilter.hidden = true;
    add.hidden = true;
  }

  function clearEditor() {
    editing = null;
    form.reset();
    error.textContent = '';
    if (dialog.open) dialog.close();
  }

  function discard() {
    ++generation;
    clearTimeout(timer);
    clearRows();
    clearEditor();
  }

  async function load() {
    if (document.hidden) return;
    const version = ++generation;
    clearTimeout(timer);
    clearRows();
    feedback.textContent = 'Loading employees…';
    try {
      const query = new URLSearchParams({ search: search.value.trim(), status: status.value });
      const response = await fetch('/api/hr/employees?' + query, { headers: { Accept: 'application/json' } });
      const data = await response.json();
      if (version !== generation) return;
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (!response.ok) {
        if (response.status === 403) clearEditor();
        feedback.textContent = response.status === 403 ? 'Employee access is unavailable.' : 'Employees could not be loaded.';
        return;
      }
      render(data);
    } catch {
      if (version === generation) feedback.textContent = 'Check your connection and try again.';
    }
  }

  function openEditor(employee = null) {
    if (dialog.open || saving) return;
    editing = employee;
    form.reset();
    error.textContent = '';
    document.getElementById('employeeEditorTitle').textContent = employee ? 'Edit employee' : 'Add employee';
    const hideBirth = employee && !Object.hasOwn(employee, 'birthDate');
    document.getElementById('employeeBirthField').hidden = Boolean(hideBirth);
    for (const field of form.querySelectorAll('[name]')) {
      field.value = employee?.[field.name] ?? '';
    }
    form.elements.empNo.placeholder = !employee && nextEmpNo ? `e.g., ${nextEmpNo}` : 'e.g., 00052';
    form.elements.empNo.disabled = Boolean(employee);
    form.elements.birthDate.disabled = Boolean(hideBirth);
    form.elements.birthDate.required = !hideBirth;
    dialog.showModal();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const data = Object.fromEntries(new FormData(form));
    if (editing && !data.birthDate) delete data.birthDate;
    if (data.birthDate && data.birthDate >= data.hireDate) {
      error.textContent = 'Birth date must be before hire date.';
      return;
    }
    if (data.sepDate && data.sepDate < data.hireDate) {
      error.textContent = 'Separation date must be on or after hire date.';
      return;
    }
    saving = true;
    save.disabled = true;
    error.textContent = '';
    try {
      const response = await fetch('/api/hr/employees' + (editing ? '/' + encodeURIComponent(editing.empNo) : ''), {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (response.status === 403) {
        clearEditor();
        notice.textContent = 'Employee access has changed.';
        void load();
        return;
      }
      if (!response.ok) {
        error.textContent = result.message || 'Employee could not be saved.';
        return;
      }
      clearEditor();
      notice.textContent = 'Employee saved.';
      void load();
    } catch {
      error.textContent = 'The change could not be confirmed. Refresh before retrying.';
    } finally {
      saving = false;
      save.disabled = false;
    }
  });
  add.addEventListener('click', () => openEditor());
  document.getElementById('employeeCancel').addEventListener('click', () => { if (!saving) clearEditor(); });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!saving) clearEditor();
  });

  filters.addEventListener('submit', (event) => { event.preventDefault(); void load(); });
  status.addEventListener('change', () => { void load(); });
  search.addEventListener('input', () => {
    clearTimeout(timer);
    ++generation;
    timer = setTimeout(() => { void load(); }, 250);
  });
  window.addEventListener('focus', () => { void load(); });
  window.addEventListener('pagehide', discard);
  window.addEventListener('pageshow', (event) => { if (event.persisted) void load(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) discard();
    else void load();
  });
  void load();
})();