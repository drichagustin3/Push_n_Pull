const { decorate } = require('../workspace/view');

function employeePage() {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Employees | HOPE ERP</title>
    <link rel="stylesheet" href="/hr.css"><link rel="stylesheet" href="/employees.css"><script src="/employees.js" defer></script></head>
    <body><main id="employees">
      <div class="hr-top-bar">
        <nav class="hr-tabs" aria-label="Human Resources">
          <a class="hr-tab" href="/workspace/human_resources">Departments</a>
          <a class="hr-tab is-active" aria-current="page" href="/workspace/human_resources/employees">Employees</a>
          <a class="hr-tab" href="/workspace/human_resources/jobs">Jobs</a>
        </nav>
        <button id="employeeAdd" class="hr-btn hr-btn-primary" type="button" hidden>Add employee</button>
      </div>
      <form id="employeeFilters" class="hr-toolbar">
        <div class="hr-search-wrap">
          <label class="sr-only" for="employeeSearch">Search employees</label>
          <input id="employeeSearch" class="hr-input" type="search" maxlength="100" placeholder="Search employees...">
        </div>
        <div id="employeeStatusFilter" class="hr-filter-wrap" hidden>
          <label class="sr-only" for="employeeStatus">Status</label>
          <select id="employeeStatus" class="hr-select"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        </div>
        <button class="hr-btn hr-btn-secondary" type="submit">Search</button>
      </form>
      <p id="employeeFeedback" class="hr-feedback" role="status" aria-live="polite">Loading employees...</p>
      <p id="employeeNotice" class="hr-feedback" role="status" aria-live="polite"></p>
      <div class="hr-table-wrap employee-table"><table id="employeeTable" class="hr-table" hidden aria-label="Employees"><thead></thead><tbody></tbody></table></div>
      <dialog id="employeeEditor" class="hr-modal" aria-labelledby="employeeEditorTitle"><form id="employeeForm">
        <div class="hr-modal-header"><h2 id="employeeEditorTitle">Add employee</h2></div>
        <div class="hr-form-grid">
          <div class="hr-field"><label>Employee number <input name="empNo" required maxlength="5" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{0,4}" placeholder="e.g., 00052"></label></div>
          <div class="hr-field"><label>First name <input name="firstName" required maxlength="15"></label></div>
          <div class="hr-field"><label>Last name <input name="lastName" required maxlength="15"></label></div>
          <div class="hr-field"><label>Gender <select name="gender" required><option value="">Select</option><option>M</option><option>F</option></select></label></div>
          <div class="hr-field" id="employeeBirthField"><label>Birth date <input name="birthDate" type="date" required></label></div>
          <div class="hr-field"><label>Hire date <input name="hireDate" type="date" required></label></div>
          <div class="hr-field"><label>Separation date <input name="sepDate" type="date"></label></div>
        </div>
        <p id="employeeError" class="hr-form-error" role="alert"></p>
        <div class="hr-modal-actions">
          <button id="employeeSave" class="hr-btn hr-btn-primary" type="submit">Save</button>
          <button id="employeeCancel" class="hr-btn hr-btn-secondary" type="button">Cancel</button>
        </div>
      </form></dialog>
    </main></body></html>`);
}

function employeeProfilePage(empNo) {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Employee Profile | HOPE ERP</title>
    <link rel="stylesheet" href="/hr.css"><link rel="stylesheet" href="/employees.css"><script src="/employee-history.js" defer></script></head>
    <body><main id="employees" data-employee="${empNo}">
      <div class="hr-top-bar">
        <nav class="hr-tabs"><a class="hr-tab" href="/workspace/human_resources/employees">Employees</a></nav>
      </div>
      <h1>Employee Profile</h1>
      <p id="profileFeedback" class="hr-feedback" role="status" aria-live="polite">Loading employee profile...</p>
      <dl id="employeeProfile" hidden></dl>
      <section id="jobTimeline" aria-labelledby="jobTimelineTitle" hidden>
      <div class="hr-history-toolbar">
        <h2 id="jobTimelineTitle">Job Timeline</h2>
        <button id="historyAdd" class="hr-btn hr-btn-primary" type="button" hidden>Add history entry</button>
      </div>
      <p id="historyPrivacyNotice">RA 10173 (Data Privacy Act of 2012): Job history and salary records are protected; viewing requires <code>jobhistory.view</code> permission.</p>      <p id="historyFeedback" class="hr-feedback" role="status" aria-live="polite">Loading Job History...</p>
      <p id="historyNotice" class="hr-feedback" role="status" aria-live="polite"></p>
      <div class="hr-table-wrap employee-table"><table id="employeeTable" class="hr-table" hidden aria-label="Job History"><thead></thead><tbody></tbody></table></div>
      </section>
      <dialog id="employeeEditor" class="hr-modal" aria-labelledby="historyFormTitle"><form id="historyForm">
        <div class="hr-modal-header"><h2 id="historyFormTitle">Add history entry</h2></div>
        <div class="hr-form-grid">
          <div class="hr-field"><label>Job <select name="jobCode" required></select></label></div>
          <div class="hr-field"><label>Department <select name="deptCode" required></select></label></div>
          <div class="hr-field"><label>Effective date <input name="effDate" type="date" required></label></div>
          <div class="hr-field"><label>Salary <input name="salary" inputmode="decimal" required maxlength="11"
            pattern="(?:0|[1-9][0-9]{0,7})(?:\\.[0-9]{1,2})?" title="Enter a non-negative amount with up to two decimal places"></label></div>
        </div>
        <p id="employeeError" class="hr-form-error" role="alert"></p>
        <div class="hr-modal-actions">
          <button id="historySave" class="hr-btn hr-btn-primary" type="submit">Save</button>
          <button id="historyCancel" class="hr-btn hr-btn-secondary" type="button">Cancel</button>
        </div>
      </form></dialog>
    </main></body></html>`);
}

module.exports = { employeePage, employeeProfilePage };
