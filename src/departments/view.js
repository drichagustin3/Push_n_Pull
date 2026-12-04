const { decorate } = require('../workspace/view');

function departmentPage() {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Departments | HOPE ERP</title>
    <link rel="stylesheet" href="/hr.css"><link rel="stylesheet" href="/departments.css"><script src="/departments.js" defer></script></head>
    <body><main id="departments">
      <div class="hr-top-bar">
        <nav class="hr-tabs" aria-label="Human Resources">
          <a class="hr-tab is-active" aria-current="page" href="/workspace/human_resources">Departments</a>
          <a class="hr-tab" href="/workspace/human_resources/employees">Employees</a>
          <a class="hr-tab" href="/workspace/human_resources/jobs">Jobs</a>
        </nav>
        <button id="departmentAdd" class="hr-btn hr-btn-primary" type="button" hidden>Add department</button>
      </div>
      <form id="departmentFilters" class="hr-toolbar">
        <div class="hr-search-wrap">
          <label class="sr-only" for="departmentSearch">Search departments</label>
          <input id="departmentSearch" class="hr-input" type="search" maxlength="100" placeholder="Search departments...">
        </div>
        <div id="departmentStatusFilter" class="hr-filter-wrap" hidden>
          <label class="sr-only" for="departmentStatus">Status</label>
          <select id="departmentStatus" class="hr-select"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        </div>
        <button class="hr-btn hr-btn-secondary" type="submit">Search</button>
      </form>
      <p id="departmentFeedback" class="hr-feedback" role="status">Loading departments...</p>
      <div class="hr-table-wrap department-table"><table id="departmentTable" class="hr-table" hidden aria-label="Departments"><thead></thead><tbody></tbody></table></div>
      <dialog id="departmentDialog" class="hr-modal" aria-labelledby="departmentTitle"><form id="departmentForm">
        <div class="hr-modal-header"><h2 id="departmentTitle"></h2></div>
        <p id="departmentConfirmation" class="hr-confirm-copy" hidden></p>
        <div id="departmentFields" class="hr-form-grid">
          <div class="hr-field"><label>Department code <input name="deptCode" maxlength="3" required></label></div>
          <div class="hr-field"><label>Department name <input name="deptName" maxlength="20" required></label></div>
        </div>
        <p id="departmentError" class="hr-form-error" role="alert"></p>
        <div class="hr-modal-actions">
          <button id="departmentSave" class="hr-btn hr-btn-primary" type="submit">Save</button>
          <button id="departmentCancel" class="hr-btn hr-btn-secondary" type="button">Cancel</button>
        </div>
      </form></dialog>
    </main></body></html>`);
}

module.exports = { departmentPage };
