export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtLRD(amount) {
  const num = Number(amount || 0);
  return `L$ ${num.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function fmtUSD(amount) {
  const num = Number(amount || 0);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtKg(kg) {
  const num = Number(kg || 0);
  if (num >= 1000) {
    return `${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 2)} t`;
  }
  return `${num.toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`;
}

export function fmtDate(str) {
  if (!str) return '—';
  const iso = String(str).includes('T') ? str : String(str).replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtDateTime(str) {
  if (!str) return '—';
  const iso = String(str).includes('T') ? str : String(str).replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function statusLabel(status) {
  const map = {
    open: 'Open',
    maintenance: 'Maintenance',
    full: 'Full',
    closed: 'Closed',
    awaiting_payment: 'Awaiting Payment',
    pending_cash: 'Pending Cash',
    paid: 'Paid',
    refunded: 'Refunded',
    cancelled: 'Cancelled',
    pending: 'Pending',
    verified: 'Verified',
    processed: 'Processed',
    rejected: 'Rejected',
    active: 'Active',
    suspended: 'Suspended',
    completed: 'Completed',
    failed: 'Failed'
  };
  return map[status] || status;
}

export function payMethodLabel(method) {
  const map = {
    mtn_momo: 'MTN MoMo',
    orange_money: 'Orange Money',
    card: 'Debit / Credit Card',
    cash_station: 'Pay at Station (Cash)'
  };
  return map[method] || method || '—';
}

export function dropTypeLabel(t) {
  const map = {
    bag: 'Bagged Waste',
    wheelbarrow: 'Wheelbarrow',
    pickup: 'Pickup Truck',
    truck: 'Dump / Mini-Truck',
    other: 'Other Load'
  };
  return map[t] || t;
}

export function capColorClass(fillPct) {
  if (fillPct >= 88) return 'cap-high';
  if (fillPct >= 65) return 'cap-warn';
  return 'cap-ok';
}

export function capHex(fillPct, status) {
  if (status === 'closed' || status === 'full' || fillPct >= 92) return '#B42318';
  if (status === 'maintenance' || fillPct >= 68) return '#D98218';
  return '#137A56';
}

export function initials(name) {
  return String(name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
}

export function toast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

export function openModal({ title, bodyHtml, footHtml = '', onMount }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.hidden = false;
  root.innerHTML = `
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="btn btn-ghost btn-sm" data-modal-close aria-label="Close">✕</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
    </div>
  `;
  const close = () => closeModal();
  root.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  root.onclick = (e) => {
    if (e.target === root) close();
  };
  if (typeof onMount === 'function') onMount(root, close);
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
}

export const MONROVIA_DISTRICTS = [
  'Central Monrovia',
  'Sinkor',
  'Congo Town',
  'Paynesville',
  'Bushrod Island',
  'Mamba Point',
  'West Point',
  'New Kru Town',
  'Gardnersville',
  'Clara Town',
  'Old Road',
  'Brewerville'
];
