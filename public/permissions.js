(() => {
  const SALES_RIGHTS = Object.freeze([
    'sale.add',
    'sale.edit',
    'sale.delete',
    'sale_detail.view',
    'sale_detail.add',
    'sale_detail.edit',
    'sale_detail.delete',
  ]);

  const REPORT_RIGHTS = Object.freeze([
    'report.top_customers',
    'report.product_master',
    'report.top_products',
    'report.active_emp',
    'report.all_emp',
    'report.emp_job_history',
    'report.top_sales',
  ]);

  let rights = null, role = 'user';
  const privileged = () => ['admin', 'superadmin'].includes(role);

  function needed(target) {
    if (!target) return null;

    if (target.dataset?.requiredRight) return target.dataset.requiredRight.trim();
    if (target.dataset?.requiredRights) {
      const list = target.dataset.requiredRights.split(',').map((s) => s.trim()).filter(Boolean);
      if (list.length) return list.some((code) => rights?.has(code)) ? null : list[0];
    }
    if (target.dataset?.reportRight) return target.dataset.reportRight.trim();

    if (target.closest('#customerForm')) return 'customer.' + (document.getElementById('customerNumber')?.disabled ? 'edit' : 'add');
    if (target.closest('#productForm')) return 'product.' + (document.getElementById('productCode')?.disabled ? 'edit' : 'add');
    if (target.closest('#priceForm')) return document.getElementById('priceForm')?.dataset?.requiredRight ?? 'price.' + (document.getElementById('priceDate')?.disabled ? 'edit' : 'add');
    if (target.closest('#newSaleForm')) return 'sale.add';

    if (target.id === 'customerAdd') return 'customer.add';
    if (target.id === 'productAdd') return 'product.add';
    if (target.id === 'newSaleBtn') return 'sale.add';

    if (target.closest('[data-sale-action="edit"]')) return 'sale.edit';
    if (target.closest('[data-sale-action="delete"]')) return 'sale.delete';
    if (target.closest('[data-sale-detail-action="view"]')) return 'sale_detail.view';
    if (target.closest('[data-sale-detail-action="add"]')) return 'sale_detail.add';
    if (target.closest('[data-sale-detail-action="edit"]')) return 'sale_detail.edit';
    if (target.closest('[data-sale-detail-action="delete"]')) return 'sale_detail.delete';

    const area = target.closest('#customerRows,#productRows,#priceRows,#salesRows');
    if (!area) return null;

    const module = { customerRows: 'customer', productRows: 'product', priceRows: 'price', salesRows: 'sale' }[area.id];
    const label = target.textContent.trim();
    if (label.startsWith('Restore')) return privileged() ? null : false;
    if (label.startsWith('Edit')) return module + '.edit';
    if (label.startsWith('Delete')) return module + '.delete';
    if (label.startsWith('Details') || label.startsWith('View')) {
      return module === 'sale' ? 'sale_detail.view' : null;
    }
    if (label.startsWith('Prices')) return ['price.add', 'price.edit', 'price.delete'].some((code) => rights?.has(code)) ? null : false;
    return null;
  }

  function allowed(node) {
    const right = needed(node);
    return right === false ? false : !right || (rights && rights.has(right));
  }

  function clearEditor(id) {
    const dialog = document.getElementById(id);
    if (!dialog?.open) return;
    dialog.close();
    dialog.querySelector('form')?.reset();
    dialog.querySelector('tbody')?.replaceChildren();
  }

function prune() {
    if (!rights) return;
    const nodes = document.querySelectorAll(
      '#customerAdd,#productAdd,#newSaleBtn,#customerRows button,#productRows button,#priceRows button,#salesRows button,[data-required-right],[data-required-rights],[data-report-right]'
    );
    for (const node of nodes) {
      const canAccess = allowed(node);
      const isRestore =
        node.id === 'restore' || String(node.textContent || '').trim().startsWith('Restore');

      if (!canAccess) {
        node.hidden = true;
        node.disabled = true;
      } else if (isRestore) {
        node.hidden = !privileged();
        node.disabled = !privileged();
      } else {
        node.hidden = false;
        node.disabled = false;
      }
    }
    for (const [formId, dialogId] of [
      ['customerForm', 'customerEditor'],
      ['productForm', 'productEditor'],
      ['priceForm', 'priceHistory'],
      ['newSaleForm', 'newSaleDialog'],
    ]) {
      const form = document.getElementById(formId);
      if (form && !form.hidden && !allowed(form)) clearEditor(dialogId);
    }
  }

  window.hopePermissions = {
    SALES_RIGHTS,
    REPORT_RIGHTS,
    sync(data) {
      const payload = data && typeof data === 'object' ? data : {};
      const previous = role;
      role = payload.user?.role ?? payload.role ?? 'user';
      const codes = Array.isArray(payload.rightCodes)
        ? payload.rightCodes
        : Array.isArray(payload.rights)
        ? payload.rights
        : [];
      rights = new Set(codes);
      if (
        (['admin', 'superadmin'].includes(previous) && !privileged()) ||
        !['price.add', 'price.edit', 'price.delete'].some((code) => rights.has(code))
      ) {
        clearEditor('priceHistory');
      }
      if (!rights.has('sale.add')) clearEditor('newSaleDialog');
      prune();
    },
    hasRight(code) {
      return Boolean(rights && rights.has(code));
    },
    canViewReport(code) {
      return Boolean(rights && rights.has(code));
    },
    getPermittedReportRights() {
      return REPORT_RIGHTS.filter((code) => rights?.has(code));
    },
    getRights() {
      return rights ? Array.from(rights) : [];
    },
    getRole() {
      return role;
    },
    prune,
  };

  // Capture phase rejects stale controls before inherited form/action handlers run.
  function guard(event) {
    const target = event.type === 'submit' ? event.target : event.target.closest('button,[data-required-right],[data-report-right]');
    if (!target || rights === null || allowed(target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    prune();
    const status = document.getElementById('workspaceStatus');
    if (status) status.textContent = 'Action access has changed. Refresh your permissions or contact an administrator.';
    document.dispatchEvent(new Event('permissions:refresh'));
  }

  document.addEventListener('click', guard, true);
  document.addEventListener('submit', guard, true);
  new MutationObserver(prune).observe(document.body, { childList: true, subtree: true });
})();