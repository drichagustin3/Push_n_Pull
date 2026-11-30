const { decorate } = require('../workspace/view');

function employeePage() {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Employees | HOPE ERP</title>
    <link rel="stylesheet" href="/employees.css"><script src="/employees.js" defer></script></head>
    <body><main id="employees">
      <nav aria-label="Human Resources"><a href="/workspace/human_resources">Departments</a>
        <a href="/workspace/human_resources/jobs">Jobs</a></nav>
      <h1>Employees</h1>
      <form id="employeeFilters">
        <label>Search employees <input id="employeeSearch" type="search" maxlength="100"></label>
        <label id="employeeStatusFilter" hidden>Status
          <select id="employeeStatus"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        </label>
        <button type="submit">Search</button>
      </form>
      <p id="employeeFeedback" role="status" aria-live="polite">Loading employees…</p>
      <div class="employee-table"><table id="employeeTable" hidden aria-label="Employees"><thead></thead><tbody></tbody></table></div>
    </main></body></html>`);
}

module.exports = { employeePage };
