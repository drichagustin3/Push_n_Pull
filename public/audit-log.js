(() => {
  const ACTION_MAP = Object.freeze({
    ADD: 'CREATED',
    CREATED: 'CREATED',
    EDIT: 'EDITED',
    EDITED: 'EDITED',
    DELETE: 'DELETED',
    DELETED: 'DELETED',
    RESTORE: 'RESTORED',
    RESTORED: 'RESTORED',
  });

  function isSuperadmin(role) {
    return String(role || '').toLowerCase() === 'superadmin';
  }

  function resolveRole(explicitRole) {
    if (explicitRole && String(explicitRole).trim() !== '') {
      return String(explicitRole).trim();
    }
    const perms = window.hopePermissions;
    if (perms && typeof perms.getRole === 'function') {
      const liveRole = perms.getRole();
      if (liveRole) return String(liveRole);
    }
    return '';
  }

  function normalizeAction(rawAction) {
    const upper = String(rawAction || '').trim().toUpperCase();
    return ACTION_MAP[upper] || (upper || 'EDITED');
  }

  function buildAuditQueryString(filters = {}) {
    const params = new URLSearchParams();
    const fields = ['actor', 'action', 'module', 'tableName', 'startDate', 'endDate', 'search', 'page', 'pageSize'];
    for (const key of fields) {
      const value = filters[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        params.set(key, String(value).trim());
      }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  function computeJsonDiff(beforeVal, afterVal) {
    const beforeObj = beforeVal && typeof beforeVal === 'object' ? beforeVal : {};
    const afterObj = afterVal && typeof afterVal === 'object' ? afterVal : {};
    const keys = Array.from(new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)])).sort();
    const diffs = [];
    for (const key of keys) {
      const prev = beforeObj[key];
      const next = afterObj[key];
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        diffs.push({
          field: key,
          before: prev === undefined ? null : prev,
          after: next === undefined ? null : next,
        });
      }
    }
    return diffs;
  }

  function mount(container, { role = '', fetchImpl = fetch } = {}) {
    if (!container) return null;

    const statusEl = container.querySelector('#auditStatus');
    const formEl = container.querySelector('#auditFilterForm');
    const clearBtn = container.querySelector('#auditClearBtn');
    const refreshBtn = container.querySelector('#auditRefreshBtn');
    const tbodyEl = container.querySelector('#auditTableBody');
    const dialogEl = container.querySelector('#auditDiffDialog');
    const closeBtn = container.querySelector('#auditDiffClose');
    const diffMetaEl = container.querySelector('#auditDiffMeta');
    const diffChangesEl = container.querySelector('#auditDiffChanges');
    const beforePre = container.querySelector('#auditBeforeJson');
    const afterPre = container.querySelector('#auditAfterJson');

    let currentRole = resolveRole(role);
    let initialized = false;

    function syncVisibility() {
      const allowed = isSuperadmin(currentRole);
      container.hidden = !allowed;
      return allowed;
    }

    if (!syncVisibility()) {
      document.addEventListener('hope:permissions-updated', (event) => {
        currentRole = resolveRole(event?.detail?.role);
        if (syncVisibility() && !initialized) {
          initialized = true;
          void loadEntries();
        }
      });
      return null;
    }

    function setStatus(msg, isError = false) {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.style.color = isError ? '#991b1b' : '';
    }

    function showLoadingSkeleton() {
      if (!tbodyEl) return;
      if (window.HopeUI && typeof window.HopeUI.renderSkeleton === 'function') {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        window.HopeUI.renderSkeleton(td, { rows: 4, cols: 5 });
        tr.append(td);
        tbodyEl.replaceChildren(tr);
      }
    }

    function readFilters() {
      return {
        actor: container.querySelector('#auditActor')?.value || '',
        action: container.querySelector('#auditAction')?.value || '',
        module: container.querySelector('#auditModule')?.value || '',
        tableName: container.querySelector('#auditTableName')?.value || '',
        startDate: container.querySelector('#auditStartDate')?.value || '',
        endDate: container.querySelector('#auditEndDate')?.value || '',
        search: container.querySelector('#auditSearch')?.value || '',
      };
    }

    function parseJsonIfString(val) {
      if (typeof val !== 'string') return val;
      try {
        return JSON.parse(val);
      } catch {
        return val;
      }
    }

    function openDiffModal(entry) {
      const beforePayload = parseJsonIfString(
        entry.before ?? entry.old_values ?? entry.oldValues ?? entry.before_data ?? null
      );
      const afterPayload = parseJsonIfString(
        entry.after ?? entry.new_values ?? entry.newValues ?? entry.after_data ?? null
      );
      const diffs = computeJsonDiff(beforePayload, afterPayload);

      if (diffMetaEl) {
        const target = entry.recordKey ?? entry.targetId ?? entry.entityId ?? entry.record_key ?? entry.record_id ?? entry.target_id ?? 'N/A';
        const table = entry.tableName ?? entry.table_name ?? '';
        diffMetaEl.textContent = `${table ? `${table} • ` : ''}Target ID: ${target} • Action: ${normalizeAction(entry.action)}`;
      }

      if (diffChangesEl) {
        diffChangesEl.replaceChildren();
        if (!diffs.length) {
          const note = document.createElement('div');
          note.className = 'erp-diff-row';
          note.textContent = 'No field-level differences detected between before and after payloads.';
          diffChangesEl.append(note);
        } else {
          for (const change of diffs) {
            const row = document.createElement('div');
            row.className = 'erp-diff-row';
            row.textContent = `${change.field}: ${JSON.stringify(change.before)} -> ${JSON.stringify(change.after)}`;
            diffChangesEl.append(row);
          }
        }
      }

      if (beforePre) beforePre.textContent = JSON.stringify(beforePayload ?? {}, null, 2);
      if (afterPre) afterPre.textContent = JSON.stringify(afterPayload ?? {}, null, 2);

      if (typeof dialogEl?.showModal === 'function' && !dialogEl.open) {
        dialogEl.showModal();
      } else if (dialogEl) {
        dialogEl.setAttribute('open', '');
      }
    }

    function renderEntries(entries, { emptyTitle = 'No audit entries found', emptyMessage = 'No audit log entries match these filters.' } = {}) {
      if (!tbodyEl) return;
      tbodyEl.replaceChildren();
      if (!Array.isArray(entries) || entries.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'erp-empty-cell';
        if (window.HopeUI && typeof window.HopeUI.renderEmptyState === 'function') {
          window.HopeUI.renderEmptyState(td, {
            title: emptyTitle,
            message: emptyMessage,
          });
        } else {
          td.textContent = emptyMessage;
        }
        tr.append(td);
        tbodyEl.append(tr);
        return;
      }

      for (const entry of entries) {
        const tr = document.createElement('tr');
        const ts = entry.actionAt ?? entry.action_at ?? entry.timestamp ?? entry.createdAt ?? entry.created_at ?? '';
        const actor = entry.actionBy ?? entry.action_by ?? entry.actor ?? entry.userEmail ?? entry.user_email ?? entry.email ?? entry.userName ?? entry.user_name ?? 'System';
        const actionLabel = normalizeAction(entry.action);
        const targetId = entry.recordKey ?? entry.targetId ?? entry.entityId ?? entry.record_key ?? entry.recordId ?? entry.record_id ?? entry.target_id ?? '';
        const tableName = entry.tableName ?? entry.table_name ?? '';

        const tdTime = document.createElement('td');
        tdTime.textContent = ts ? new Date(ts).toLocaleString() : '';

        const tdUser = document.createElement('td');
        tdUser.textContent = String(actor);

        const tdAction = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = `erp-action-badge erp-badge-${actionLabel.toLowerCase()}`;
        badge.textContent = actionLabel;
        tdAction.append(badge);

        const tdTarget = document.createElement('td');
        tdTarget.textContent = tableName && targetId ? `${tableName} (${targetId})` : String(targetId || tableName || '');

        const tdDiff = document.createElement('td');
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'erp-btn erp-btn-secondary';
        inspectBtn.textContent = 'Inspect Diff';
        inspectBtn.addEventListener('click', () => openDiffModal(entry));
        tdDiff.append(inspectBtn);

        tr.append(tdTime, tdUser, tdAction, tdTarget, tdDiff);
        tbodyEl.append(tr);
      }
    }

    async function loadEntries() {
      if (!syncVisibility()) return;
      try {
        const qs = buildAuditQueryString(readFilters());
        setStatus('Loading audit entries…');
        showLoadingSkeleton();
        let res = await fetchImpl(`/api/admin/audit-log${qs}`, { headers: { Accept: 'application/json' } });
        if (res.status === 404) {
          res = await fetchImpl(`/api/audit-log${qs}`, { headers: { Accept: 'application/json' } });
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || data.error || 'Unable to load audit log.');
        const rows = Array.isArray(data)
          ? data
          : (data.records || data.entries || data.rows || data.items || []);
        renderEntries(rows);
        setStatus(`Showing ${rows.length} audit entry(ies).`);
      } catch (err) {
        const msg = err.message || 'Failed to load audit log.';
        setStatus(msg, true);
        renderEntries([], {
          emptyTitle: 'Unable to load audit log',
          emptyMessage: msg,
        });
        window.HopeUI?.toast?.(msg, { type: 'error' });
      }
    }

    formEl?.addEventListener('submit', (event) => {
      event.preventDefault();
      void loadEntries();
    });

    clearBtn?.addEventListener('click', () => {
      formEl?.reset();
      void loadEntries();
    });

    refreshBtn?.addEventListener('click', () => {
      void loadEntries();
    });

    closeBtn?.addEventListener('click', () => {
      if (typeof dialogEl?.close === 'function') dialogEl.close();
      else dialogEl?.removeAttribute('open');
    });

    document.addEventListener('hope:permissions-updated', (event) => {
      currentRole = resolveRole(event?.detail?.role);
      syncVisibility();
    });

    initialized = true;
    void loadEntries();

    return {
      loadEntries,
      openDiffModal,
    };
  }

  window.HopeAuditLog = {
    ACTION_MAP,
    isSuperadmin,
    normalizeAction,
    buildAuditQueryString,
    computeJsonDiff,
    mount,
  };

  function getCurrentRole() {
    const roleEl = document.getElementById('workspaceRole');
    return (
      window.hopePermissions?.role ||
      (typeof window.hopePermissions?.getRole === 'function' ? window.hopePermissions.getRole() : '') ||
      window.hopePermissions?.user?.role ||
      roleEl?.textContent?.trim() ||
      ''
    );
  }

  function tryAutoMount() {
    const mountEl = document.getElementById('auditLogMount');
    if (!mountEl || !window.HopeAuditLog || typeof window.HopeAuditLog.mount !== 'function') return;
    if (mountEl.dataset.mounted === 'true') return;
    mountEl.dataset.mounted = 'true';
    window.HopeAuditLog.mount(mountEl, { role: getCurrentRole() });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryAutoMount, { once: true });
  } else {
    tryAutoMount();
  }

  document.addEventListener('hope:permissions-updated', (event) => {
    tryAutoMount();
  });
})();