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
        deptCode: "DEPT-01",
        departmentName: "Human Resources",
        jobCode: "JOB-101",
        jobTitle: "HR Specialist",
        status: "active",
        stamp: "2026-10-21 · Admin",
        history: [
          {
            effectiveDate: "2025-03-01",
            jobTitle: "HR Specialist (JOB-101)",
            department: "Human Resources (DEPT-01)",
            note: "Promoted to regular HR specialist",
          },
          {
            effectiveDate: "2024-02-01",
            jobTitle: "HR Associate (JOB-100)",
            department: "Human Resources (DEPT-01)",
            note: "Initial onboarding",
          },
        ],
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
        deptCode: "DEPT-02",
        departmentName: "Engineering",
        jobCode: "JOB-201",
        jobTitle: "Frontend Engineer",
        status: "active",
        stamp: "2026-10-23 · Superadmin",
        history: [
          {
            effectiveDate: "2025-01-13",
            jobTitle: "Frontend Engineer (JOB-201)",
            department: "Engineering (DEPT-02)",
            note: "Hired into UI/UX & Frontend team",
          },
        ],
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
        deptCode: "DEPT-03",
        departmentName: "Finance & Accounting",
        jobCode: "JOB-301",
        jobTitle: "Accounts Analyst",
        status: "inactive",
        stamp: "2026-09-02 · Admin",
        history: [
          {
            effectiveDate: "2026-09-02",
            jobTitle: "Separated",
            department: "Finance & Accounting (DEPT-03)",
            note: "Employment separation recorded",
            isSeparation: true,
          },
          {
            effectiveDate: "2022-06-15",
            jobTitle: "Accounts Analyst (JOB-301)",
            department: "Finance & Accounting (DEPT-03)",
            note: "Initial hire",
          },
        ],
      },
    ],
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
    selectedEmployeeId: null,
    historyOpen: false,
    records: {
      departments: [],
      jobs: [],
      employees: [],
    },
    editingKey: null,
    pendingToggle: null,
    isLoading: false,
    errorMessage: "",
  };

  const els = {
    userName: document.getElementById("hrUserName"),
    roleBadge: document.getElementById("hrRoleBadge"),
    rolePreviewSelect: document.getElementById("rolePreviewSelect"),
    tabs: Array.from(document.querySelectorAll(".hr-tab")),
    addBtn: document.getElementById("hrAddBtn"),
    statusPillsWrap: document.getElementById("hrStatusPills"),
    statusPills: Array.from(document.querySelectorAll(".hr-pill")),
    countActive: document.getElementById("countActive"),
    countInactive: document.getElementById("countInactive"),
    countAll: document.getElementById("countAll"),
    searchInput: document.getElementById("hrSearchInput"),
    deptFilterWrap: document.getElementById("hrDeptFilterWrap"),
    deptFilterSelect: document.getElementById("hrDeptFilter"),
    feedback: document.getElementById("hrFeedback"),
    workspaceSplit: document.querySelector(".hr-workspace-split"),
    tableHead: document.getElementById("hrTableHead"),
    tableBody: document.getElementById("hrTableBody"),

    historyPanel: document.getElementById("hrHistoryPanel"),
    historyClose: document.getElementById("hrHistoryClose"),
    historyName: document.getElementById("hrHistoryName"),
    historySubtitle: document.getElementById("hrHistorySubtitle"),
    historyStatusBadge: document.getElementById("hrHistoryStatusBadge"),
    historyTenureBadge: document.getElementById("hrHistoryTenureBadge"),
    histEmpNo: document.getElementById("hrHistEmpNo"),
    histGender: document.getElementById("hrHistGender"),
    histBirthDate: document.getElementById("hrHistBirthDate"),
    histSepDate: document.getElementById("hrHistSepDate"),
    timelineList: document.getElementById("hrTimelineList"),
    historyStampRow: document.getElementById("hrHistoryStampRow"),
    histStamp: document.getElementById("hrHistStamp"),
    historyActions: document.getElementById("hrHistoryActions"),
    historyEditBtn: document.getElementById("hrHistoryEditBtn"),
    historyToggleBtn: document.getElementById("hrHistoryToggleBtn"),

    toast: document.getElementById("hrToast"),

    modalBackdrop: document.getElementById("hrModalBackdrop"),
    modalTitle: document.getElementById("hrModalTitle"),
    modalClose: document.getElementById("hrModalClose"),
    modalCancel: document.getElementById("hrModalCancel"),
    modalForm: document.getElementById("hrModalForm"),
    formFields: document.getElementById("hrFormFields"),
    formError: document.getElementById("hrFormError"),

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
    }, 3200);
  }

  function handleHttpErrorStatus(status, fallbackMsg) {
    if (status === 401) {
      window.location.href = "./login.html";
      throw new Error("Session expired. Redirecting to login...");
    }
    if (status === 403) {
      const msg = "Access denied: you do not have permission for this action.";
      showToast(msg, true);
      throw new Error(msg);
    }
    throw new Error(fallbackMsg || `Request failed (${status})`);
  }

  function normalizeDepartment(item, idx = 0) {
    const deptCode = item.deptCode ?? item.code ?? `DEPT-${idx + 1}`;
    return {
      ...item,
      id: item.id ?? deptCode,
      deptCode,
      deptName: item.deptName ?? item.name ?? "",
      status: item.status === "inactive" ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  function normalizeJob(item, idx = 0) {
    const jobCode = item.jobCode ?? item.code ?? `JOB-${idx + 1}`;
    return {
      ...item,
      id: item.id ?? jobCode,
      jobCode,
      jobDesc: item.jobDesc ?? item.description ?? item.title ?? "",
      deptCode: item.deptCode ?? item.departmentCode ?? "",
      status: item.status === "inactive" ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };
  }

  function buildDefaultHistory(emp) {
    const events = [];
    if (emp.sepDate) {
      events.push({
        effectiveDate: formatDateDisplay(emp.sepDate),
        jobTitle: "Separated",
        department: emp.departmentName || emp.deptCode || "HR Registry",
        note: "Separation date recorded",
        isSeparation: true,
      });
    }
    if (emp.hireDate) {
      events.push({
        effectiveDate: formatDateDisplay(emp.hireDate),
        jobTitle: emp.jobTitle || emp.jobCode || "Employee Assignment",
        department: emp.departmentName || emp.deptCode || "General",
        note: "Hire date recorded in Employee Master Registry",
      });
    }
    return events;
  }

  function normalizeEmployee(item, idx = 0) {
    const empNo = item.empNo ?? item.code ?? `EMP-${String(idx + 1).padStart(3, "0")}`;
    const sepRaw = item.sepDate ? formatDateDisplay(item.sepDate) : "";
    const sepDate = sepRaw === "—" ? "" : sepRaw;
    const isInactive = item.status === "inactive" || Boolean(sepDate);

    const normalized = {
      ...item,
      id: item.id ?? empNo,
      empNo,
      lastName: item.lastName ?? "",
      firstName: item.firstName ?? "",
      gender: formatGenderCode(item.gender) === "—" ? "" : formatGenderCode(item.gender),
      birthDate: item.birthDate ? String(item.birthDate).slice(0, 10) : "",
      hireDate: item.hireDate ? String(item.hireDate).slice(0, 10) : "",
      sepDate,
      deptCode: item.deptCode ?? "",
      departmentName: item.departmentName ?? "",
      jobCode: item.jobCode ?? "",
      jobTitle: item.jobTitle ?? "",
      status: isInactive ? "inactive" : "active",
      stamp: item.stamp || item.updatedAt || formatStamp("System"),
    };

    normalized.history =
      Array.isArray(item.history) && item.history.length > 0
        ? item.history
        : buildDefaultHistory(normalized);

    return normalized;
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
      const rows = Array.isArray(payload) ? payload : payload.data || payload.items || [];
      return rows.map((item, idx) => normalizer(item, idx));
    } catch (err) {
      if (err?.message?.includes("Access denied")) {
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
      els.feedback.hidden = false;
      els.feedback.classList.remove("is-error");
      els.feedback.textContent = `Loading ${state.activeTab}...`;
      return;
    }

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

  function getSelectedEmployee() {
    if (!state.selectedEmployeeId) return null;
    const found = state.records.employees.find(
      (emp) => String(emp.empNo) === String(state.selectedEmployeeId)
    );
    if (!found) return null;
    if (!isPrivilegedRole(state.session.role) && found.status !== "active") {
      return null;
    }
    return found;
  }

  function renderJobTimelinePanel() {
    const showPanel = state.activeTab === TABS.EMPLOYEES && state.historyOpen;
    const emp = showPanel ? getSelectedEmployee() : null;

    els.historyPanel.hidden = !emp;
    els.workspaceSplit.classList.toggle("has-history", Boolean(emp));

    if (!emp) return;

    const fullName = `${emp.firstName || ""} ${emp.lastName || ""}`.trim() || emp.empNo;
    const isInactive = emp.status === "inactive";

    els.historyName.textContent = fullName;
    els.historySubtitle.textContent = `${emp.jobTitle || emp.jobCode || "Employee"} · ${
      emp.departmentName || emp.deptCode || "Department Unassigned"
    }`;

    els.historyStatusBadge.textContent = isInactive ? "Inactive" : "Active";
    els.historyStatusBadge.className = isInactive ? "badge badge-inactive" : "badge badge-active";
    els.historyTenureBadge.textContent = `Hired ${formatDateDisplay(emp.hireDate)}`;

    els.histEmpNo.textContent = emp.empNo || "—";
    els.histGender.textContent = formatGenderCode(emp.gender);
    els.histBirthDate.textContent = formatDateDisplay(emp.birthDate);
    els.histSepDate.textContent = emp.sepDate ? formatDateDisplay(emp.sepDate) : "—";

    const timelineItems =
      Array.isArray(emp.history) && emp.history.length > 0
        ? emp.history
        : buildDefaultHistory(emp);

    els.timelineList.innerHTML = timelineItems
      .map(
        (entry) => `
          <li class="hr-timeline-item${entry.isSeparation ? " is-separation" : ""}">
            <span class="hr-timeline-date">${escapeHtml(formatDateDisplay(entry.effectiveDate))}</span>
            <span class="hr-timeline-role">${escapeHtml(entry.jobTitle || "Role Update")}</span>
            <span class="hr-timeline-meta">${escapeHtml(entry.department || "")}${
              entry.note ? ` · ${escapeHtml(entry.note)}` : ""
            }</span>
          </li>
        `
      )
      .join("");

    const privileged = isPrivilegedRole(state.session.role);
    els.historyStampRow.hidden = !privileged;
    els.histStamp.textContent = emp.stamp || "—";

    els.historyActions.hidden = !privileged;
    els.historyToggleBtn.textContent = isInactive ? "Restore" : "Delete";
  }

  function renderTable() {
    const privileged = isPrivilegedRole(state.session.role);
    const rows = getFilteredRecords();

    renderFeedback(rows.length);

    if (state.isLoading || state.errorMessage || rows.length === 0) {
      els.tableHead.innerHTML = "";
      els.tableBody.innerHTML = "";
      renderJobTimelinePanel();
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

        const isSelected =
          state.activeTab === TABS.EMPLOYEES &&
          state.historyOpen &&
          String(key) === String(state.selectedEmployeeId);

        const classes = [];
        if (isInactive) classes.push("is-inactive");
        if (isSelected) classes.push("is-selected");
        const rowAttr = classes.length ? ` class="${classes.join(" ")}"` : "";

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

        return `<tr${rowAttr}>${cells}</tr>`;
      })
      .join("");

    renderJobTimelinePanel();
  }

  function render() {
    renderRoleAndHeader();
    renderTabs();
    updateStatusCounts();
    populateDepartmentFilter();
    renderTable();
  }

  function clearFieldValidation() {
    els.formError.hidden = true;
    els.formError.textContent = "";
    els.formFields.querySelectorAll(".is-invalid").forEach((el) => {
      el.classList.remove("is-invalid");
    });
  }

  function setFormValidationError(message, fieldNames = []) {
    clearFieldValidation();
    els.formError.textContent = message;
    els.formError.hidden = false;
    fieldNames.forEach((name) => {
      const input = els.formFields.querySelector(`[name="${name}"]`);
      if (input) {
        input.classList.add("is-invalid");
      }
    });
    const firstInvalid = els.formFields.querySelector(".is-invalid");
    firstInvalid?.focus();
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
        message: "Employee Number must contain only letters, numbers, or hyphens (e.g., EMP-004).",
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

    const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!isoDatePattern.test(data.birthDate)) {
      return {
        valid: false,
        message: "Birth Date must be a valid date.",
        fields: ["birthDate"],
      };
    }
    if (!isoDatePattern.test(data.hireDate)) {
      return {
        valid: false,
        message: "Hire Date must be a valid date.",
        fields: ["hireDate"],
      };
    }
    if (data.sepDate && !isoDatePattern.test(data.sepDate)) {
      return {
        valid: false,
        message: "Separation Date must be a valid date.",
        fields: ["sepDate"],
      };
    }

    // Student Guide §4.2: birthDate must be earlier than hireDate
    if (data.birthDate >= data.hireDate) {
      return {
        valid: false,
        message: "Birth Date must be earlier than Hire Date.",
        fields: ["birthDate", "hireDate"],
      };
    }

    // Student Guide §4.2: sepDate (when provided) cannot precede hireDate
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
    const firstEditable = els.formFields.querySelector("input:not([readonly]), select");
    firstEditable?.focus();
  }

  function closeModal() {
    els.modalBackdrop.hidden = true;
    state.editingKey = null;
    els.modalForm.reset();
    clearFieldValidation();
  }

  function openConfirmModal(item) {
    if (!isPrivilegedRole(state.session.role) || !item) return;

    const isInactive = item.status === "inactive";
    const nextStatus = isInactive ? "active" : "inactive";
    const actionWord = isInactive ? "restore" : "soft-delete";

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
      tab: state.activeTab,
      key,
      nextStatus,
    };

    els.confirmTitle.textContent = isInactive ? "Confirm Restore" : "Confirm Soft Delete";
    els.confirmMessage.textContent = `Are you sure you want to ${actionWord} ${label}?`;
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
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: body ? JSON.stringify(body) : undefined,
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
          setFormValidationError("Department code and name are required.", [
            !deptCode ? "deptCode" : "",
            !deptName ? "deptName" : "",
          ].filter(Boolean));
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
          setFormValidationError("Job code and description are required.", [
            !jobCode ? "jobCode" : "",
            !jobDesc ? "jobDesc" : "",
          ].filter(Boolean));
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

    const { tab, key, nextStatus } = state.pendingToggle;
    const list = state.records[tab];
    const idx = findRecordIndex(tab, key);
    if (idx < 0) return;

    const target = list[idx];
    const nextStamp = formatStamp(state.session.role);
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

    if (tab === TABS.EMPLOYEES) {
      updatedPayload.history = buildDefaultHistory(updatedPayload);
    }

    try {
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

      showToast(
        nextStatus === "inactive"
          ? `${key} soft-deleted.`
          : `${key} restored.`
      );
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
      state.selectedEmployeeId = target.empNo;
      state.historyOpen = true;
      renderTable();
      return;
    }

    if (!isPrivilegedRole(state.session.role)) return;

    if (action === "edit") {
      openModal(target);
      return;
    }

    if (action === "toggle-status") {
      openConfirmModal(target);
    }
  }

  function bindEvents() {
    els.tabs.forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const nextTab = tabBtn.dataset.tab;
        if (!nextTab || nextTab === state.activeTab) return;
        state.activeTab = nextTab;
        state.departmentFilter = "";
        if (nextTab !== TABS.EMPLOYEES) {
          state.historyOpen = false;
        }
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
      }
      render();
    });

    els.addBtn.addEventListener("click", () => openModal(null));
    els.modalClose.addEventListener("click", closeModal);
    els.modalCancel.addEventListener("click", closeModal);
    els.modalBackdrop.addEventListener("click", (event) => {
      if (event.target === els.modalBackdrop) closeModal();
    });

    els.confirmClose.addEventListener("click", closeConfirmModal);
    els.confirmCancel.addEventListener("click", closeConfirmModal);
    els.confirmProceed.addEventListener("click", handleConfirmProceed);
    els.confirmBackdrop.addEventListener("click", (event) => {
      if (event.target === els.confirmBackdrop) closeConfirmModal();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (!els.modalBackdrop.hidden) closeModal();
        if (!els.confirmBackdrop.hidden) closeConfirmModal();
      }
    });

    els.modalForm.addEventListener("submit", handleFormSubmit);
    els.tableBody.addEventListener("click", handleTableAction);

    els.historyClose.addEventListener("click", () => {
      state.historyOpen = false;
      renderTable();
    });

    els.historyEditBtn.addEventListener("click", () => {
      const emp = getSelectedEmployee();
      if (emp) openModal(emp);
    });

    els.historyToggleBtn.addEventListener("click", () => {
      const emp = getSelectedEmployee();
      if (emp) openConfirmModal(emp);
    });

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