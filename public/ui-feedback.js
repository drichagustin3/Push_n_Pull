(() => {
  const MUTATION_LABELS = Object.freeze({
    create: 'Record created',
    edit: 'Changes saved',
    delete: 'Record removed',
    restore: 'Record restored',
    payment: 'Payment recorded',
  });

  function ensureToastRegion() {
    if (!document.body) return null;
    let region = document.getElementById('hopeToastRegion');
    if (!region) {
      region = document.createElement('div');
      region.id = 'hopeToastRegion';
      region.className = 'hope-toast-region';
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'false');
      document.body.append(region);
    }
    return region;
  }

  function toast(message, { type = 'success', duration = 3200 } = {}) {
    const region = ensureToastRegion();
    if (!region || !message) return null;

    const item = document.createElement('div');
    item.className = `hope-toast hope-toast--${type}`;
    item.setAttribute('role', 'status');

    const text = document.createElement('span');
    text.textContent = String(message);
    item.append(text);
    region.append(item);

    if (duration > 0) {
      setTimeout(() => {
        item.remove();
      }, duration);
    }
    return item;
  }

  function notifyMutation(action, detail = '') {
    const base = MUTATION_LABELS[action] || 'Action completed';
    const text = detail ? `${base}: ${detail}` : base;
    const type = action === 'delete' ? 'warning' : 'success';
    return toast(text, { type });
  }

  function renderSkeleton(container, { rows = 4, cols = 4 } = {}) {
    if (!container) return;
    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'hope-skeleton-wrap';
    wrap.style.setProperty('--hope-skel-cols', String(cols));
    wrap.setAttribute('aria-busy', 'true');

    for (let r = 0; r < rows; r += 1) {
      const row = document.createElement('div');
      row.className = 'hope-skeleton-row';
      for (let c = 0; c < cols; c += 1) {
        const cell = document.createElement('div');
        cell.className = 'hope-skeleton-cell';
        row.append(cell);
      }
      wrap.append(row);
    }
    container.append(wrap);
  }

  function renderEmptyState(container, {
    title = 'No records found',
    message = 'Try adjusting your filters or adding a new record.',
    actionLabel = '',
    onAction = null,
  } = {}) {
    if (!container) return;
    container.replaceChildren();

    const card = document.createElement('div');
    card.className = 'hope-empty-card';

    const heading = document.createElement('h3');
    heading.textContent = title;

    const desc = document.createElement('p');
    desc.textContent = message;

    card.append(heading, desc);

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hope-empty-action';
      btn.textContent = actionLabel;
      btn.addEventListener('click', onAction);
      card.append(btn);
    }

    container.append(card);
  }

  function ensureConfirmDialog() {
    if (!document.body) return null;
    let dialog = document.getElementById('hopeConfirmDeleteDialog');
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.id = 'hopeConfirmDeleteDialog';
    dialog.className = 'hope-confirm-dialog';

    const title = document.createElement('h2');
    title.id = 'hopeConfirmDeleteTitle';

    const body = document.createElement('p');
    body.id = 'hopeConfirmDeleteBody';

    const actions = document.createElement('div');
    actions.className = 'hope-confirm-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.id = 'hopeConfirmDeleteCancel';
    cancelBtn.className = 'hope-btn-cancel';
    cancelBtn.textContent = 'Cancel';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.id = 'hopeConfirmDeleteOk';
    confirmBtn.className = 'hope-btn-danger';
    confirmBtn.textContent = 'Confirm Delete';

    actions.append(cancelBtn, confirmBtn);
    dialog.append(title, body, actions);
    document.body.append(dialog);
    return dialog;
  }

  function confirmDelete({
    title = 'Confirm soft delete',
    message = 'This record will be marked inactive and can be restored later by an administrator.',
    itemLabel = '',
    confirmText = 'Delete',
    cancelText = 'Cancel',
  } = {}) {
    return new Promise((resolve) => {
      const dialog = ensureConfirmDialog();
      if (!dialog || typeof dialog.showModal !== 'function') {
        resolve(window.confirm(itemLabel ? `${message}\n\nTarget: ${itemLabel}` : message));
        return;
      }

      const titleEl = document.getElementById('hopeConfirmDeleteTitle');
      const bodyEl = document.getElementById('hopeConfirmDeleteBody');
      const cancelBtn = document.getElementById('hopeConfirmDeleteCancel');
      const confirmBtn = document.getElementById('hopeConfirmDeleteOk');

      titleEl.textContent = title;
      bodyEl.textContent = itemLabel ? `${message} (${itemLabel})` : message;
      cancelBtn.textContent = cancelText;
      confirmBtn.textContent = confirmText;

      let settled = false;
      function finish(result) {
        if (settled) return;
        settled = true;
        cancelBtn.removeEventListener('click', onCancel);
        confirmBtn.removeEventListener('click', onConfirm);
        dialog.removeEventListener('cancel', onDialogCancel);
        if (dialog.open) dialog.close();
        resolve(result);
      }

      function onCancel() { finish(false); }
      function onConfirm() { finish(true); }
      function onDialogCancel(e) { e.preventDefault(); finish(false); }

      cancelBtn.addEventListener('click', onCancel);
      confirmBtn.addEventListener('click', onConfirm);
      dialog.addEventListener('cancel', onDialogCancel);
      dialog.showModal();
    });
  }

  window.HopeUI = {
    toast,
    notifyMutation,
    renderSkeleton,
    renderEmptyState,
    confirmDelete,
  };
})();
