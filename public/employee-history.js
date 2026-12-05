(() => {
  const empNo = document.getElementById('employees').dataset.employee;
  const profileEndpoint = '/api/hr/employees/' + encodeURIComponent(empNo);
  const endpoint = profileEndpoint + '/history';
  const profile = document.getElementById('employeeProfile');
  const profileFeedback = document.getElementById('profileFeedback');
  const timeline = document.getElementById('jobTimeline');
  const table = document.getElementById('employeeTable');
  const head = table.querySelector('thead');
  const body = table.querySelector('tbody');
  const feedback = document.getElementById('historyFeedback');
  const notice = document.getElementById('historyNotice');
  const add = document.getElementById('historyAdd');
  const dialog = document.getElementById('employeeEditor');
  const form = document.getElementById('historyForm');
  const error = document.getElementById('employeeError');
  let generation = 0, editing, options, saving = false;
  const RA10173_HISTORY_NOTICE =
    'RA 10173 (Data Privacy Act of 2012): Viewing job history and salary records requires jobhistory.view permission.';

  function node(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value ?? '—';
    return element;
  }

  function clearEditor() {
    form.reset();
    form.elements.jobCode.replaceChildren();
    form.elements.deptCode.replaceChildren();
    editing = undefined;
    error.textContent = '';
    if (dialog.open) dialog.close();
  }

  function discard() {
    profile.hidden = true;
    profile.replaceChildren();
    timeline.hidden = true;
    table.hidden = true;
    add.hidden = true;
    head.replaceChildren();
    body.replaceChildren();
    options = undefined;
    clearEditor();
  }

  function editor(entry) {
    if (saving || dialog.open || !options) return;
    editing = entry;
    form.reset();
    error.textContent = '';
    document.getElementById('historyFormTitle').textContent = entry ? 'Edit history entry' : 'Add history entry';
    const fill = (select, choices) => {
      select.replaceChildren(new Option('Select', ''));
      for (const { code, label } of choices ?? []) select.add(new Option(code + ' — ' + (label || code), code));
    };
    fill(form.elements.jobCode, entry ? [{ code: entry.jobCode, label: entry.jobDescription }] : options.jobs);
    fill(form.elements.deptCode, options.departments);
    for (const field of form.elements) {
      if (field.name) field.value = entry?.[field.name] ?? '';
    }
    form.elements.jobCode.disabled = form.elements.effDate.disabled = Boolean(entry);
    dialog.showModal();
  }

  function rowPath(entry) {
    return endpoint + '/' + encodeURIComponent(entry.jobCode) + '/' + encodeURIComponent(entry.effDate);
  }

  function renderProfile(employee) {
    const fields = [['empNo','Employee number'],['firstName','First name'],['lastName','Last name'],
      ['gender','Gender'],['birthDate','Birth date'],['hireDate','Hire date'],['sepDate','Separation date'],
      ['status','Status'],['stamp','Stamp']];
    for (const [key, label] of fields) {
      if (!Object.hasOwn(employee, key)) continue;
      const group = document.createElement('div');
      group.append(node('dt', label), node('dd', employee[key]));
      profile.append(group);
    }
    profile.hidden = false;
    profileFeedback.textContent = '';
    timeline.hidden = false;
  }

  function render(data) {
    const { history, capabilities } = data;
    const canViewSalary = capabilities.view !== false && capabilities.salary !== false;
    options = data.options;
    add.hidden = !capabilities.add;
    const columns = [['effDate','Effective date'],['jobCode','Job code'],['jobDescription','Job title'],
      ['deptCode','Department code'],['departmentName','Department name']];
    if (canViewSalary) columns.push(['salary','Salary']);
    if (capabilities.metadata) columns.push(['status','Status'],['stamp','Stamp']);
    const actions = capabilities.edit || capabilities.delete || capabilities.restore;
    const heading = document.createElement('tr');
    for (const label of [...columns.map(([, label]) => label), ...(actions ? ['Actions'] : [])]) {
      const th = node('th', label);
      th.scope = 'col';
      heading.append(th);
    }
    head.replaceChildren(heading);
    body.replaceChildren();
    for (const entry of history) {
      const row = document.createElement('tr');
      const inactive = entry.status === 'inactive';
      if (inactive) row.className = 'employee-inactive';
      for (const [key] of columns) row.append(node('td', entry[key]));
      if (actions) {
        const cell = document.createElement('td');
        const append = (label, callback) => {
          const button = node('button', label);
          button.type = 'button';
          button.addEventListener('click', callback);
          cell.append(button);
        };
        if (!inactive && capabilities.edit) append('Edit', () => editor(entry));
        if (!inactive && capabilities.delete) append('Delete', () => {
          if (!saving && window.confirm('Make this history entry inactive?')) void mutate('DELETE', rowPath(entry));
        });
        if (inactive && capabilities.restore) append('Restore', () => {
          if (!saving && window.confirm('Restore this history entry?')) void mutate('POST', rowPath(entry) + '/restore');
        });
        row.append(cell);
      }
      body.append(row);
    }
    table.hidden = history.length === 0;
    feedback.textContent = history.length ? '' : 'No Job History entries are available.';
  }

  async function load() {
    if (document.hidden) return;
    const version = ++generation;
    discard();
    profileFeedback.textContent = 'Loading employee profile…';
    feedback.textContent = 'Loading Job History…';
    const request = { headers: { Accept: 'application/json' }, cache: 'no-store' };
    try {
      const profileResponse = await fetch(profileEndpoint, request);
      if (version !== generation) return;
      if (profileResponse.status === 401) return window.location.assign('/login?terminated=1');
      if (!profileResponse.ok) {
        profileFeedback.textContent = profileResponse.status === 404 ? 'Employee not found.'
          : profileResponse.status === 403 ? 'Employee profile access is unavailable.' : 'Employee profile could not be loaded.';
        return;
      }
      const { employee, canViewHistory } = await profileResponse.json();
      if (version !== generation) return;
      renderProfile(employee);
      if (!canViewHistory) {
        feedback.textContent = RA10173_HISTORY_NOTICE;
        return;
      }
      const response = await fetch(endpoint, request);
      if (version !== generation) return;
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (!response.ok) {
        if (response.status === 404) {
          discard();
          profileFeedback.textContent = 'Employee not found.';
        } else {
          feedback.textContent = response.status === 403 ? RA10173_HISTORY_NOTICE : 'Job History could not be loaded.';
        }
        return;
      }
      const data = await response.json();
      if (version === generation) render(data);
    } catch {
      if (version === generation) (profile.hidden ? profileFeedback : feedback).textContent = 'Check your connection and try again.';
    }
  }

  async function mutate(method, url, values) {
    if (saving) return;
    saving = true;
    const save = document.getElementById('historySave');
    save.disabled = true;
    error.textContent = '';
    try {
      const response = await fetch(url, { method,
        headers: { Accept: 'application/json', ...(values ? { 'Content-Type': 'application/json' } : {}) },
        ...(values ? { body: JSON.stringify(values) } : {}),
      });
      if (response.status === 401) return window.location.assign('/login?terminated=1');
      if (response.ok || response.status === 403) {
        notice.textContent = response.ok ? 'Job History updated.' : RA10173_HISTORY_NOTICE;
        return void load();
      }
      const data = await response.json();
      (dialog.open ? error : feedback).textContent = data.message || 'Job History could not be changed.';
    } catch {
      (dialog.open ? error : feedback).textContent = 'The change could not be confirmed. Refresh before retrying.';
    } finally {
      saving = false;
      save.disabled = false;
    }
  }

  add.addEventListener('click', () => editor());
  document.getElementById('historyCancel').addEventListener('click', () => { if (!saving) clearEditor(); });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!saving) clearEditor();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void mutate(editing ? 'PUT' : 'POST', editing ? rowPath(editing) : endpoint, Object.fromEntries(new FormData(form)));
  });
  window.addEventListener('focus', () => { if (!saving) void load(); });
  window.addEventListener('pagehide', () => { ++generation; discard(); });
  window.addEventListener('pageshow', (event) => { if (event.persisted) void load(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ++generation;
      discard();
    } else if (!saving) {
      void load();
    }
  });
  void load();
})();
