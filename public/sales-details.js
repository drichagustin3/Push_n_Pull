(function (global) {
  function toNumber(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatCurrency(amount) {
    return `$${toNumber(amount, 0).toFixed(2)}`;
  }

  function computeLineTotal(qty, unitPrice) {
    return toNumber(qty, 0) * toNumber(unitPrice, 0);
  }

  function computeTransactionTotal(lineItems = []) {
    return lineItems.reduce(
      (sum, item) => sum + computeLineTotal(item.qty ?? item.quantity, item.unitPrice ?? item.unit_price),
      0
    );
  }

  function resolvePriceForDate(product, salesDate) {
    if (!product) return 0;
    const targetTime = salesDate ? Date.parse(salesDate) : NaN;
    const history = Array.isArray(product.priceHistory)
      ? product.priceHistory
      : Array.isArray(product.price_history)
      ? product.price_history
      : [];

    if (!Number.isNaN(targetTime) && history.length > 0) {
      const sorted = [...history].sort((a, b) => {
        const aStart = Date.parse(a.effectiveDate ?? a.effective_date ?? a.startDate ?? a.start_date ?? 0);
        const bStart = Date.parse(b.effectiveDate ?? b.effective_date ?? b.startDate ?? b.start_date ?? 0);
        return bStart - aStart;
      });

      const match = sorted.find((entry) => {
        const start = Date.parse(entry.effectiveDate ?? entry.effective_date ?? entry.startDate ?? entry.start_date ?? '');
        const endRaw = entry.endDate ?? entry.end_date ?? null;
        const end = endRaw ? Date.parse(endRaw) : Infinity;
        const afterStart = Number.isNaN(start) ? true : targetTime >= start;
        const beforeEnd = Number.isNaN(end) ? true : targetTime <= end;
        return afterStart && beforeEnd;
      });

      if (match) {
        return toNumber(match.unitPrice ?? match.unit_price ?? match.price, 0);
      }
    }

    return toNumber(product.unitPrice ?? product.unit_price ?? product.price, 0);
  }

  function createSalesDetailsController({ doc = global.document, fetchFn = global.fetch, onSaleUpdated = null } = {}) {
    let currentSale = null;
    let lineItems = [];
    let products = [];

    function getEl(id) {
      return doc ? doc.getElementById(id) : null;
    }

    function setHidden(el, hidden) {
      if (!el) return;
      if (el.classList) el.classList.toggle('hidden', Boolean(hidden));
      el.hidden = Boolean(hidden);
    }

    function canDetail(rightCode) {
      const perms = global.hopePermissions;
      if (!perms || typeof perms.hasRight !== 'function') return true;
      const activeRights = typeof perms.getRights === 'function' ? perms.getRights() : [];
      if (!activeRights.length) return true;
      return perms.hasRight(rightCode);
    }

    function syncDetailPermissions() {
      const openAddBtn = getEl('openAddLineItemBtn');
      if (openAddBtn) {
        const allowedAdd = canDetail('sale_detail.add');
        setHidden(openAddBtn, !allowedAdd);
        openAddBtn.disabled = !allowedAdd;
      }
    }

    function renderLineItems() {
      const tbody = getEl('saleLineItemsBody');
      const totalEl = getEl('saleLiveTotal');
      const liveTotal = computeTransactionTotal(lineItems);

      if (totalEl) {
        totalEl.textContent = formatCurrency(liveTotal);
      }

      if (tbody) {
        tbody.innerHTML = '';
        if (!lineItems.length) {
          const tr = doc.createElement('tr');
          const td = doc.createElement('td');
          td.colSpan = 5;
          if (global.HopeUI && typeof global.HopeUI.renderEmptyState === 'function') {
            global.HopeUI.renderEmptyState(td, {
              title: 'No line items yet',
              message: 'Add products to this sale to calculate the transaction total.',
              actionLabel: canDetail('sale_detail.add') ? '+ Add Line Item' : '',
              onAction: canDetail('sale_detail.add') ? () => void openAddLineItemModal() : null,
            });
          } else {
            td.textContent = 'No line items found.';
          }
          tr.appendChild(td);
          tbody.appendChild(tr);
        } else {
          const canDeleteLine = canDetail('sale_detail.delete');
          for (const item of lineItems) {
            const qty = toNumber(item.qty ?? item.quantity, 0);
            const unitPrice = toNumber(item.unitPrice ?? item.unit_price, 0);
            const lineTotal = computeLineTotal(qty, unitPrice);
            const productName = item.productName ?? item.product_name ?? item.product ?? item.productId ?? '';

            const tr = doc.createElement('tr');
            const actionHtml = canDeleteLine
              ? `<button type="button" class="btn-link" data-sale-detail-action="delete" data-line-id="${item.id ?? ''}">Remove</button>`
              : '';
            tr.innerHTML = `
              <td>${productName}</td>
              <td>${qty}</td>
              <td>${formatCurrency(unitPrice)}</td>
              <td>${formatCurrency(lineTotal)}</td>
              <td>${actionHtml}</td>
            `;
            tbody.appendChild(tr);
          }
        }
      }

      syncDetailPermissions();

      if (currentSale) {
        currentSale.total = liveTotal;
      }

      if (typeof onSaleUpdated === 'function' && currentSale) {
        onSaleUpdated(currentSale);
      }
    }

    function renderHeader() {
      if (!currentSale) return;
      const transNo = currentSale.transNo ?? currentSale.trans_no ?? currentSale.id ?? '';
      const salesDate = currentSale.salesDate ?? currentSale.sales_date ?? '';
      const customer = currentSale.customerName ?? currentSale.customer_name ?? currentSale.customer ?? '';

      const titleEl = getEl('saleDetailsTitle');
      const metaEl = getEl('saleDetailsMeta');
      const headerSummary = getEl('saleHeaderSummary');

      if (titleEl) titleEl.textContent = `Sale #${transNo}`;
      if (metaEl) metaEl.textContent = `Sale Date: ${salesDate || 'N/A'}`;
      if (headerSummary) {
        headerSummary.innerHTML = `
          <div class="balance-card"><span>Transaction No.</span><strong>${transNo}</strong></div>
          <div class="balance-card"><span>Sale Date</span><strong>${salesDate || 'N/A'}</strong></div>
          <div class="balance-card"><span>Customer</span><strong>${customer || 'Walk-in'}</strong></div>
        `;
      }
    }

    async function openSaleDetails(sale) {
      currentSale = { ...sale };
      const transNo = currentSale.transNo ?? currentSale.trans_no ?? currentSale.id;
      lineItems = Array.isArray(sale.items)
        ? [...sale.items]
        : Array.isArray(sale.details)
        ? [...sale.details]
        : [];

      const tbody = getEl('saleLineItemsBody');
      if (tbody && global.HopeUI && typeof global.HopeUI.renderSkeleton === 'function') {
        global.HopeUI.renderSkeleton(tbody, { rows: 3, cols: 5 });
      }

      if (typeof fetchFn === 'function' && transNo) {
        try {
          const res = await fetchFn(`/api/sales/${encodeURIComponent(transNo)}/details`);
          if (res && res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              lineItems = data;
            } else if (Array.isArray(data.items)) {
              lineItems = data.items;
            } else if (Array.isArray(data.details)) {
              lineItems = data.details;
            }
          }
        } catch (_err) {
          // Keep initial items if offline or mocked without details endpoint
        }
      }

      renderHeader();
      renderLineItems();
      setHidden(getEl('saleDetailsModal'), false);
    }

    function closeSaleDetails() {
      setHidden(getEl('saleDetailsModal'), true);
    }

    function updateLineItemPriceAndPreview() {
      const selectEl = getEl('lineItemProductSelect');
      const priceEl = getEl('lineItemUnitPrice');
      const qtyEl = getEl('lineItemQty');
      const previewEl = getEl('lineItemPreviewTotal');

      const selectedId = selectEl ? selectEl.value : '';
      const product = products.find((p) => String(p.id ?? p.productId ?? p.product_id) === String(selectedId));
      const salesDate = currentSale ? (currentSale.salesDate ?? currentSale.sales_date ?? '') : '';
      const unitPrice = resolvePriceForDate(product, salesDate);

      if (priceEl) {
        priceEl.value = unitPrice.toFixed(2);
      }

      const qty = toNumber(qtyEl ? qtyEl.value : 0, 0);
      if (previewEl) {
        previewEl.textContent = formatCurrency(computeLineTotal(qty, unitPrice));
      }
    }

    async function openAddLineItemModal() {
      if (!canDetail('sale_detail.add')) {
        global.HopeUI?.toast?.('You do not have permission to add sale line items.', { type: 'warning' });
        return;
      }

      const selectEl = getEl('lineItemProductSelect');
      const qtyEl = getEl('lineItemQty');
      const errorEl = getEl('addLineItemError');
      setHidden(errorEl, true);
      if (errorEl) errorEl.textContent = '';

      if (typeof fetchFn === 'function') {
        const res = await fetchFn('/api/products');
        if (res && res.ok) {
          const data = await res.json();
          products = Array.isArray(data) ? data : (data.products || []);
        }
      }

      if (selectEl) {
        selectEl.innerHTML = '';
        for (const p of products) {
          const id = p.id ?? p.productId ?? p.product_id;
          const name = p.name ?? p.productName ?? p.product_name ?? String(id);
          const opt = doc.createElement('option');
          opt.value = String(id);
          opt.textContent = name;
          selectEl.appendChild(opt);
        }
        if (products.length > 0 && !selectEl.value) {
          selectEl.value = String(products[0].id ?? products[0].productId ?? products[0].product_id);
        }
      }

      if (qtyEl) qtyEl.value = '1';
      updateLineItemPriceAndPreview();
      setHidden(getEl('addLineItemModal'), false);
    }

    function closeAddLineItemModal() {
      setHidden(getEl('addLineItemModal'), true);
    }

    async function handleRemoveLineItem(index) {
      if (!canDetail('sale_detail.delete')) {
        global.HopeUI?.toast?.('You do not have permission to remove sale line items.', { type: 'warning' });
        return;
      }
      const item = lineItems[index];
      if (!item) return;

      const label = item.productName ?? item.product_name ?? item.productId ?? 'Line item';
      const confirmed = global.HopeUI && typeof global.HopeUI.confirmDelete === 'function'
        ? await global.HopeUI.confirmDelete({
            title: 'Remove line item',
            message: 'Remove this product line item from the sale transaction?',
            itemLabel: String(label),
            confirmText: 'Remove',
          })
        : true;

      if (!confirmed) return;

      const transNo = currentSale ? (currentSale.transNo ?? currentSale.trans_no ?? currentSale.id) : '';
      const lineId = item.id ?? item.detailId ?? item.detail_id;

      if (typeof fetchFn === 'function' && transNo && lineId) {
        try {
          await fetchFn(`/api/sales/${encodeURIComponent(transNo)}/details/${encodeURIComponent(lineId)}`, {
            method: 'DELETE',
          });
        } catch (_err) {
          // Allow optimistic UI update when offline or mocked
        }
      }

      lineItems.splice(index, 1);
      renderLineItems();
      global.HopeUI?.notifyMutation?.('delete', String(label));
    }

    async function handleAddLineItemSubmit(event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }

      if (!canDetail('sale_detail.add')) {
        global.HopeUI?.toast?.('You do not have permission to add sale line items.', { type: 'warning' });
        return false;
      }

      const selectEl = getEl('lineItemProductSelect');
      const qtyEl = getEl('lineItemQty');
      const priceEl = getEl('lineItemUnitPrice');
      const errorEl = getEl('addLineItemError');

      const productId = selectEl ? selectEl.value : '';
      const qty = Number(qtyEl ? qtyEl.value : NaN);

      if (!productId) {
        if (errorEl) {
          errorEl.textContent = 'Please select a product.';
          setHidden(errorEl, false);
        }
        return false;
      }

      if (!Number.isFinite(qty) || qty <= 0) {
        if (errorEl) {
          errorEl.textContent = 'Quantity must be greater than 0.';
          setHidden(errorEl, false);
        }
        return false;
      }

      const product = products.find((p) => String(p.id ?? p.productId ?? p.product_id) === String(productId));
      const salesDate = currentSale ? (currentSale.salesDate ?? currentSale.sales_date ?? '') : '';
      const unitPrice =
        priceEl && priceEl.value !== '' ? toNumber(priceEl.value, 0) : resolvePriceForDate(product, salesDate);
      const transNo = currentSale ? (currentSale.transNo ?? currentSale.trans_no ?? currentSale.id) : '';

      const payload = {
        productId,
        qty,
        unitPrice,
        salesDate,
      };

      const resolvedName = product ? (product.name ?? product.productName ?? product.product_name ?? productId) : productId;
      let createdItem = {
        ...payload,
        productName: resolvedName,
        lineTotal: computeLineTotal(qty, unitPrice),
      };

      if (typeof fetchFn === 'function' && transNo) {
        const res = await fetchFn(`/api/sales/${encodeURIComponent(transNo)}/details`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res && !res.ok) {
          if (errorEl) {
            errorEl.textContent = 'Failed to save line item.';
            setHidden(errorEl, false);
          }
          global.HopeUI?.toast?.('Failed to save line item.', { type: 'error' });
          return false;
        }
        if (res && typeof res.json === 'function') {
          const saved = await res.json();
          if (saved && typeof saved === 'object') {
            createdItem = { ...createdItem, ...saved };
          }
        }
      }

      lineItems.push(createdItem);
      renderLineItems();
      closeAddLineItemModal();
      global.HopeUI?.notifyMutation?.('create', String(resolvedName));
      return true;
    }

    function bindEvents() {
      const openAddBtn = getEl('openAddLineItemBtn');
      const closeDetailsBtn = getEl('closeSaleDetailsBtn');
      const closeAddBtn = getEl('closeAddLineItemBtn');
      const cancelAddBtn = getEl('cancelAddLineItemBtn');
      const addForm = getEl('addLineItemForm');
      const selectEl = getEl('lineItemProductSelect');
      const qtyEl = getEl('lineItemQty');
      const tbody = getEl('saleLineItemsBody');

      if (openAddBtn) openAddBtn.addEventListener('click', openAddLineItemModal);
      if (closeDetailsBtn) closeDetailsBtn.addEventListener('click', closeSaleDetails);
      if (closeAddBtn) closeAddBtn.addEventListener('click', closeAddLineItemModal);
      if (cancelAddBtn) cancelAddBtn.addEventListener('click', closeAddLineItemModal);
      if (addForm) addForm.addEventListener('submit', handleAddLineItemSubmit);
      if (selectEl) selectEl.addEventListener('change', updateLineItemPriceAndPreview);
      if (qtyEl) qtyEl.addEventListener('input', updateLineItemPriceAndPreview);

      if (tbody) {
        tbody.addEventListener('click', (event) => {
          const btn = event.target.closest('button[data-sale-detail-action="delete"]');
          if (!btn) return;
          const rows = Array.from(tbody.querySelectorAll('tr'));
          const rowIndex = rows.indexOf(btn.closest('tr'));
          if (rowIndex >= 0) void handleRemoveLineItem(rowIndex);
        });
      }

      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('hope:permissions-updated', syncDetailPermissions);
      }
      syncDetailPermissions();
    }

    return {
      bindEvents,
      openSaleDetails,
      closeSaleDetails,
      openAddLineItemModal,
      closeAddLineItemModal,
      handleAddLineItemSubmit,
      handleRemoveLineItem,
      updateLineItemPriceAndPreview,
      resolvePriceForDate,
      computeLineTotal,
      computeTransactionTotal,
      getState: () => ({ currentSale, lineItems, products }),
    };
  }

  global.SalesDetailsModule = {
    createSalesDetailsController,
    resolvePriceForDate,
    computeLineTotal,
    computeTransactionTotal,
  };
})(typeof window !== 'undefined' ? window : globalThis);