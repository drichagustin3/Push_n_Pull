const { decorate } = require('../workspace/view');

function employeePage() {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Employees | HOPE ERP</title>
    <link rel="stylesheet" href="/employees.css"><script src="/employees.js" defer></script></head>
    <body><main id="employees">
      <nav aria-label="Human Resources"><a href="/workspace/human_resources">Departments</a>
        <a href="/workspace/human_resources/jobs">Jobs</a></nav>
      <header><h1>Employees</h1><button id="employeeAdd" type="button" hidden>Add employee</button></header>
      <form id="employeeFilters">
        <label>Search employees <input id="employeeSearch" type="search" maxlength="100"></label>
        <label id="employeeStatusFilter" hidden>Status
          <select id="employeeStatus"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        </label>
        <button type="submit">Search</button>
      </form>
      <p id="employeeFeedback" role="status" aria-live="polite">Loading employees…</p>
      <p id="employeeNotice" role="status" aria-live="polite"></p>
      <div class="employee-table"><table id="employeeTable" hidden aria-label="Employees"><thead></thead><tbody></tbody></table></div>
      <dialog id="employeeEditor" aria-labelledby="employeeEditorTitle"><form id="employeeForm">
        <h2 id="employeeEditorTitle">Add employee</h2>
        <label>Employee number <input name="empNo" required maxlength="5" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{0,4}"></label>
        <label>First name <input name="firstName" required maxlength="15"></label>
        <label>Last name <input name="lastName" required maxlength="15"></label>
        <label>Gender <select name="gender" required><option value="">Select</option><option>M</option><option>F</option></select></label>
        <label id="employeeBirthField">Birth date <input name="birthDate" type="date" required></label>
        <label>Hire date <input name="hireDate" type="date" required></label>
        <label>Separation date <input name="sepDate" type="date"></label>
        <p id="employeeError" role="alert"></p>
        <button id="employeeSave" type="submit">Save</button><button id="employeeCancel" type="button">Cancel</button>
      </form></dialog>
    </main></body></html>`);
}

function employeeProfilePage(empNo) {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Employee Profile | HOPE ERP</title>
    <link rel="stylesheet" href="/employees.css"><script src="/employee-history.js" defer></script></head>
    <body><main id="employees" data-employee="${empNo}">
      <nav><a href="/workspace/human_resources/employees">Employees</a></nav>
      <h1>Employee Profile</h1>
      <p id="profileFeedback" role="status" aria-live="polite">Loading employee profile…</p>
      <dl id="employeeProfile" hidden></dl>
      <section id="jobTimeline" aria-labelledby="jobTimelineTitle" hidden>
      <h2 id="jobTimelineTitle">Job Timeline</h2>
      <p>Job History and compensation are private. Access requires the View Job History permission under the ERP data privacy policy.</p>
      <button id="historyAdd" type="button" hidden>Add history entry</button>
      <p id="historyFeedback" role="status" aria-live="polite">Loading Job History…</p>
      <p id="historyNotice" role="status" aria-live="polite"></p>
      <div class="employee-table"><table id="employeeTable" hidden aria-label="Job History"><thead></thead><tbody></tbody></table></div>
      </section>
      <dialog id="employeeEditor" aria-labelledby="historyFormTitle"><form id="historyForm">
        <h2 id="historyFormTitle">Add history entry</h2>
        <label>Job <select name="jobCode" required></select></label>
        <label>Department <select name="deptCode" required></select></label>
        <label>Effective date <input name="effDate" type="date" required></label>
        <label>Salary <input name="salary" inputmode="decimal" required maxlength="11"
          pattern="(?:0|[1-9][0-9]{0,7})(?:\\.[0-9]{1,2})?" title="Enter a non-negative amount with up to two decimal places"></label>
        <p id="employeeError" role="alert"></p>
        <button id="historySave" type="submit">Save</button><button id="historyCancel" type="button">Cancel</button>
      </form></dialog>
    </main></body></html>`);
}

module.exports = { employeePage, employeeProfilePage };
