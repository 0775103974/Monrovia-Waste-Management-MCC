import { api } from './api.js';
import { icons } from './icons.js';
import { renderHorizontalBars, renderTrendChart } from './charts.js';
import {
  esc, fmtLRD, fmtUSD, fmtKg, fmtDate, statusLabel, payMethodLabel,
  capColorClass, openModal, toast
} from './utils.js';

// ------------------------------------------------------------
// 1. ADMIN COMMAND OVERVIEW
// ------------------------------------------------------------
export async function renderAdminOverview(main) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  const data = await api.get('/api/admin/overview');
  const { kpis, by_station, by_category, daily_trend, stations } = data;

  main.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <div>
        <h2 style="margin:0;font-size:1.45rem;letter-spacing:-0.02em">Municipal Operations Overview</h2>
        <p style="margin:4px 0 0;color:var(--slate-500);font-size:0.9rem">Live waste intake, station capacity, and revenue across Greater Monrovia</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a href="#/admin/dumps" class="btn btn-amber btn-sm">${kpis.pending_cash_count} Pending Cash Ticket(s)</a>
        <a href="#/admin/stations" class="btn btn-primary btn-sm">${icons.building} Manage Stations</a>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><span>Total Revenue</span><span class="kpi-icon">${icons.wallet}</span></div>
        <div class="kpi-value">${fmtLRD(kpis.revenue_lrd)}</div>
        <span class="kpi-sub">${fmtUSD(kpis.revenue_usd)} USD collected</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Waste Processed</span><span class="kpi-icon blue">${icons.scale}</span></div>
        <div class="kpi-value">${fmtKg(kpis.total_kg)}</div>
        <span class="kpi-sub">${kpis.total_dumps} total drop-offs</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Active Stations</span><span class="kpi-icon">${icons.mapPin}</span></div>
        <div class="kpi-value">${kpis.open_stations} / ${kpis.total_stations}</div>
        <span class="kpi-sub">Registered citizens: ${kpis.citizens}</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Pending Cash</span><span class="kpi-icon amber">${icons.clock}</span></div>
        <div class="kpi-value">${fmtLRD(kpis.pending_cash_lrd)}</div>
        <span class="kpi-sub">${kpis.pending_cash_count} cash voucher(s) to confirm</span>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:4px">Daily Collection Revenue (LRD)</h3>
        <p class="card-subtitle" style="margin-bottom:16px">Paid municipal disposal fees across recent active days</p>
        ${renderTrendChart(daily_trend)}
      </div>
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:4px">Waste Intake by Category</h3>
        <p class="card-subtitle" style="margin-bottom:16px">Total weight logged per waste stream</p>
        ${renderHorizontalBars(by_category, { valueKey: 'total_kg', format: fmtKg })}
      </div>
    </div>

    <div class="charts-grid">
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:4px">Revenue by Waste Station</h3>
        <p class="card-subtitle" style="margin-bottom:16px">Cumulative confirmed payments per station</p>
        ${renderHorizontalBars(by_station, { valueKey: 'revenue_lrd', format: fmtLRD, defaultColor: '#0B4F3A' })}
      </div>
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:12px">Station Capacity Alerts</h3>
        <div style="display:grid;gap:11px">
          ${stations.slice().sort((a, b) => b.fill_percent - a.fill_percent).slice(0, 5).map((s) => `
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px">
                <strong>${esc(s.name)}</strong>
                <span class="badge badge-${esc(s.status)}">${s.fill_percent}% · ${esc(statusLabel(s.status))}</span>
              </div>
              <div class="cap-bar"><div class="cap-fill ${capColorClass(s.fill_percent)}" style="width:${s.fill_percent}%"></div></div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

// ------------------------------------------------------------
// 2. ADMIN STATIONS MANAGER (CRUD)
// ------------------------------------------------------------
export async function renderAdminStations(main) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;

  let stations = [];
  let categories = [];

  async function refresh() {
    const [stRes, catRes] = await Promise.all([api.get('/api/stations'), api.get('/api/categories')]);
    stations = stRes.stations;
    categories = catRes.categories;
    renderTable();
  }

  function openStationModal(existing = null) {
    const isEdit = Boolean(existing);
    const accepted = existing ? existing.accepted_categories : ['household', 'organic', 'recyclables'];
    openModal({
      title: isEdit ? `Edit ${existing.name}` : 'Add New Waste Station',
      bodyHtml: `
        <form id="station-modal-form" class="form-grid">
          <div class="form-row">
            <div class="field">
              <label>Station Code</label>
              <input name="code" type="text" value="${esc(existing?.code || '')}" ${isEdit ? 'disabled' : 'required'} placeholder="MCC-NK09" />
            </div>
            <div class="field">
              <label>Status</label>
              <select name="status">
                ${['open', 'maintenance', 'full', 'closed'].map((st) => `<option value="${st}" ${existing?.status === st ? 'selected' : ''}>${statusLabel(st)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Station Name</label>
            <input name="name" type="text" value="${esc(existing?.name || '')}" required placeholder="New Kru Town Transfer Station" />
          </div>
          <div class="form-row">
            <div class="field">
              <label>District</label>
              <input name="district" type="text" value="${esc(existing?.district || '')}" required placeholder="Bushrod Island" />
            </div>
            <div class="field">
              <label>Operating Hours</label>
              <input name="hours" type="text" value="${esc(existing?.hours || '06:00 - 18:00 (Mon-Sat)')}" required />
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>Address</label>
              <input name="address" type="text" value="${esc(existing?.address || '')}" required placeholder="Street / Landmark" />
            </div>
            <div class="field">
              <label>Phone</label>
              <input name="phone" type="text" value="${esc(existing?.phone || '')}" placeholder="+231 77 ..." />
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>Max Capacity (kg)</label>
              <input name="capacity_kg" type="number" min="100" step="100" value="${existing?.capacity_kg || 40000}" required />
            </div>
            <div class="field">
              <label>Current Load (kg)</label>
              <input name="current_load_kg" type="number" min="0" step="50" value="${existing?.current_load_kg || 0}" required />
            </div>
          </div>
          ${!isEdit ? `
            <div class="form-row">
              <div class="field"><label>Map X Position (8–92)</label><input name="map_x" type="number" min="8" max="92" value="55" /></div>
              <div class="field"><label>Map Y Position (10–90)</label><input name="map_y" type="number" min="10" max="90" value="48" /></div>
            </div>
          ` : ''}
          <div class="field">
            <label>Accepted Waste Categories</label>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:2px">
              ${categories.map((c) => `
                <label style="display:flex;align-items:center;gap:7px;font-weight:500;font-size:0.84rem;cursor:pointer">
                  <input type="checkbox" name="cat" value="${esc(c.slug)}" ${accepted.includes(c.slug) ? 'checked' : ''} style="width:auto" />
                  ${esc(c.name)}
                </label>
              `).join('')}
            </div>
          </div>
        </form>
      `,
      footHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="save-station-btn">${isEdit ? 'Save Changes' : 'Create Station'}</button>
      `,
      onMount: (root, close) => {
        root.querySelector('#save-station-btn').addEventListener('click', async () => {
          const f = root.querySelector('#station-modal-form');
          const cats = [...f.querySelectorAll('input[name="cat"]:checked')].map((i) => i.value);
          const payload = {
            name: f.name.value.trim(),
            district: f.district.value.trim(),
            address: f.address.value.trim(),
            phone: f.phone.value.trim(),
            hours: f.hours.value.trim(),
            status: f.status.value,
            capacity_kg: Number(f.capacity_kg.value),
            current_load_kg: Number(f.current_load_kg.value),
            accepted_categories: cats
          };
          try {
            if (isEdit) {
              await api.put(`/api/admin/stations/${existing.id}`, payload);
              toast('Station updated.');
            } else {
              payload.code = f.code.value.trim().toUpperCase();
              payload.map_x = Number(f.map_x.value);
              payload.map_y = Number(f.map_y.value);
              await api.post('/api/admin/stations', payload);
              toast('New waste station added.');
            }
            close();
            await refresh();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }
    });
  }

  function renderTable() {
    const slot = main.querySelector('#admin-st-table');
    slot.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Station</th>
              <th>District &amp; Hours</th>
              <th>Capacity / Fill</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${stations.map((s) => `
              <tr>
                <td><span class="td-strong">${esc(s.name)}</span><span class="td-sub">${esc(s.code)}</span></td>
                <td><span class="td-strong">${esc(s.district)}</span><span class="td-sub">${esc(s.hours)}</span></td>
                <td style="min-width:170px">
                  <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:4px" class="tabular">
                    <span>${fmtKg(s.current_load_kg)} / ${fmtKg(s.capacity_kg)}</span>
                    <strong>${s.fill_percent}%</strong>
                  </div>
                  <div class="cap-bar"><div class="cap-fill ${capColorClass(s.fill_percent)}" style="width:${s.fill_percent}%"></div></div>
                </td>
                <td><span class="badge badge-${esc(s.status)}"><span class="badge-dot"></span>${esc(statusLabel(s.status))}</span></td>
                <td style="white-space:nowrap">
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-st="${s.id}">${icons.edit} Edit</button>
                  <button type="button" class="btn btn-soft-danger btn-sm" data-del-st="${s.id}">${icons.trash}</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    slot.querySelectorAll('[data-edit-st]').forEach((b) => {
      b.addEventListener('click', () => {
        const s = stations.find((x) => x.id === Number(b.dataset.editSt));
        if (s) openStationModal(s);
      });
    });
    slot.querySelectorAll('[data-del-st]').forEach((b) => {
      b.addEventListener('click', async () => {
        const s = stations.find((x) => x.id === Number(b.dataset.delSt));
        if (!s || !confirm(`Delete "${s.name}"?`)) return;
        try {
          await api.del(`/api/admin/stations/${s.id}`);
          toast('Station deleted.');
          await refresh();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Waste Transfer Stations Management</h3>
          <p class="card-subtitle">Add new locations, adjust capacities, or change operating status</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="add-station-btn">${icons.plusCircle} Add Station</button>
      </div>
      <div id="admin-st-table"></div>
    </div>
  `;
  main.querySelector('#add-station-btn').addEventListener('click', () => openStationModal(null));
  await refresh();
}

// ------------------------------------------------------------
// 3. ADMIN DUMP LOGS & PAYMENT VERIFICATION
// ------------------------------------------------------------
export async function renderAdminDumps(main) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  let q = '';
  let status = '';

  async function load() {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (q) params.set('q', q);
    const { dumps } = await api.get(`/api/admin/dumps?${params.toString()}`);
    const slot = main.querySelector('#admin-dumps-slot');
    if (!dumps.length) {
      slot.innerHTML = `<div class="empty-state"><h4>No matching records</h4><p>Adjust your search or status filter.</p></div>`;
      return;
    }
    slot.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ref / Date</th>
              <th>Citizen</th>
              <th>Station &amp; Waste</th>
              <th>Amount / Method</th>
              <th>Payment</th>
              <th>Waste Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${dumps.map((d) => `
              <tr>
                <td><span class="td-strong tabular">${esc(d.reference_code)}</span><span class="td-sub">${fmtDate(d.created_at)}</span></td>
                <td><span class="td-strong">${esc(d.user_name)}</span><span class="td-sub">${esc(d.user_email)}</span></td>
                <td><span class="td-strong">${esc(d.station_name)}</span><span class="td-sub">${esc(d.category_name)} · ${fmtKg(d.weight_kg)}</span></td>
                <td class="tabular"><span class="td-strong">${fmtLRD(d.amount_lrd)}</span><span class="td-sub">${d.payment ? esc(payMethodLabel(d.payment.method)) : 'Unpaid'}</span></td>
                <td><span class="badge badge-${esc(d.payment_status)}"><span class="badge-dot"></span>${esc(statusLabel(d.payment_status))}</span></td>
                <td><span class="badge badge-${esc(d.verification_status)}">${esc(statusLabel(d.verification_status))}</span></td>
                <td style="white-space:nowrap;display:flex;gap:6px;flex-wrap:wrap">
                  ${d.payment_status === 'pending_cash' || d.payment_status === 'awaiting_payment'
                    ? `<button type="button" class="btn btn-primary btn-sm" data-confirm-cash="${d.id}">Confirm Cash</button>`
                    : ''}
                  ${d.payment_status === 'paid' && d.verification_status !== 'processed'
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-mark-processed="${d.id}">Mark Processed</button>`
                    : ''}
                  <a href="#/receipt/${d.id}" class="btn btn-ghost btn-sm">${icons.receipt}</a>
                  ${d.payment_status === 'paid'
                    ? `<button type="button" class="btn btn-soft-danger btn-sm" data-refund="${d.id}">Refund</button>`
                    : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    slot.querySelectorAll('[data-confirm-cash]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await api.patch(`/api/admin/dumps/${b.dataset.confirmCash}`, { action: 'confirm_cash' });
          toast('Cash payment confirmed and receipt finalized.');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    slot.querySelectorAll('[data-mark-processed]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await api.patch(`/api/admin/dumps/${b.dataset.markProcessed}`, { verification_status: 'processed' });
          toast('Drop-off marked as processed.');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    slot.querySelectorAll('[data-refund]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Issue refund for this payment?')) return;
        try {
          await api.patch(`/api/admin/dumps/${b.dataset.refund}`, { action: 'refund' });
          toast('Payment marked refunded.');
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Dump Logs &amp; Payment Verification</h3>
          <p class="card-subtitle">Confirm cash vouchers, mark waste processed, and inspect receipts</p>
        </div>
        <div class="filter-bar">
          <div class="search-input" style="min-width:210px">
            ${icons.search}
            <input id="ad-q" type="text" placeholder="Ref, citizen, station…" />
          </div>
          <select id="ad-status" class="filter-select">
            <option value="">All Payment States</option>
            <option value="pending_cash">Pending Cash</option>
            <option value="awaiting_payment">Awaiting Payment</option>
            <option value="paid">Paid</option>
            <option value="refunded">Refunded</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>
      <div id="admin-dumps-slot"></div>
    </div>
  `;

  main.querySelector('#ad-q').addEventListener('input', (e) => { q = e.target.value; load(); });
  main.querySelector('#ad-status').addEventListener('change', (e) => { status = e.target.value; load(); });
  await load();
}

// ------------------------------------------------------------
// 4. ADMIN PRICING & TARIFFS
// ------------------------------------------------------------
export async function renderAdminPricing(main) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  const { categories, exchange_rate } = await api.get('/api/categories');

  main.innerHTML = `
    <div class="card card-pad">
      <h3 style="margin:0 0 4px">Municipal Waste Pricing &amp; Tariffs</h3>
      <p style="margin:0 0 22px;color:var(--slate-500);font-size:0.88rem">Changes take effect immediately across all Monrovia Clean City station calculators.</p>
      <form id="pricing-form" class="form-grid">
        <div class="field" style="max-width:280px">
          <label for="pr-rate">USD Reference Exchange Rate (LRD per 1 USD)</label>
          <input id="pr-rate" name="exchange_rate" type="number" step="0.5" min="10" value="${exchange_rate}" required />
        </div>

        <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
          <table>
            <thead>
              <tr>
                <th>Waste Category</th>
                <th>Rate per kg (LRD)</th>
                <th>Minimum Fee (LRD)</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              ${categories.map((c) => `
                <tr data-cat-id="${c.id}">
                  <td>
                    <span style="display:inline-flex;align-items:center;gap:8px;font-weight:700">
                      <span class="rate-swatch" style="background:${esc(c.color)}"></span>
                      ${esc(c.name)}
                    </span>
                  </td>
                  <td><input type="number" step="1" min="0" name="rate_${c.id}" value="${c.rate_per_kg_lrd}" style="width:110px;padding:7px 10px;border:1px solid #CFD9D2;border-radius:6px" /></td>
                  <td><input type="number" step="10" min="0" name="min_${c.id}" value="${c.min_fee_lrd}" style="width:110px;padding:7px 10px;border:1px solid #CFD9D2;border-radius:6px" /></td>
                  <td><input type="text" name="desc_${c.id}" value="${esc(c.description)}" style="width:100%;min-width:220px;padding:7px 10px;border:1px solid #CFD9D2;border-radius:6px" /></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;justify-content:flex-end">
          <button type="submit" class="btn btn-primary btn-lg">Save Live Pricing</button>
        </div>
      </form>
    </div>
  `;

  main.querySelector('#pricing-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      exchange_rate: Number(f.exchange_rate.value),
      categories: categories.map((c) => ({
        id: c.id,
        rate_per_kg_lrd: Number(f[`rate_${c.id}`].value),
        min_fee_lrd: Number(f[`min_${c.id}`].value),
        description: f[`desc_${c.id}`].value.trim()
      }))
    };
    try {
      const res = await api.put('/api/admin/pricing', payload);
      toast(res.message);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// ------------------------------------------------------------
// 5. ADMIN USERS DIRECTORY
// ------------------------------------------------------------
export async function renderAdminUsers(main, { user: currentAdmin }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;

  async function load() {
    const { users } = await api.get('/api/admin/users');
    const slot = main.querySelector('#admin-users-slot');
    slot.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Phone / District</th>
              <th>Role</th>
              <th>Activity</th>
              <th>Total Paid</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${users.map((u) => `
              <tr>
                <td><span class="td-strong">${esc(u.full_name)}</span><span class="td-sub">${esc(u.email)}</span></td>
                <td><span class="td-strong">${esc(u.phone || '—')}</span><span class="td-sub">${esc(u.district)}</span></td>
                <td><span class="badge ${u.role === 'admin' ? 'badge-info' : 'badge-neutral'}">${u.role === 'admin' ? 'Admin' : 'Citizen'}</span></td>
                <td class="tabular"><span class="td-strong">${u.dump_count} drop-offs</span><span class="td-sub">${fmtKg(u.total_kg)}</span></td>
                <td class="tabular"><strong>${fmtLRD(u.total_spent_lrd)}</strong></td>
                <td><span class="badge badge-${esc(u.status)}"><span class="badge-dot"></span>${esc(statusLabel(u.status))}</span></td>
                <td>
                  ${u.id === currentAdmin.id
                    ? `<span style="font-size:0.78rem;color:var(--slate-400)">You</span>`
                    : `<button type="button" class="btn ${u.status === 'active' ? 'btn-soft-danger' : 'btn-secondary'} btn-sm" data-toggle-user="${u.id}" data-next="${u.status === 'active' ? 'suspended' : 'active'}">
                        ${u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>`}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    slot.querySelectorAll('[data-toggle-user]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await api.patch(`/api/admin/users/${b.dataset.toggleUser}`, { status: b.dataset.next });
          toast(`Account status updated to ${b.dataset.next}.`);
          load();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Registered Accounts Directory</h3>
          <p class="card-subtitle">Manage citizen and administrator accounts for Monrovia Clean City</p>
        </div>
      </div>
      <div id="admin-users-slot"></div>
    </div>
  `;
  await load();
}
