const { decorate } = require('../workspace/view');

function jobPage() {
  return decorate(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Jobs | HOPE ERP</title>
    <link rel="stylesheet" href="/hr.css"><link rel="stylesheet" href="/jobs.css"><script src="/jobs.js" defer></script></head>
    <body><main id="jobs">
      <div class="hr-top-bar">
        <nav class="hr-tabs" aria-label="Human Resources">
          <a class="hr-tab" href="/workspace/human_resources">Departments</a>
          <a class="hr-tab" href="/workspace/human_resources/employees">Employees</a>
          <a class="hr-tab is-active" aria-current="page" href="/workspace/human_resources/jobs">Jobs</a>
        </nav>
        <button id="jobAdd" class="hr-btn hr-btn-primary" type="button" hidden>Add job</button>
      </div>
      <form id="jobFilters" class="hr-toolbar">
        <div class="hr-search-wrap">
          <label class="sr-only" for="jobSearch">Search jobs</label>
          <input id="jobSearch" class="hr-input" type="search" maxlength="100" placeholder="Search jobs...">
        </div>
        <button class="hr-btn hr-btn-secondary" type="submit">Search</button>
      </form>
      <div id="jobStatusFilter" class="hr-status-pills" role="group" aria-label="Job status" hidden>
        <button type="button" class="hr-pill is-active" value="active" aria-pressed="true">Active</button>
        <button type="button" class="hr-pill" value="inactive" aria-pressed="false">Inactive</button>
        <button type="button" class="hr-pill" value="all" aria-pressed="false">All</button>
      </div>
      <p id="jobFeedback" class="hr-feedback" role="status">Loading jobs...</p>
      <div class="hr-table-wrap job-table"><table id="jobTable" class="hr-table" hidden aria-label="Jobs"><thead></thead><tbody></tbody></table></div>
      <dialog id="jobDialog" class="hr-modal" aria-labelledby="jobTitle"><form id="jobForm">
        <div class="hr-modal-header"><h2 id="jobTitle"></h2></div>
        <p id="jobConfirmation" class="hr-confirm-copy" hidden></p>
        <div id="jobFields" class="hr-form-grid">
          <div class="hr-field"><label>Job code <input name="jobCode" maxlength="4" required></label></div>
          <div class="hr-field"><label>Job description <input name="jobDesc" maxlength="20" required></label></div>
        </div>
        <p id="jobError" class="hr-form-error" role="alert"></p>
        <div class="hr-modal-actions">
          <button id="jobSave" class="hr-btn hr-btn-primary" type="submit">Save</button>
          <button id="jobCancel" class="hr-btn hr-btn-secondary" type="button">Cancel</button>
        </div>
      </form></dialog>
    </main></body></html>`);
}

module.exports = { jobPage };
