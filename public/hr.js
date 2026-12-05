(() => {
  const ROLES = Object.freeze({
    SUPERADMIN: "Superadmin",
    ADMIN: "Admin",
    USER: "User",
  });

  const TABS = Object.freeze({
    EMPLOYEES: "employees",
    JOBS: "jobs",
    DEPARTMENTS: "departments",
  });

  const STATUS_FILTERS = Object.freeze({
    ACTIVE: "active",
    INACTIVE: "inactive",
    ALL: "all",
  });

  const HR_RIGHTS = Object.freeze({
    DEPT_VIEW: "department.view",
    DEPT_ADD: "department.add",
    DEPT_EDIT: "department.edit",
    DEPT_DELETE: "department.delete",
    JOB_VIEW: "job.view",
    JOB_ADD: "job.add",
    JOB_EDIT: "job.edit",
    JOB_DELETE: "job.delete",
    EMP_VIEW: "employee.view",
    EMP_ADD: "employee.add",
    EMP_EDIT: "employee.edit",
    EMP_DELETE: "employee.delete",
    HIST_VIEW: "jobhistory.view",
    HIST_ADD: "jobhistory.add",
    HIST_EDIT: "jobhistory.edit",
    HIST_DELETE: "jobhistory.delete",
  });

  const RA10173_PRIVACY_NOTICE =
    "RA 10173 (Data Privacy Act of 2012) Restriction: Viewing employee job history and salary data requires the jobhistory.view permission.";

  function parseHrRights(rawRights) {
    const granted = new Set();
    if (Array.isArray(rawRights)) {
      for (const item of rawRights) {
        if (typeof item === "string" && item.trim()) {
          granted.add(item.trim().toLowerCase());
        } else if (item && typeof item === "object") {
          const code = String(item.code ?? item.right ?? item.name ?? "")
            .trim()
            .toLowerCase();
          if (code && item.allowed !== false && item.granted !== false) {
            granted.add(code);
          }
        }
      }
    } else if (rawRights && typeof rawRights === "object") {
      for (const [code, allowed] of Object.entries(rawRights)) {
        if (allowed) granted.add(String(code).trim().toLowerCase());
      }
    }
    return granted;
  }

  function hasHrRight(rightsSet, rightCode) {
    return Boolean(rightsSet && rightsSet.has(String(rightCode).toLowerCase()));
  }

  function applyEntityActionGating({ addBtn, canAdd, canEdit, canDelete, container = document }) {
    if (addBtn) addBtn.hidden = !canAdd;
    container.querySelectorAll("[data-hr-action='edit']").forEach((el) => {
      el.hidden = !canEdit;
    });
    container.querySelectorAll("[data-hr-action='delete'], [data-hr-action='restore']").forEach((el) => {
      el.hidden = !canDelete;
    });
  }

  function renderPrivacyNotice(targetEl, message = RA10173_PRIVACY_NOTICE) {
    if (!targetEl) return;
    targetEl.hidden = false;
    targetEl.className = "hr-feedback is-error hr-privacy-banner";
    targetEl.setAttribute("role", "alert");
    targetEl.textContent = message;
  }

  const ENDPOINTS = Object.freeze({
    employees: "/api/hr/employees",
    jobs: "/api/hr/jobs",
    departments: "/api/hr/departments",
  });

  const SAMPLE_DATA = Object.freeze({
    departments: [
      {
        id: "dept-1",
        deptCode: "DEPT-01",
        deptName: "Human Resources",
        status: "active",
        stamp: "2026-10-12 · Admin",
      },
      {
        id: "dept-2",
        deptCode: "DEPT-02",
        deptName: "Engineering",
        status: "active",
        stamp: "2026-10-15 · Superadmin",
      },
      {
        id: "dept-3",
        deptCode: "DEPT-03",
        deptName: "Finance & Accounting",
        status: "active",
        stamp: "2026-10-18 · Admin",
      },
      {
        id: "dept-4",
        deptCode: "DEPT-04",
        deptName: "Legacy Logistics",
        status: "inactive",
        stamp: "2026-08-04 · Admin",
      },
    ],
    jobs: [
      {
        id: "job-1",
        jobCode: "JOB-101",
        jobDesc: "HR Specialist",
        deptCode: "DEPT-01",
        status: "active",
        stamp: "2026-10-20 · Admin",
      },
      {
        id: "job-2",
        jobCode: "JOB-201",
        jobDesc: "Frontend Engineer",
        deptCode: "DEPT-02",
        status: "active",
        stamp: "2026-10-22 · Superadmin",
      },
      {
        id: "job-3",
        jobCode: "JOB-301",
        jobDesc: "Accounts Analyst",
        deptCode: "DEPT-03",
        status: "active",
        stamp: "2026-10-25 · Admin",
      },
      {
        id: "job-4",
        jobCode: "JOB-199",
        jobDesc: "Dispatch Coordinator",
        deptCode: "DEPT-04",
        status: "inactive",
        stamp: "2026-08-10 · Admin",
      },
    ],
    employees: [
      {
        id: "emp-1",
        empNo: "EMP-001",
        lastName: "Santos",
        firstName: "Camille",
        gender: "F",
        birthDate: "1996-04-18",
        hireDate: "2024-02-01",
        sepDate: "",
        status: "active",
        stamp: "2026-10-21 · Admin",
      },
      {
        id: "emp-2",
        empNo: "EMP-002",
        lastName: "Mendoza",
        firstName: "Rafael",
        gender: "M",
        birthDate: "1998-09-09",
        hireDate: "2025-01-13",
        sepDate: "",
        status: "active",
        stamp: "2026-10-23 · Superadmin",
      },
      {
        id: "emp-3",
        empNo: "EMP-003",
        lastName: "Reyes",
        firstName: "Bianca",
        gender: "F",
        birthDate: "1994-11-27",
        hireDate: "2022-06-15",
        sepDate: "2026-09-02",
        status: "inactive",
        stamp: "2026-09-02 · Admin",
      },
    ],
    historyByEmpNo: {
      "EMP-001": [
        {
          historyId: "hist-102",
          effDate: "2025-03-01",
          jobCode: "JOB-101",
          jobDesc: "HR Specialist",
          deptCode: "DEPT-01",
          deptName: "Human Resources",
          salary: 38000,
          status: "active",
          stamp: "2025-03-01 · Admin",
        },
        {
          historyId: "hist-101",
          effDate: "2024-02-01",
          jobCode: "JOB-101",
          jobDesc: "HR Specialist",
          deptCode: "DEPT-01",
          deptName: "Human Resources",
          salary: 30000,
          status: "inactive",
          stamp: "2024-02-01 · Admin",
        },
      ],
      "EMP-002": [
        {
          historyId: "hist-201",
          effDate: "2025-01-13",
          jobCode: "JOB-201",
          jobDesc: "Frontend Engineer",
          deptCode: "DEPT-02",
          deptName: "Engineering",
          salary: 48000,
          status: "active",
          stamp: "2025-01-13 · Superadmin",
        },
      ],
      "EMP-003": [
        {
          historyId: "hist-301",
          effDate: "2022-06-15",
          jobCode: "JOB-301",
          jobDesc: "Accounts Analyst",
          deptCode: "DEPT-03",
          deptName: "Finance & Accounting",
          salary: 34000,
          status: "active",
          stamp: "2022-06-15 · Admin",
        },
      ],
    },
  });

  const state = {
    session: {
      userName: "Workspace User",
      role: ROLES.ADMIN,
    },
    activeTab: TABS.EMPLOYEES,
    searchQuery: "",
    statusFilter: STATUS_FILTERS.ACTIVE,
    departmentFilter: "",
    records: {
      departments: [],
      jobs: [],
      employees: [],
    },
    editingKey: null,
    pendingToggle: null,
    isLoading: false,
    errorMessage: "",

    // Job History Modal State
    historyModal: {
      open: false,
      employee: null,
      items: [],
      statusFilter: STATUS_FILTERS.ACTIVE,
      isLoading: false,
      errorMessage: "",
      editingHistoryId: null,
    },
  };

  const els = {
    userName: document.getElementById("hrUserName"),
    roleBadge: document.getElementById("hrRoleBadge"),
    rolePreviewSelect: document.getElementById("rolePreviewSelect"),
    tabs: Array.from(document.querySelectorAll(".hr-tab")),
    addBtn: document.getElementById("hrAddBtn"),
    statusPillsWrap: document.getElementById("hrStatusPills"),
    statusPills: Array.from(document.querySelectorAll(".hr-pill[data-status]")),
    countActive: document.getElementById("countActive"),
    countInactive: document.getElementById("countInactive"),
    countAll: document.getElementById("countAll"),
    searchInput: document.getElementById("hrSearchInput"),
    deptFilterWrap: document.getElementById("hrDeptFilterWrap"),
    deptFilterSelect: document.getElementById("hrDeptFilter"),
    feedback: document.getElementById("hrFeedback"),
    tableSkeleton: document.getElementById("hrTableSkeleton"),
    mainTableWrap: document.getElementById("hrMainTableWrap"),
    tableHead: document.getElementById("hrTableHead"),
    tableBody: document.getElementById("hrTableBody"),

    toast: document.getElementById("hrToast"),

    modalBackdrop: document.getElementById("hrModalBackdrop"),
    modalTitle: document.getElementById("hrModalTitle"),
    modalClose: document.getElementById("hrModalClose"),
    modalCancel: document.getElementById("hrModalCancel"),
    modalForm: document.getElementById("hrModalForm"),
    formFields: document.getElementById("hrFormFields"),
    formError: document.getElementById("hrFormError"),

    // Job History Modal Els
    historyModalBackdrop: document.getElementById("hrHistoryModalBackdrop"),
    historyModalTitle: document.getElementById("hrHistoryModalTitle"),
    historyEmployeeMeta: document.getElementById("hrHistoryEmployeeMeta"),
    historyModalClose: document.getElementById("hrHistoryModalClose"),
    historyStatusTabs: document.getElementById("hrHistoryStatusTabs"),
    historyPills: Array.from(document.querySelectorAll(".hr-pill[data-hstatus]")),
    hCountActive: document.getElementById("hCountActive"),
    hCountInactive: document.getElementById("hCountInactive"),
    hCountAll: document.getElementById("hCountAll"),
    addHistoryBtn: document.getElementById("hrAddHistoryBtn"),
    careerTimeline: document.getElementById("hrCareerTimeline"),
    historySkeleton: document.getElementById("hrHistorySkeleton"),
    historyFeedback: document.getElementById("hrHistoryFeedback"),
    historyTableHead: document.getElementById("hrHistoryTableHead"),
    historyTableBody: document.getElementById("hrHistoryTableBody"),

    // Job History Sub-Modal Els
    historyFormBackdrop: document.getElementById("hrHistoryFormBackdrop"),
    historyFormTitle: document.getElementById("hrHistoryFormTitle"),
    historyFormClose: document.getElementById("hrHistoryFormClose"),
    historyFormCancel: document.getElementById("hrHistoryFormCancel"),
    historyForm: document.getElementById("hrHistoryForm"),
    histEffDate: document.getElementById("hrHistEffDate"),
    histSalary: document.getElementById("hrHistSalary"),
    histJobSelect: document.getElementById("hrHistJobSelect"),
    histDeptSelect: document.getElementById("hrHistDeptSelect"),
    historyFormError: document.getElementById("hrHistoryFormError"),

    confirmBackdrop: document.getElementById("hrConfirmBackdrop"),
    confirmTitle: document.getElementById("hrConfirmTitle"),
    confirmClose: document.getElementById("hrConfirmClose"),
    confirmMessage: document.getElementById("hrConfirmMessage"),
    confirmError: document.getElementById("hrConfirmError"),
    confirmCancel: document.getElementById("hrConfirmCancel"),
    confirmProceed: document.getElementById("hrConfirmProceed"),

    signOutBtn: document.getElementById("signOutBtn"),
  };

  let toastTimer = null;

  function isPrivilegedRole(role) {
    return role === ROLES.ADMIN || role === ROLES.SUPERADMIN;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateDisplay(value) {
    if (!value) return "—";
    const str = String(value).trim();
    if (!str) return "—";
    return str.length >= 10 ? str.slice(0, 10) : str;
  }

  function formatGenderCode(value) {
    const raw = String(value || "").trim().toUpperCase();
    if (raw === "M" || raw === "MALE") return "M";
    if (raw === "F" || raw === "FEMALE") return "F";
    return raw || "—";
  }

  function formatCurrency(amount) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return "—";
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  }

  function formatStamp(actor = state.session.role) {
    const today = new Date().toISOString().slice(0, 10);
    return `${today} · ${actor}`;
  }

  function showToast(message, isError = false) {
    if (!els.toast) return;
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.toggle("is-error", Boolean(isError));
    els.toast.hidden = false;
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 3400);
  }

  function handleHttpErrorStatus(status, fallbackMsg) {
    if (status === 401) {
      window.location.href = "./login.html";
      throw new Error("Session expired (401). Redirecting to login...");
    }
    if (status === 403) {
      const msg = "Access denied (403): insufficient permissions.";
      showToast(msg, true);
      throw new Error(msg);
    }
    throw new Error(fallbackMsg || `Request failed (${status})`);
  }

function normalizeDepartment(item, idx = 0) {
    const deptCode = item.deptCode ?? item.deptcode ?? item.code ?? `DEPT-${idx + 1}`;
    return {
      ...item,
      id: item.id ?? deptCode,
      deptCode,
      deptName: item.deptName ?? item.deptname ?? item.name ?? "",
      status: String(item.status || "active").toLowerCase() === "inactive" ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  function normalizeJob(item, idx = 0) {
    const jobCode = item.jobCode ?? item.jobcode ?? item.code ?? `JOB-${idx + 1}`;
    return {
      ...item,
      id: item.id ?? jobCode,
      jobCode,
      jobDesc: item.jobDesc ?? item.jobdesc ?? item.description ?? item.title ?? "",
      deptCode: item.deptCode ?? item.deptcode ?? item.departmentCode ?? "",
      status: String(item.status || "active").toLowerCase() === "inactive" ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  function normalizeEmployee(item, idx = 0) {
    const empNo = item.empNo ?? item.empno ?? item.code ?? `EMP-${String(idx + 1).padStart(3, "0")}`;
    const rawSep = item.sepDate ?? item.sepdate ?? "";
    const sepRaw = rawSep ? formatDateDisplay(rawSep) : "";
    const sepDate = sepRaw === "—" || sepRaw === "â€”" ? "" : sepRaw;
    const isInactive = String(item.status || "").toLowerCase() === "inactive" || Boolean(sepDate);

    return {
      ...item,
      id: item.id ?? empNo,
      empNo,
      lastName: item.lastName ?? item.lastname ?? "",
      firstName: item.firstName ?? item.firstname ?? "",
      gender: formatGenderCode(item.gender) === "—" || formatGenderCode(item.gender) === "â€”"
        ? ""
        : formatGenderCode(item.gender),
      birthDate: (item.birthDate ?? item.birthdate)
        ? String(item.birthDate ?? item.birthdate).slice(0, 10)
        : "",
      hireDate: (item.hireDate ?? item.hiredate)
        ? String(item.hireDate ?? item.hiredate).slice(0, 10)
        : "",
      sepDate,
      status: isInactive ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  function normalizeHistoryEntry(item, idx = 0) {
    const jobCode = item.jobCode ?? item.job_code ?? "";
    const deptCode = item.deptCode ?? item.dept_code ?? "";
    const matchedJob = state.records.jobs.find((j) => j.jobCode === jobCode);
    const matchedDept = state.records.departments.find((d) => d.deptCode === deptCode);

    return {
      historyId: item.historyId ?? item.id ?? `hist-${idx + 1}`,
      effDate: item.effDate ? String(item.effDate).slice(0, 10) : "",
      jobCode,
      jobDesc: item.jobDesc ?? item.jobTitle ?? matchedJob?.jobDesc ?? "",
      deptCode,
      deptName: item.deptName ?? item.departmentName ?? matchedDept?.deptName ?? "",
      salary: Number(item.salary ?? item.pay ?? 0),
      status: item.status === "inactive" ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  async function resolveSession() {
    try {
      const res = await fetch("/api/auth/session", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        const user = data.user || data;
        const normalizedRole = Object.values(ROLES).includes(user.role)
          ? user.role
          : ROLES.USER;
        state.session = {
          userName: user.name || user.username || user.email || "Workspace User",
          role: normalizedRole,
        };
        return;
      }
    } catch {
      // Standalone frontend fallback
    }

    const storedRole = window.sessionStorage?.getItem("hrRolePreview");
    if (storedRole && Object.values(ROLES).includes(storedRole)) {
      state.session.role = storedRole;
    }
  }

  async function fetchCollection(tabKey) {
    const endpoint = ENDPOINTS[tabKey];
    const normalizer =
      tabKey === TABS.DEPARTMENTS
        ? normalizeDepartment
        : tabKey === TABS.JOBS
        ? normalizeJob
        : normalizeEmployee;

    try {
      const res = await fetch(endpoint, { credentials: "same-origin" });
      if (res.status === 401 || res.status === 403) {
        handleHttpErrorStatus(res.status, `Unable to load ${tabKey}.`);
      }
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      const payload = await res.json();
      const rows = Array.isArray(payload)
        ? payload
        : payload[tabKey] || payload.data || payload.items || payload.records || [];
      return rows.map((item, idx) => normalizer(item, idx));
    } catch (err) {
      if (err?.message?.includes("Access denied") || err?.message?.includes("401")) {
        throw err;
      }
      return SAMPLE_DATA[tabKey].map((item, idx) => normalizer({ ...item }, idx));
    }
  }

  async function refreshAllRecords() {
    state.isLoading = true;
    state.errorMessage = "";
    render();

    try {
      const [departments, jobs, employees] = await Promise.all([
        fetchCollection(TABS.DEPARTMENTS),
        fetchCollection(TABS.JOBS),
        fetchCollection(TABS.EMPLOYEES),
      ]);
      state.records.departments = departments;
      state.records.jobs = jobs;
      state.records.employees = employees;
    } catch (err) {
      state.errorMessage = err?.message || "Unable to load HR records.";
    } finally {
      state.isLoading = false;
      render();
    }
  }

  function getActiveRecords() {
    return state.records[state.activeTab] || [];
  }

  function getFilteredRecords() {
    const privileged = isPrivilegedRole(state.session.role);
    const query = state.searchQuery.trim().toLowerCase();
    const deptCode = state.departmentFilter;

    return getActiveRecords().filter((item) => {
      if (!privileged) {
        if (item.status !== "active") return false;
      } else if (state.statusFilter !== STATUS_FILTERS.ALL) {
        if (item.status !== state.statusFilter) return false;
      }

      if (state.activeTab === TABS.JOBS && deptCode) {
        if (String(item.deptCode || "") !== deptCode) return false;
      }

      if (!query) return true;

      if (state.activeTab === TABS.EMPLOYEES) {
        return [item.empNo, item.firstName, item.lastName]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(query));
      }

      const haystack = [item.jobCode, item.jobDesc, item.deptCode, item.deptName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }

  function updateStatusCounts() {
    const records = getActiveRecords();
    const activeCount = records.filter((r) => r.status === "active").length;
    const inactiveCount = records.filter((r) => r.status === "inactive").length;

    els.countActive.textContent = String(activeCount);
    els.countInactive.textContent = String(inactiveCount);
    els.countAll.textContent = String(records.length);
  }

  function populateDepartmentFilter() {
    const isJobs = state.activeTab === TABS.JOBS;
    els.deptFilterWrap.hidden = !isJobs;
    if (!isJobs) return;

    const currentValue = state.departmentFilter;
    const options = ['<option value="">All Departments</option>'].concat(
      state.records.departments.map(
        (dept) =>
          `<option value="${escapeHtml(dept.deptCode)}">${escapeHtml(dept.deptName)} (${escapeHtml(dept.deptCode)})</option>`
      )
    );
    els.deptFilterSelect.innerHTML = options.join("");
    els.deptFilterSelect.value = currentValue;
  }

  function renderRoleAndHeader() {
    const { userName, role } = state.session;
    const privileged = isPrivilegedRole(role);

    els.userName.textContent = userName;
    els.roleBadge.textContent = role;
    els.rolePreviewSelect.value = role;

    els.statusPillsWrap.hidden = !privileged;
    if (privileged) {
      els.statusPills.forEach((pill) => {
        const isSelected = pill.dataset.status === state.statusFilter;
        pill.classList.toggle("is-active", isSelected);
        pill.setAttribute("aria-pressed", String(isSelected));
      });
    }

    els.addBtn.hidden = !privileged;
    if (state.activeTab === TABS.EMPLOYEES) {
      els.addBtn.textContent = "+ Add Employee";
      els.searchInput.placeholder = "Search by employee ID, first name, or last name...";
    } else if (state.activeTab === TABS.JOBS) {
      els.addBtn.textContent = "+ Add Job";
      els.searchInput.placeholder = "Search by job code or description...";
    } else {
      els.addBtn.textContent = "+ Add Department";
      els.searchInput.placeholder = "Search by department code or name...";
    }
  }

  function renderTabs() {
    els.tabs.forEach((tabBtn) => {
      const selected = tabBtn.dataset.tab === state.activeTab;
      tabBtn.classList.toggle("is-active", selected);
      tabBtn.setAttribute("aria-selected", String(selected));
    });
  }

  function renderFeedback(filteredCount) {
    if (state.isLoading) {
      els.feedback.hidden = true;
      els.tableSkeleton.hidden = false;
      els.mainTableWrap.hidden = true;
      return;
    }

    els.tableSkeleton.hidden = true;
    els.mainTableWrap.hidden = false;

    if (state.errorMessage) {
      els.feedback.hidden = false;
      els.feedback.classList.add("is-error");
      els.feedback.textContent = state.errorMessage;
      return;
    }

    if (filteredCount === 0) {
      els.feedback.hidden = false;
      els.feedback.classList.remove("is-error");
      els.feedback.textContent = `No ${state.activeTab} match your current search or filter.`;
      return;
    }

    els.feedback.hidden = true;
    els.feedback.classList.remove("is-error");
    els.feedback.textContent = "";
  }

  function renderTable() {
    const privileged = isPrivilegedRole(state.session.role);
    const rows = getFilteredRecords();

    renderFeedback(rows.length);

    if (state.isLoading || state.errorMessage || rows.length === 0) {
      els.tableHead.innerHTML = "";
      els.tableBody.innerHTML = "";
      return;
    }

    let headers = [];
    if (state.activeTab === TABS.EMPLOYEES) {
      headers = [
        "EMP NO",
        "LAST NAME",
        "FIRST NAME",
        "GENDER",
        "BIRTH DATE",
        "HIRE DATE",
        "SEP DATE",
      ];
    } else if (state.activeTab === TABS.JOBS) {
      headers = ["JOB CODE", "DESCRIPTION"];
    } else {
      headers = ["DEPT CODE", "DEPARTMENT NAME"];
    }

    if (privileged) {
      headers.push("STATUS", "STAMP");
    }
    headers.push("ACTIONS");

    els.tableHead.innerHTML = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;

    els.tableBody.innerHTML = rows
      .map((item) => {
        const isInactive = item.status === "inactive";
        const key =
          state.activeTab === TABS.EMPLOYEES
            ? item.empNo
            : state.activeTab === TABS.JOBS
            ? item.jobCode
            : item.deptCode;

        const rowClass = isInactive ? ' class="is-inactive"' : "";
        const badgeClass = isInactive ? "badge badge-inactive" : "badge badge-active";
        const statusLabel = isInactive ? "Inactive" : "Active";

        let cells = "";
        if (state.activeTab === TABS.EMPLOYEES) {
          cells = `
            <td><strong>${escapeHtml(item.empNo)}</strong></td>
            <td>${escapeHtml(item.lastName)}</td>
            <td>${escapeHtml(item.firstName)}</td>
            <td>${escapeHtml(formatGenderCode(item.gender))}</td>
            <td>${escapeHtml(formatDateDisplay(item.birthDate))}</td>
            <td>${escapeHtml(formatDateDisplay(item.hireDate))}</td>
            <td>${escapeHtml(item.sepDate ? formatDateDisplay(item.sepDate) : "—")}</td>
          `;
        } else if (state.activeTab === TABS.JOBS) {
          cells = `
            <td><strong>${escapeHtml(item.jobCode)}</strong></td>
            <td>${escapeHtml(item.jobDesc)}</td>
          `;
        } else {
          cells = `
            <td><strong>${escapeHtml(item.deptCode)}</strong></td>
            <td>${escapeHtml(item.deptName)}</td>
          `;
        }

        if (privileged) {
          cells += `
            <td><span class="${badgeClass}">${escapeHtml(statusLabel)}</span></td>
            <td class="hr-stamp">${escapeHtml(item.stamp || "—")}</td>
          `;
        }

        if (state.activeTab === TABS.EMPLOYEES) {
          const adminActionButtons = privileged
            ? isInactive
              ? `
                <button
                  type="button"
                  class="hr-btn hr-btn-danger-outline hr-btn-sm"
                  data-action="toggle-status"
                  data-key="${escapeHtml(key)}"
                >Restore</button>
              `
              : `
                <button
                  type="button"
                  class="hr-btn hr-btn-secondary hr-btn-sm"
                  data-action="edit"
                  data-key="${escapeHtml(key)}"
                >Edit</button>
                <button
                  type="button"
                  class="hr-btn hr-btn-danger-outline hr-btn-sm"
                  data-action="toggle-status"
                  data-key="${escapeHtml(key)}"
                >Delete</button>
              `
            : "";

          cells += `
            <td>
              <div class="hr-actions">
                <button
                  type="button"
                  class="hr-btn hr-btn-secondary hr-btn-sm"
                  data-action="history"
                  data-key="${escapeHtml(key)}"
                >History</button>
                ${adminActionButtons}
              </div>
            </td>
          `;
        } else if (privileged) {
          cells += `
            <td>
              <div class="hr-actions">
                <button
                  type="button"
                  class="hr-btn hr-btn-secondary hr-btn-sm"
                  data-action="edit"
                  data-key="${escapeHtml(key)}"
                >Edit</button>
                <button
                  type="button"
                  class="hr-btn hr-btn-danger-outline hr-btn-sm"
                  data-action="toggle-status"
                  data-key="${escapeHtml(key)}"
                >${isInactive ? "Restore" : "Delete"}</button>
              </div>
            </td>
          `;
        } else {
          cells += `<td><span class="hr-stamp">Read-only</span></td>`;
        }

        return `<tr${rowClass}>${cells}</tr>`;
      })
      .join("");
  }

  function render() {
    renderRoleAndHeader();
    renderTabs();
    updateStatusCounts();
    populateDepartmentFilter();
    renderTable();
  }

  function clearFieldValidation(container = els.formFields, errorEl = els.formError) {
    errorEl.hidden = true;
    errorEl.textContent = "";
    container.querySelectorAll(".is-invalid").forEach((el) => {
      el.classList.remove("is-invalid");
    });
  }

  function setFormValidationError(
    message,
    fieldNames = [],
    container = els.formFields,
    errorEl = els.formError
  ) {
    clearFieldValidation(container, errorEl);
    errorEl.textContent = message;
    errorEl.hidden = false;
    fieldNames.forEach((name) => {
      const input = container.querySelector(`[name="${name}"]`);
      if (input) input.classList.add("is-invalid");
    });
    container.querySelector(".is-invalid")?.focus();
  }

  function validateEmployeeInput(data, isEdit) {
    const missing = [];
    if (!data.empNo) missing.push("empNo");
    if (!data.lastName) missing.push("lastName");
    if (!data.firstName) missing.push("firstName");
    if (!data.gender) missing.push("gender");
    if (!data.birthDate) missing.push("birthDate");
    if (!data.hireDate) missing.push("hireDate");

    if (missing.length > 0) {
      return {
        valid: false,
        message: "Employee Number, Last Name, First Name, Gender, Birth Date, and Hire Date are required.",
        fields: missing,
      };
    }

    if (!/^[A-Za-z0-9-]+$/.test(data.empNo)) {
      return {
        valid: false,
        message: "Employee Number must contain only letters, numbers, or hyphens.",
        fields: ["empNo"],
      };
    }

    if (!isEdit) {
      const duplicate = state.records.employees.some(
        (emp) => emp.empNo.toLowerCase() === data.empNo.toLowerCase()
      );
      if (duplicate) {
        return {
          valid: false,
          message: `Employee Number ${data.empNo} already exists.`,
          fields: ["empNo"],
        };
      }
    }

    if (data.gender !== "M" && data.gender !== "F") {
      return {
        valid: false,
        message: "Gender must be M or F.",
        fields: ["gender"],
      };
    }

    if (data.birthDate >= data.hireDate) {
      return {
        valid: false,
        message: "Birth Date must be earlier than Hire Date.",
        fields: ["birthDate", "hireDate"],
      };
    }

    if (data.sepDate && data.sepDate < data.hireDate) {
      return {
        valid: false,
        message: "Separation Date cannot be earlier than Hire Date.",
        fields: ["sepDate", "hireDate"],
      };
    }

    return { valid: true };
  }

  function openModal(record = null) {
    if (!isPrivilegedRole(state.session.role)) return;

    const key =
      record == null
        ? null
        : state.activeTab === TABS.EMPLOYEES
        ? record.empNo
        : state.activeTab === TABS.JOBS
        ? record.jobCode
        : record.deptCode;

    state.editingKey = key;
    clearFieldValidation();

    if (state.activeTab === TABS.DEPARTMENTS) {
      els.modalTitle.textContent = record ? "Edit Department" : "Add Department";
      els.formFields.innerHTML = `
        <div class="hr-field hr-field-full">
          <label for="hrDeptCode">Department Code (deptCode)</label>
          <input id="hrDeptCode" name="deptCode" type="text" required ${record ? "readonly" : ""} value="${escapeHtml(record?.deptCode || "")}" placeholder="e.g., DEPT-05" />
        </div>
        <div class="hr-field hr-field-full">
          <label for="hrDeptName">Department Name (deptName)</label>
          <input id="hrDeptName" name="deptName" type="text" required value="${escapeHtml(record?.deptName || "")}" placeholder="e.g., Operations" />
        </div>
      `;
    } else if (state.activeTab === TABS.JOBS) {
      els.modalTitle.textContent = record ? "Edit Job" : "Add Job";
      els.formFields.innerHTML = `
        <div class="hr-field hr-field-full">
          <label for="hrJobCode">Job Code (jobCode)</label>
          <input id="hrJobCode" name="jobCode" type="text" required ${record ? "readonly" : ""} value="${escapeHtml(record?.jobCode || "")}" placeholder="e.g., JOB-401" />
        </div>
        <div class="hr-field hr-field-full">
          <label for="hrJobDesc">Job Description (jobDesc)</label>
          <input id="hrJobDesc" name="jobDesc" type="text" required value="${escapeHtml(record?.jobDesc || "")}" placeholder="e.g., Operations Coordinator" />
        </div>
      `;
    } else {
      const genderCode = formatGenderCode(record?.gender);
      els.modalTitle.textContent = record ? "Edit Employee" : "Add Employee";
      els.formFields.innerHTML = `
        <div class="hr-field">
          <label for="hrEmpNo">Employee Number (empNo)</label>
          <input id="hrEmpNo" name="empNo" type="text" required ${record ? "readonly" : ""} value="${escapeHtml(record?.empNo || "")}" placeholder="e.g., EMP-004" />
        </div>
        <div class="hr-field">
          <label for="hrGender">Gender (gender)</label>
          <select id="hrGender" name="gender" required>
            <option value="">Select gender</option>
            <option value="M" ${genderCode === "M" ? "selected" : ""}>M</option>
            <option value="F" ${genderCode === "F" ? "selected" : ""}>F</option>
          </select>
        </div>
        <div class="hr-field">
          <label for="hrLastName">Last Name (lastName)</label>
          <input id="hrLastName" name="lastName" type="text" required value="${escapeHtml(record?.lastName || "")}" />
        </div>
        <div class="hr-field">
          <label for="hrFirstName">First Name (firstName)</label>
          <input id="hrFirstName" name="firstName" type="text" required value="${escapeHtml(record?.firstName || "")}" />
        </div>
        <div class="hr-field">
          <label for="hrBirthDate">Birth Date (birthDate)</label>
          <input id="hrBirthDate" name="birthDate" type="date" required value="${escapeHtml(record?.birthDate || "")}" />
        </div>
        <div class="hr-field">
          <label for="hrHireDate">Hire Date (hireDate)</label>
          <input id="hrHireDate" name="hireDate" type="date" required value="${escapeHtml(record?.hireDate || "")}" />
        </div>
        <div class="hr-field hr-field-full">
          <label for="hrSepDate">Separation Date (sepDate — optional)</label>
          <input id="hrSepDate" name="sepDate" type="date" value="${escapeHtml(record?.sepDate || "")}" />
        </div>
      `;
    }

    els.modalBackdrop.hidden = false;
    els.formFields.querySelector("input:not([readonly]), select")?.focus();
  }

  function closeModal() {
    els.modalBackdrop.hidden = true;
    state.editingKey = null;
    els.modalForm.reset();
    clearFieldValidation();
  }

  // --- Job History Modal & Career Timeline ---
  async function loadEmployeeHistory(empNo) {
    state.historyModal.isLoading = true;
    state.historyModal.errorMessage = "";
    renderHistoryModal();

    const url = `${ENDPOINTS.employees}/${encodeURIComponent(empNo)}/history`;
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (res.status === 401 || res.status === 403) {
        handleHttpErrorStatus(res.status, "Unable to load job history.");
      }
      if (!res.ok) {
        throw new Error(`Failed to load job history (${res.status})`);
      }
      const payload = await res.json();
      const rows = Array.isArray(payload) ? payload : payload.data || payload.items || [];
      state.historyModal.items = rows.map((row, i) => normalizeHistoryEntry(row, i));
    } catch (err) {
      if (err?.message?.includes("Access denied") || err?.message?.includes("401")) {
        state.historyModal.errorMessage = err.message;
      } else {
        const fallbackRows = SAMPLE_DATA.historyByEmpNo[empNo] || [];
        state.historyModal.items = fallbackRows.map((row, i) =>
          normalizeHistoryEntry({ ...row }, i)
        );
      }
    } finally {
      state.historyModal.isLoading = false;
      renderHistoryModal();
    }
  }

  async function openHistoryModal(emp) {
    if (!emp) return;
    state.historyModal.open = true;
    state.historyModal.employee = emp;
    state.historyModal.statusFilter = isPrivilegedRole(state.session.role)
      ? STATUS_FILTERS.ACTIVE
      : STATUS_FILTERS.ACTIVE;
    state.historyModal.items = [];
    state.historyModal.errorMessage = "";
    els.historyModalBackdrop.hidden = false;
    await loadEmployeeHistory(emp.empNo);
  }

  function closeHistoryModal() {
    els.historyModalBackdrop.hidden = true;
    state.historyModal.open = false;
    state.historyModal.employee = null;
    state.historyModal.items = [];
    state.historyModal.errorMessage = "";
  }

  function getFilteredHistoryItems() {
    const privileged = isPrivilegedRole(state.session.role);
    const items = [...state.historyModal.items].sort((a, b) =>
      String(b.effDate).localeCompare(String(a.effDate))
    );

    return items.filter((item) => {
      if (!privileged) return item.status === "active";
      if (state.historyModal.statusFilter === STATUS_FILTERS.ALL) return true;
      return item.status === state.historyModal.statusFilter;
    });
  }

  function renderHistoryModal() {
    const emp = state.historyModal.employee;
    if (!emp || !state.historyModal.open) return;

    const privileged = isPrivilegedRole(state.session.role);
    const fullName = `${emp.firstName || ""} ${emp.lastName || ""}`.trim();

    els.historyModalTitle.textContent = `Job History — ${fullName} / ${emp.empNo}`;
    els.historyEmployeeMeta.textContent = `Hire Date: ${formatDateDisplay(emp.hireDate)} · Status: ${
      emp.status === "inactive" ? "Inactive" : "Active"
    }`;

    els.historyStatusTabs.hidden = !privileged;
    if (privileged) {
      const allItems = state.historyModal.items;
      els.hCountActive.textContent = String(allItems.filter((i) => i.status === "active").length);
      els.hCountInactive.textContent = String(
        allItems.filter((i) => i.status === "inactive").length
      );
      els.hCountAll.textContent = String(allItems.length);

      els.historyPills.forEach((pill) => {
        const selected = pill.dataset.hstatus === state.historyModal.statusFilter;
        pill.classList.toggle("is-active", selected);
        pill.setAttribute("aria-pressed", String(selected));
      });
    }

    els.addHistoryBtn.hidden = !privileged;

    const visibleItems = getFilteredHistoryItems();

    // Career Timeline Strip
    if (visibleItems.length === 0) {
      els.careerTimeline.innerHTML = `<li class="hr-career-node"><span class="hr-career-sub">No timeline milestones to display.</span></li>`;
    } else {
      els.careerTimeline.innerHTML = visibleItems
        .map(
          (entry) => `
            <li class="hr-career-node${entry.status === "inactive" ? " is-inactive" : ""}">
              <span class="hr-career-date">${escapeHtml(formatDateDisplay(entry.effDate))}</span>
              <span class="hr-career-title">${escapeHtml(entry.jobDesc || entry.jobCode)}</span>
              <span class="hr-career-sub">${escapeHtml(entry.deptName || entry.deptCode)} · ${escapeHtml(
                formatCurrency(entry.salary)
              )}</span>
            </li>
          `
        )
        .join("");
    }

    if (state.historyModal.isLoading) {
      els.historySkeleton.hidden = false;
      els.historyFeedback.hidden = true;
      els.historyTableHead.innerHTML = "";
      els.historyTableBody.innerHTML = "";
      return;
    }

    els.historySkeleton.hidden = true;

    if (state.historyModal.errorMessage) {
      els.historyFeedback.hidden = false;
      els.historyFeedback.classList.add("is-error");
      els.historyFeedback.textContent = state.historyModal.errorMessage;
      els.historyTableHead.innerHTML = "";
      els.historyTableBody.innerHTML = "";
      return;
    }

    if (visibleItems.length === 0) {
      els.historyFeedback.hidden = false;
      els.historyFeedback.classList.remove("is-error");
      els.historyFeedback.textContent = "No job history records found for this filter.";
      els.historyTableHead.innerHTML = "";
      els.historyTableBody.innerHTML = "";
      return;
    }

    els.historyFeedback.hidden = true;
    els.historyFeedback.classList.remove("is-error");
    els.historyFeedback.textContent = "";

    const hHeaders = ["EFF DATE", "JOB", "DEPARTMENT", "SALARY"];
    if (privileged) {
      hHeaders.push("STATUS", "STAMP", "ACTIONS");
    }

    els.historyTableHead.innerHTML = `<tr>${hHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;

    els.historyTableBody.innerHTML = visibleItems
      .map((entry) => {
        const isInactive = entry.status === "inactive";
        const jobLabel = entry.jobCode
          ? `${entry.jobCode} — ${entry.jobDesc || ""}`
          : entry.jobDesc || "—";
        const deptLabel = entry.deptCode
          ? `${entry.deptCode} — ${entry.deptName || ""}`
          : entry.deptName || "—";

        let cols = `
          <td><strong>${escapeHtml(formatDateDisplay(entry.effDate))}</strong></td>
          <td>${escapeHtml(jobLabel)}</td>
          <td>${escapeHtml(deptLabel)}</td>
          <td>${escapeHtml(formatCurrency(entry.salary))}</td>
        `;

        if (privileged) {
          cols += `
            <td><span class="badge ${isInactive ? "badge-inactive" : "badge-active"}">${
              isInactive ? "Inactive" : "Active"
            }</span></td>
            <td class="hr-stamp">${escapeHtml(entry.stamp || "—")}</td>
            <td>
              <div class="hr-actions">
                <button
                  type="button"
                  class="hr-btn hr-btn-secondary hr-btn-sm"
                  data-haction="edit"
                  data-hid="${escapeHtml(entry.historyId)}"
                >Edit</button>
                <button
                  type="button"
                  class="hr-btn hr-btn-danger-outline hr-btn-sm"
                  data-haction="toggle"
                  data-hid="${escapeHtml(entry.historyId)}"
                >${isInactive ? "Restore" : "Delete"}</button>
              </div>
            </td>
          `;
        }

        return `<tr${isInactive ? ' class="is-inactive"' : ""}>${cols}</tr>`;
      })
      .join("");
  }

  function populateHistorySelects(selectedJobCode = "", selectedDeptCode = "") {
    const activeJobs = state.records.jobs.filter((j) => j.status === "active");
    const activeDepts = state.records.departments.filter((d) => d.status === "active");

    const jobChoices = activeJobs.length > 0 ? activeJobs : state.records.jobs;
    const deptChoices = activeDepts.length > 0 ? activeDepts : state.records.departments;

    els.histJobSelect.innerHTML = ['<option value="">Select job</option>']
      .concat(
        jobChoices.map(
          (j) =>
            `<option value="${escapeHtml(j.jobCode)}" ${
              String(j.jobCode) === String(selectedJobCode) ? "selected" : ""
            }>${escapeHtml(j.jobCode)} — ${escapeHtml(j.jobDesc)}</option>`
        )
      )
      .join("");

    els.histDeptSelect.innerHTML = ['<option value="">Select department</option>']
      .concat(
        deptChoices.map(
          (d) =>
            `<option value="${escapeHtml(d.deptCode)}" ${
              String(d.deptCode) === String(selectedDeptCode) ? "selected" : ""
            }>${escapeHtml(d.deptCode)} — ${escapeHtml(d.deptName)}</option>`
        )
      )
      .join("");
  }

  function openHistoryForm(entry = null) {
    if (!isPrivilegedRole(state.session.role) || !state.historyModal.employee) return;

    state.historyModal.editingHistoryId = entry ? entry.historyId : null;
    els.historyFormTitle.textContent = entry ? "Edit Job History" : "Add Job History";
    clearFieldValidation(els.historyForm, els.historyFormError);

    populateHistorySelects(entry?.jobCode || "", entry?.deptCode || "");
    els.histEffDate.value = entry?.effDate ? formatDateDisplay(entry.effDate) : "";
    els.histSalary.value = entry?.salary != null ? String(entry.salary) : "";

    els.historyFormBackdrop.hidden = false;
    els.histEffDate.focus();
  }

  function closeHistoryForm() {
    els.historyFormBackdrop.hidden = true;
    state.historyModal.editingHistoryId = null;
    els.historyForm.reset();
    clearFieldValidation(els.historyForm, els.historyFormError);
  }

  async function handleHistoryFormSubmit(event) {
    event.preventDefault();
    if (!isPrivilegedRole(state.session.role) || !state.historyModal.employee) return;

    const emp = state.historyModal.employee;
    const effDate = String(els.histEffDate.value || "").trim();
    const jobCode = String(els.histJobSelect.value || "").trim();
    const deptCode = String(els.histDeptSelect.value || "").trim();
    const salaryRaw = String(els.histSalary.value || "").trim();
    const salaryNum = Number(salaryRaw);

    const missing = [];
    if (!effDate) missing.push("effDate");
    if (!jobCode) missing.push("jobCode");
    if (!deptCode) missing.push("deptCode");
    if (!salaryRaw) missing.push("salary");

    if (missing.length > 0) {
      setFormValidationError(
        "Effective Date, Job, Department, and Salary are required.",
        missing,
        els.historyForm,
        els.historyFormError
      );
      return;
    }

    if (emp.hireDate && effDate < formatDateDisplay(emp.hireDate)) {
      setFormValidationError(
        `Effective Date cannot be earlier than employee Hire Date (${formatDateDisplay(emp.hireDate)}).`,
        ["effDate"],
        els.historyForm,
        els.historyFormError
      );
      return;
    }

    if (!Number.isFinite(salaryNum) || salaryNum < 0) {
      setFormValidationError(
        "Salary must be a valid non-negative number.",
        ["salary"],
        els.historyForm,
        els.historyFormError
      );
      return;
    }

    const matchedJob = state.records.jobs.find((j) => j.jobCode === jobCode);
    const matchedDept = state.records.departments.find((d) => d.deptCode === deptCode);
    const isEdit = Boolean(state.historyModal.editingHistoryId);
    const historyId = state.historyModal.editingHistoryId || `hist-${Date.now()}`;

    const payload = {
      historyId,
      effDate,
      jobCode,
      jobDesc: matchedJob?.jobDesc || "",
      deptCode,
      deptName: matchedDept?.deptName || "",
      salary: salaryNum,
      status: "active",
      stamp: formatStamp(state.session.role),
    };

    const baseHistUrl = `${ENDPOINTS.employees}/${encodeURIComponent(emp.empNo)}/history`;
    const targetUrl = isEdit
      ? `${baseHistUrl}/${encodeURIComponent(historyId)}`
      : baseHistUrl;

    els.historyModal.isLoading = true;
    renderHistoryModal();

    try {
      const saved = await apiRequest(isEdit ? "PUT" : "POST", targetUrl, payload);
      const normalized = normalizeHistoryEntry(
        saved?._offlineFallback ? payload : { ...payload, ...(saved.data || saved) }
      );

      if (saved?._offlineFallback) {
        const idx = state.historyModal.items.findIndex(
          (i) => String(i.historyId) === String(historyId)
        );
        if (idx >= 0) {
          state.historyModal.items[idx] = normalized;
        } else {
          state.historyModal.items.unshift(normalized);
        }
        closeHistoryForm();
        state.historyModal.isLoading = false;
        renderHistoryModal();
      } else {
        closeHistoryForm();
        await loadEmployeeHistory(emp.empNo);
      }

      showToast(isEdit ? "Job history updated." : "Job history added.");
    } catch (err) {
      state.historyModal.isLoading = false;
      renderHistoryModal();
      setFormValidationError(
        err?.message || "Unable to save job history.",
        [],
        els.historyForm,
        els.historyFormError
      );
    }
  }

  function openConfirmModal(item, contextType = "main") {
    if (!isPrivilegedRole(state.session.role) || !item) return;

    const isInactive = item.status === "inactive";
    const nextStatus = isInactive ? "active" : "inactive";
    const actionWord = isInactive ? "restore" : "soft-delete";

    if (contextType === "history" && state.historyModal.employee) {
      state.pendingToggle = {
        context: "history",
        empNo: state.historyModal.employee.empNo,
        historyId: item.historyId,
        nextStatus,
      };
      els.confirmTitle.textContent = isInactive ? "Confirm Restore" : "Confirm Soft Delete";
      els.confirmMessage.textContent = `Are you sure you want to ${actionWord} job history (${formatDateDisplay(
        item.effDate
      )} · ${item.jobCode})?`;
    } else {
      const key =
        state.activeTab === TABS.EMPLOYEES
          ? item.empNo
          : state.activeTab === TABS.JOBS
          ? item.jobCode
          : item.deptCode;

      const label =
        state.activeTab === TABS.EMPLOYEES
          ? `${item.empNo} — ${item.firstName} ${item.lastName}`
          : state.activeTab === TABS.JOBS
          ? `${item.jobCode} — ${item.jobDesc}`
          : `${item.deptCode} — ${item.deptName}`;

      state.pendingToggle = {
        context: "main",
        tab: state.activeTab,
        key,
        nextStatus,
      };
      els.confirmTitle.textContent = isInactive ? "Confirm Restore" : "Confirm Soft Delete";
      els.confirmMessage.textContent = `Are you sure you want to ${actionWord} ${label}?`;
    }

    els.confirmError.hidden = true;
    els.confirmError.textContent = "";
    els.confirmBackdrop.hidden = false;
    els.confirmProceed.focus();
  }

  function closeConfirmModal() {
    els.confirmBackdrop.hidden = true;
    state.pendingToggle = null;
    els.confirmError.hidden = true;
    els.confirmError.textContent = "";
  }

  async function apiRequest(method, url, body) {
    try {
      const headers = {
        Accept: "application/json",
        Origin: window.location.origin,
      };
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
      }

      const res = await fetch(url, {
        method,
        headers,
        credentials: "same-origin",
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      if (res.status === 401 || res.status === 403) {
        handleHttpErrorStatus(res.status, "Action not authorized.");
      }

      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(
          errPayload.message || errPayload.error || `Request failed (${res.status})`
        );
      }

      return await res.json().catch(() => ({ ok: true }));
    } catch (err) {
      if (err instanceof TypeError) {
        return { ...(body || {}), _offlineFallback: true };
      }
      throw err;
    }
  }

  function findRecordIndex(tabKey, key) {
    const list = state.records[tabKey];
    return list.findIndex((item) => {
      const itemKey =
        tabKey === TABS.EMPLOYEES
          ? item.empNo
          : tabKey === TABS.JOBS
          ? item.jobCode
          : item.deptCode;
      return String(itemKey) === String(key);
    });
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (!isPrivilegedRole(state.session.role)) return;

    const formData = new FormData(els.modalForm);
    const list = state.records[state.activeTab];
    const existingIndex = state.editingKey ? findRecordIndex(state.activeTab, state.editingKey) : -1;
    const existingItem = existingIndex >= 0 ? list[existingIndex] : null;
    const isEdit = Boolean(existingItem);
    const baseUrl = ENDPOINTS[state.activeTab];

    try {
      if (state.activeTab === TABS.EMPLOYEES) {
        const input = {
          empNo: String(formData.get("empNo") || "").trim(),
          lastName: String(formData.get("lastName") || "").trim(),
          firstName: String(formData.get("firstName") || "").trim(),
          gender: String(formData.get("gender") || "").trim().toUpperCase(),
          birthDate: String(formData.get("birthDate") || "").trim(),
          hireDate: String(formData.get("hireDate") || "").trim(),
          sepDate: String(formData.get("sepDate") || "").trim(),
        };

        const check = validateEmployeeInput(input, isEdit);
        if (!check.valid) {
          setFormValidationError(check.message, check.fields);
          return;
        }

        const nextStatus = input.sepDate ? "inactive" : existingItem?.status || "active";
        const payload = {
          ...(existingItem || {}),
          ...input,
          status: nextStatus,
          stamp: formatStamp(state.session.role),
        };

        const saved = isEdit
          ? await apiRequest("PUT", `${baseUrl}/${encodeURIComponent(existingItem.empNo)}`, payload)
          : await apiRequest("POST", baseUrl, payload);

        const normalized = normalizeEmployee(
          saved?._offlineFallback ? payload : { ...payload, ...(saved.employee || saved.data || saved) },
          existingIndex >= 0 ? existingIndex : 0
        );

        if (isEdit) {
          list[existingIndex] = normalized;
        } else {
          list.unshift(normalized);
        }

        closeModal();
        if (!saved?._offlineFallback) {
          await refreshAllRecords();
        } else {
          render();
        }
        showToast(isEdit ? `Employee ${normalized.empNo} updated.` : `Employee ${normalized.empNo} added.`);
        return;
      }

      if (state.activeTab === TABS.DEPARTMENTS) {
        const deptCode = String(formData.get("deptCode") || "").trim();
        const deptName = String(formData.get("deptName") || "").trim();
        if (!deptCode || !deptName) {
          setFormValidationError(
            "Department code and name are required.",
            [!deptCode ? "deptCode" : "", !deptName ? "deptName" : ""].filter(Boolean)
          );
          return;
        }

        const payload = {
          ...(existingItem || {}),
          deptCode,
          deptName,
          status: existingItem?.status || "active",
          stamp: formatStamp(state.session.role),
        };

        const saved = isEdit
          ? await apiRequest("PUT", `${baseUrl}/${encodeURIComponent(existingItem.deptCode)}`, payload)
          : await apiRequest("POST", baseUrl, payload);

        const normalized = normalizeDepartment(
          saved?._offlineFallback ? payload : { ...payload, ...saved },
          existingIndex >= 0 ? existingIndex : 0
        );

        if (isEdit) {
          list[existingIndex] = normalized;
        } else {
          list.unshift(normalized);
        }

        closeModal();
        render();
        showToast(isEdit ? "Department updated." : "Department created.");
        return;
      }

      if (state.activeTab === TABS.JOBS) {
        const jobCode = String(formData.get("jobCode") || "").trim();
        const jobDesc = String(formData.get("jobDesc") || "").trim();
        if (!jobCode || !jobDesc) {
          setFormValidationError(
            "Job code and description are required.",
            [!jobCode ? "jobCode" : "", !jobDesc ? "jobDesc" : ""].filter(Boolean)
          );
          return;
        }

        const payload = {
          ...(existingItem || {}),
          jobCode,
          jobDesc,
          deptCode: existingItem?.deptCode || state.departmentFilter || "",
          status: existingItem?.status || "active",
          stamp: formatStamp(state.session.role),
        };

        const saved = isEdit
          ? await apiRequest("PUT", `${baseUrl}/${encodeURIComponent(existingItem.jobCode)}`, payload)
          : await apiRequest("POST", baseUrl, payload);

        const normalized = normalizeJob(
          saved?._offlineFallback ? payload : { ...payload, ...saved },
          existingIndex >= 0 ? existingIndex : 0
        );

        if (isEdit) {
          list[existingIndex] = normalized;
        } else {
          list.unshift(normalized);
        }

        closeModal();
        render();
        showToast(isEdit ? "Job updated." : "Job created.");
      }
    } catch (err) {
      setFormValidationError(err?.message || "Unable to save record.");
    }
  }

  async function handleConfirmProceed() {
    if (!state.pendingToggle || !isPrivilegedRole(state.session.role)) return;

    const pending = state.pendingToggle;
    const nextStamp = formatStamp(state.session.role);

    try {
      if (pending.context === "history") {
        const idx = state.historyModal.items.findIndex(
          (i) => String(i.historyId) === String(pending.historyId)
        );
        if (idx < 0) return;

        const target = state.historyModal.items[idx];
        const url = `${ENDPOINTS.employees}/${encodeURIComponent(
          pending.empNo
        )}/history/${encodeURIComponent(pending.historyId)}`;

        const resPayload =
          pending.nextStatus === "inactive"
            ? await apiRequest("DELETE", url, { status: "inactive", stamp: nextStamp })
            : await apiRequest("PATCH", url, { status: "active", stamp: nextStamp });

        closeConfirmModal();

        if (!resPayload?._offlineFallback) {
          await loadEmployeeHistory(pending.empNo);
        } else {
          state.historyModal.items[idx] = {
            ...target,
            status: pending.nextStatus,
            stamp: nextStamp,
          };
          renderHistoryModal();
        }

        showToast(
          pending.nextStatus === "inactive"
            ? "Job history soft-deleted."
            : "Job history restored."
        );
        return;
      }

      const { tab, key, nextStatus } = pending;
      const list = state.records[tab];
      const idx = findRecordIndex(tab, key);
      if (idx < 0) return;

      const target = list[idx];
      const todayIso = new Date().toISOString().slice(0, 10);

      const updatedPayload = {
        ...target,
        status: nextStatus,
        sepDate:
          tab === TABS.EMPLOYEES
            ? nextStatus === "inactive"
              ? target.sepDate || todayIso
              : ""
            : target.sepDate,
        stamp: nextStamp,
      };

      const endpoint = `${ENDPOINTS[tab]}/${encodeURIComponent(key)}`;
      const resPayload =
        nextStatus === "inactive"
          ? await apiRequest("DELETE", endpoint, { status: "inactive", stamp: nextStamp })
          : await apiRequest("PATCH", endpoint, { status: "active", stamp: nextStamp });

      list[idx] = updatedPayload;
      closeConfirmModal();

      if (!resPayload?._offlineFallback) {
        await refreshAllRecords();
      } else {
        render();
      }

      showToast(nextStatus === "inactive" ? `${key} soft-deleted.` : `${key} restored.`);
    } catch (err) {
      els.confirmError.textContent = err?.message || "Unable to update record status.";
      els.confirmError.hidden = false;
    }
  }

  function handleTableAction(event) {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    const key = btn.dataset.key;
    const idx = findRecordIndex(state.activeTab, key);
    if (idx < 0) return;

    const target = state.records[state.activeTab][idx];

    if (action === "history" && state.activeTab === TABS.EMPLOYEES) {
      openHistoryModal(target);
      return;
    }

    if (!isPrivilegedRole(state.session.role)) return;

    if (action === "edit") {
      openModal(target);
      return;
    }

    if (action === "toggle-status") {
      openConfirmModal(target, "main");
    }
  }

  function handleHistoryTableAction(event) {
    const btn = event.target.closest("button[data-haction]");
    if (!btn || !isPrivilegedRole(state.session.role)) return;

    const haction = btn.dataset.haction;
    const hid = btn.dataset.hid;
    const entry = state.historyModal.items.find((i) => String(i.historyId) === String(hid));
    if (!entry) return;

    if (haction === "edit") {
      openHistoryForm(entry);
      return;
    }

    if (haction === "toggle") {
      openConfirmModal(entry, "history");
    }
  }

  function bindEvents() {
    els.tabs.forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const nextTab = tabBtn.dataset.tab;
        if (!nextTab || nextTab === state.activeTab) return;
        state.activeTab = nextTab;
        state.departmentFilter = "";
        render();
      });
    });

    els.statusPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        if (!isPrivilegedRole(state.session.role)) return;
        state.statusFilter = pill.dataset.status || STATUS_FILTERS.ACTIVE;
        render();
      });
    });

    let debounceTimer = null;
    els.searchInput.addEventListener("input", (event) => {
      const value = event.target.value;
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        state.searchQuery = value;
        renderTable();
      }, 200);
    });

    els.deptFilterSelect.addEventListener("change", (event) => {
      state.departmentFilter = event.target.value;
      renderTable();
    });

    els.rolePreviewSelect.addEventListener("change", (event) => {
      const nextRole = event.target.value;
      if (!Object.values(ROLES).includes(nextRole)) return;
      state.session.role = nextRole;
      window.sessionStorage?.setItem("hrRolePreview", nextRole);
      if (!isPrivilegedRole(nextRole)) {
        state.statusFilter = STATUS_FILTERS.ACTIVE;
        state.historyModal.statusFilter = STATUS_FILTERS.ACTIVE;
      }
      render();
      if (state.historyModal.open) {
        renderHistoryModal();
      }
    });

    els.addBtn.addEventListener("click", () => openModal(null));
    els.modalClose.addEventListener("click", closeModal);
    els.modalCancel.addEventListener("click", closeModal);
    els.modalBackdrop.addEventListener("click", (event) => {
      if (event.target === els.modalBackdrop) closeModal();
    });

    // Job History Modal Events
    els.historyModalClose.addEventListener("click", closeHistoryModal);
    els.historyModalBackdrop.addEventListener("click", (event) => {
      if (event.target === els.historyModalBackdrop) closeHistoryModal();
    });

    els.historyPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        if (!isPrivilegedRole(state.session.role)) return;
        state.historyModal.statusFilter = pill.dataset.hstatus || STATUS_FILTERS.ACTIVE;
        renderHistoryModal();
      });
    });

    els.addHistoryBtn.addEventListener("click", () => openHistoryForm(null));
    els.historyFormClose.addEventListener("click", closeHistoryForm);
    els.historyFormCancel.addEventListener("click", closeHistoryForm);
    els.historyFormBackdrop.addEventListener("click", (event) => {
      if (event.target === els.historyFormBackdrop) closeHistoryForm();
    });
    els.historyForm.addEventListener("submit", handleHistoryFormSubmit);
    els.historyTableBody.addEventListener("click", handleHistoryTableAction);

    // Confirm Modal Events
    els.confirmClose.addEventListener("click", closeConfirmModal);
    els.confirmCancel.addEventListener("click", closeConfirmModal);
    els.confirmProceed.addEventListener("click", handleConfirmProceed);
    els.confirmBackdrop.addEventListener("click", (event) => {
      if (event.target === els.confirmBackdrop) closeConfirmModal();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (!els.confirmBackdrop.hidden) {
          closeConfirmModal();
        } else if (!els.historyFormBackdrop.hidden) {
          closeHistoryForm();
        } else if (!els.historyModalBackdrop.hidden) {
          closeHistoryModal();
        } else if (!els.modalBackdrop.hidden) {
          closeModal();
        }
      }
    });

    els.modalForm.addEventListener("submit", handleFormSubmit);
    els.tableBody.addEventListener("click", handleTableAction);

    els.signOutBtn?.addEventListener("click", async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } catch {
        // Ignore if unavailable
      }
      window.location.href = "./login.html";
    });
  }

  async function init() {
    bindEvents();
    await resolveSession();
    await refreshAllRecords();
  }

  init();
})();
