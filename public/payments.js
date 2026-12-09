(function (global) {
  function toNumber(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatCurrency(amount) {
    return `$${toNumber(amount, 0).toFixed(2)}`;
  }

  function calculateBalance(totalAmount, payments = []) {
    const total = toNumber(totalAmount, 0);
    const paid = payments.reduce((sum, p) => sum + toNumber(p.amount, 0), 0);
    return {
      total,
      paid,
      balance: total - paid,
    };
  }

  function createPaymentsController({ doc = global.document, fetchFn = global.fetch, onBalanceUpdated = null } = {}) {
    let activeSale = null;
    let payments = [];

    function getEl(id) {
      return doc ? doc.getElementById(id) : null;
    }

    function setHidden(el, hidden) {
      if (!el) return;
      if (el.classList) el.classList.toggle('hidden', Boolean(hidden));
      el.hidden = Boolean(hidden);
    }

    function canRecordPayment() {
      const perms = global.hopePermissions;
      if (!perms || typeof perms.hasRight !== 'function') return true;
      const activeRights = typeof perms.getRights === 'function' ? perms.getRights() : [];
      if (!activeRights.length) return true;
      return perms.hasRight('sale.edit') || perms.hasRight('sale_detail.edit') || perms.hasRight('sale.add');
    }

    function syncPaymentPermissions() {
      const openBtn = getEl('openRecordPaymentBtn');
      if (openBtn) {
        const allowed = canRecordPayment();
        setHidden(openBtn, !allowed);
        openBtn.disabled = !allowed;
      }
    }

    function renderPaymentsAndBalance() {
      const totalSale = activeSale ? toNumber(activeSale.total ?? activeSale.totalAmount ?? activeSale.amount, 0) : 0;
      const { total, paid, balance } = calculateBalance(totalSale, payments);

      const summaryEl = getEl('salePaymentSummary');
      const tbody = getEl('salePaymentsBody');

      if (summaryEl) {
        summaryEl.innerHTML = `
          <span>Total: <strong>${formatCurrency(total)}</strong></span> |
          <span>Paid: <strong>${formatCurrency(paid)}</strong></span> |
          <span>Balance: <strong id="saleDetailsBalance">${formatCurrency(balance)}</strong></span>
        `;
      }

      if (tbody) {
        tbody.innerHTML = '';
        if (!payments.length) {
          const tr = doc.createElement('tr');
          const td = doc.createElement('td');
          td.colSpan = 3;
          if (global.HopeUI && typeof global.HopeUI.renderEmptyState === 'function') {
            global.HopeUI.renderEmptyState(td, {
              title: 'No payments recorded',
              message: 'Record an official receipt payment to update the remaining balance.',
            });
          } else {
            td.textContent = 'No payments recorded.';
          }
          tr.appendChild(td);
          tbody.appendChild(tr);
        } else {
          for (const p of payments) {
            const orNo = p.ORNo ?? p.orNo ?? p.or_no ?? '';
            const payDate = p.payDate ?? p.pay_date ?? p.date ?? '';
            const amount = toNumber(p.amount, 0);

            const tr = doc.createElement('tr');
            tr.innerHTML = `
              <td>${orNo}</td>
              <td>${payDate}</td>
              <td>${formatCurrency(amount)}</td>
            `;
            tbody.appendChild(tr);
          }
        }
      }

      const modalTotalEl = getEl('paymentModalTotal');
      const modalPaidEl = getEl('paymentModalPaid');
      const modalBalanceEl = getEl('paymentModalBalance');

      if (modalTotalEl) modalTotalEl.textContent = formatCurrency(total);
      if (modalPaidEl) modalPaidEl.textContent = formatCurrency(paid);
      if (modalBalanceEl) modalBalanceEl.textContent = formatCurrency(balance);

      syncPaymentPermissions();

      if (activeSale) {
        activeSale.paidAmount = paid;
        activeSale.balance = balance;
      }

      if (typeof onBalanceUpdated === 'function') {
        onBalanceUpdated({ total, paid, balance, payments, sale: activeSale });
      }
    }

    async function loadPaymentsForSale(sale) {
      activeSale = { ...sale };
      const transNo = activeSale.transNo ?? activeSale.trans_no ?? activeSale.id;
      payments = Array.isArray(sale.payments) ? [...sale.payments] : [];

      const tbody = getEl('salePaymentsBody');
      if (tbody && global.HopeUI && typeof global.HopeUI.renderSkeleton === 'function') {
        global.HopeUI.renderSkeleton(tbody, { rows: 2, cols: 3 });
      }

      if (typeof fetchFn === 'function' && transNo) {
        try {
          const res = await fetchFn(`/api/payments?transNo=${encodeURIComponent(transNo)}`);
          if (res && res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              payments = data;
            } else if (Array.isArray(data.payments)) {
              payments = data.payments;
            }
          }
        } catch (_err) {
          // Keep seeded payments when offline or mocked without GET
        }
      }

      renderPaymentsAndBalance();
    }

    function openRecordPaymentModal(sale) {
      if (!canRecordPayment()) {
        global.HopeUI?.toast?.('You do not have permission to record payments.', { type: 'warning' });
        return;
      }
      if (sale) {
        activeSale = { ...sale };
      }
      const errorEl = getEl('recordPaymentError');
      const orEl = getEl('paymentOrNo');
      const dateEl = getEl('paymentDate');
      const amountEl = getEl('paymentAmount');

      setHidden(errorEl, true);
      if (errorEl) errorEl.textContent = '';
      if (orEl) orEl.value = '';
      if (dateEl && !dateEl.value) {
        dateEl.value = new Date().toISOString().slice(0, 10);
      }
      if (amountEl) amountEl.value = '';

      renderPaymentsAndBalance();
      setHidden(getEl('recordPaymentModal'), false);
    }

    function closeRecordPaymentModal() {
      setHidden(getEl('recordPaymentModal'), true);
    }

    async function handleRecordPaymentSubmit(event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }

      if (!canRecordPayment()) {
        global.HopeUI?.toast?.('You do not have permission to record payments.', { type: 'warning' });
        return false;
      }

      const errorEl = getEl('recordPaymentError');
      const orEl = getEl('paymentOrNo');
      const dateEl = getEl('paymentDate');
      const amountEl = getEl('paymentAmount');

      const ORNo = orEl ? String(orEl.value).trim() : '';
      const payDate = dateEl ? String(dateEl.value).trim() : '';
      const amount = Number(amountEl ? amountEl.value : NaN);

      if (!ORNo) {
        if (errorEl) {
          errorEl.textContent = 'OR No. is required.';
          setHidden(errorEl, false);
        }
        return false;
      }

      if (!payDate) {
        if (errorEl) {
          errorEl.textContent = 'Payment date is required.';
          setHidden(errorEl, false);
        }
        return false;
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        if (errorEl) {
          errorEl.textContent = 'Amount must be greater than 0.';
          setHidden(errorEl, false);
        }
        return false;
      }

      const transNo = activeSale ? (activeSale.transNo ?? activeSale.trans_no ?? activeSale.id) : '';
      const payload = {
        transNo,
        ORNo,
        payDate,
        amount,
      };

      let recorded = { ...payload };

      if (typeof fetchFn === 'function') {
        const res = await fetchFn('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res && !res.ok) {
          if (errorEl) {
            errorEl.textContent = 'Failed to record payment.';
            setHidden(errorEl, false);
          }
          global.HopeUI?.toast?.('Failed to record payment.', { type: 'error' });
          return false;
        }
        if (res && typeof res.json === 'function') {
          const saved = await res.json();
          if (saved && typeof saved === 'object') {
            recorded = { ...recorded, ...saved };
          }
        }
      }

      payments.push(recorded);
      renderPaymentsAndBalance();
      closeRecordPaymentModal();
      global.HopeUI?.notifyMutation?.('payment', `${ORNo} (${formatCurrency(amount)})`);
      return true;
    }

    function bindEvents() {
      const openBtn = getEl('openRecordPaymentBtn');
      const closeBtn = getEl('closeRecordPaymentBtn');
      const cancelBtn = getEl('cancelRecordPaymentBtn');
      const form = getEl('recordPaymentForm');

      if (openBtn) openBtn.addEventListener('click', () => openRecordPaymentModal(activeSale));
      if (closeBtn) closeBtn.addEventListener('click', closeRecordPaymentModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeRecordPaymentModal);
      if (form) form.addEventListener('submit', handleRecordPaymentSubmit);

      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('hope:permissions-updated', syncPaymentPermissions);
      }
      syncPaymentPermissions();
    }

    return {
      bindEvents,
      loadPaymentsForSale,
      openRecordPaymentModal,
      closeRecordPaymentModal,
      handleRecordPaymentSubmit,
      calculateBalance,
      getState: () => ({ activeSale, payments }),
    };
  }

  global.PaymentsModule = {
    createPaymentsController,
    calculateBalance,
  };
})(typeof window !== 'undefined' ? window : globalThis);