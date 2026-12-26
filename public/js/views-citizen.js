import { api } from './api.js';
import { icons } from './icons.js';
import { renderMonroviaMap, bindMapClicks } from './map.js';
import {
  esc, fmtLRD, fmtUSD, fmtKg, fmtDate, fmtDateTime,
  statusLabel, payMethodLabel, dropTypeLabel, capColorClass,
  MONROVIA_DISTRICTS, toast
} from './utils.js';

function displayMoney(amountLrd, amountUsd, pref = 'LRD') {
  if (pref === 'BOTH') return `${fmtLRD(amountLrd)} <span class="td-sub">${fmtUSD(amountUsd)} USD</span>`;
  return pref === 'USD' ? `${fmtUSD(amountUsd)} <span class="td-sub">${fmtLRD(amountLrd)}</span>` : `${fmtLRD(amountLrd)} <span class="td-sub">${fmtUSD(amountUsd)}</span>`;
}

// ------------------------------------------------------------
// 1. CITIZEN OVERVIEW DASHBOARD
// ------------------------------------------------------------
export async function renderCitizenDashboard(main, { user, navigate }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  const [{ summary }, { dumps }, { stations }] = await Promise.all([
    api.get('/api/dumps/summary'),
    api.get('/api/dumps'),
    api.get('/api/stations')
  ]);

  const recent = dumps.slice(0, 5);
  const openCount = stations.filter((s) => s.status === 'open').length;

  main.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px">
      <div>
        <h2 style="margin:0;font-size:1.45rem;letter-spacing:-0.02em">Welcome, ${esc(user.full_name.split(' ')[0])}</h2>
        <p style="margin:4px 0 0;color:var(--slate-500);font-size:0.92rem">District: ${esc(user.district)} · ${openCount} of ${stations.length} Monrovia stations currently open</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a href="#/stations" class="btn btn-secondary">${icons.mapPin} Find Stations</a>
        <a href="#/dump" class="btn btn-primary">${icons.plusCircle} New Waste Drop-Off</a>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><span>Total Drop-Offs</span><span class="kpi-icon">${icons.truck}</span></div>
        <div class="kpi-value">${summary.total_dumps}</div>
        <span class="kpi-sub">All logged station disposals</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Waste Disposed</span><span class="kpi-icon blue">${icons.scale}</span></div>
        <div class="kpi-value">${fmtKg(summary.total_kg)}</div>
        <span class="kpi-sub">Safely transferred &amp; tracked</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Total Paid</span><span class="kpi-icon">${icons.wallet}</span></div>
        <div class="kpi-value">${user.preferred_currency === 'USD' ? fmtUSD(summary.total_paid_usd) : fmtLRD(summary.total_paid_lrd)}</div>
        <span class="kpi-sub">${user.preferred_currency === 'USD' ? fmtLRD(summary.total_paid_lrd) : `${fmtUSD(summary.total_paid_usd)} USD`}</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>Pending Payments</span><span class="kpi-icon amber">${icons.clock}</span></div>
        <div class="kpi-value">${summary.pending_count}</div>
        <span class="kpi-sub">${fmtLRD(summary.pending_lrd)} awaiting settlement</span>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Recent Drop-Offs &amp; Receipts</h3>
          <p class="card-subtitle">Track status or settle pending payments</p>
        </div>
        <a href="#/history" class="btn btn-ghost btn-sm">View All ${icons.arrowRight}</a>
      </div>
      ${recent.length === 0 ? `
        <div class="empty-state">
          ${icons.truck}
          <h4>No drop-offs logged yet</h4>
          <p>Select a Monrovia waste station to record your first waste disposal and payment.</p>
          <a href="#/dump" class="btn btn-primary">Log First Drop-Off</a>
        </div>
      ` : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Station</th>
                <th>Category &amp; Weight</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${recent.map((d) => `
                <tr>
                  <td><span class="td-strong tabular">${esc(d.reference_code)}</span><span class="td-sub">${fmtDate(d.created_at)}</span></td>
                  <td><span class="td-strong">${esc(d.station_name)}</span><span class="td-sub">${esc(d.station_district)}</span></td>
                  <td><span class="td-strong">${esc(d.category_name)}</span><span class="td-sub tabular">${fmtKg(d.weight_kg)} · ${esc(dropTypeLabel(d.drop_type))}</span></td>
                  <td class="tabular">${displayMoney(d.amount_lrd, d.amount_usd, user.preferred_currency)}</td>
                  <td><span class="badge badge-${esc(d.payment_status)}"><span class="badge-dot"></span>${esc(statusLabel(d.payment_status))}</span></td>
                  <td>
                    ${d.payment_status === 'awaiting_payment' || d.payment_status === 'pending_cash'
                      ? `<a href="#/pay/${d.id}" class="btn btn-amber btn-sm">Pay Now</a>`
                      : d.payment_status === 'paid'
                        ? `<a href="#/receipt/${d.id}" class="btn btn-secondary btn-sm">${icons.receipt} Receipt</a>`
                        : `<span style="color:var(--slate-400);font-size:0.82rem">—</span>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

// ------------------------------------------------------------
// 2. WASTE STATIONS DIRECTORY & INTERACTIVE MAP
// ------------------------------------------------------------
export async function renderStationsPage(main, { navigate }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  const [{ stations }, { categories }] = await Promise.all([
    api.get('/api/stations'),
    api.get('/api/categories')
  ]);

  let search = '';
  let statusFilter = 'all';
  let catFilter = 'all';
  let selectedId = stations[0]?.id || null;

  function filteredStations() {
    return stations.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (catFilter !== 'all' && !s.accepted_categories.includes(catFilter)) return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${s.name} ${s.district} ${s.address} ${s.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSelectedPanel() {
    const slot = main.querySelector('#selected-station-panel');
    if (!slot) return;
    const s = stations.find((x) => x.id === selectedId);
    if (!s) {
      slot.innerHTML = `<div class="card card-pad"><p style="margin:0;color:var(--slate-500)">Select a station pin or card to inspect details.</p></div>`;
      return;
    }
    const canDump = s.status === 'open';
    slot.innerHTML = `
      <div class="card card-pad" style="display:grid;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <span class="station-code">${esc(s.code)}</span>
            <h3 style="margin:2px 0 0;font-size:1.18rem">${esc(s.name)}</h3>
          </div>
          <span class="badge badge-${esc(s.status)}"><span class="badge-dot"></span>${esc(statusLabel(s.status))}</span>
        </div>
        <div class="station-meta" style="font-size:0.87rem;gap:6px">
          <span><strong>District:</strong> ${esc(s.district)}</span>
          <span><strong>Address:</strong> ${esc(s.address)}</span>
          <span><strong>Hours:</strong> ${esc(s.hours)}</span>
          <span><strong>Phone:</strong> ${esc(s.phone || '—')}</span>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:5px">
            <span>Current Fill Level (${fmtKg(s.current_load_kg)} / ${fmtKg(s.capacity_kg)})</span>
            <strong class="tabular">${s.fill_percent}%</strong>
          </div>
          <div class="cap-bar"><div class="cap-fill ${capColorClass(s.fill_percent)}" style="width:${s.fill_percent}%"></div></div>
          <span style="font-size:0.78rem;color:var(--slate-500)">Available space: ${fmtKg(s.remaining_kg)}</span>
        </div>
        <div>
          <div style="font-size:0.78rem;font-weight:700;color:var(--slate-500);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px">Accepted Waste Categories</div>
          <div class="chip-list">
            ${s.accepted_categories.map((slug) => `<span class="chip">${esc(slug)}</span>`).join('')}
          </div>
        </div>
        <button type="button" class="btn ${canDump ? 'btn-primary' : 'btn-secondary'} btn-block" ${canDump ? '' : 'disabled'} id="dump-here-btn">
          ${canDump ? `${icons.plusCircle} Dump Waste Here` : `Station ${statusLabel(s.status)}`}
        </button>
      </div>
    `;
    const btn = slot.querySelector('#dump-here-btn');
    if (btn && canDump) {
      btn.addEventListener('click', () => navigate(`/dump?station=${s.id}`));
    }
  }

  function renderListAndMap() {
    const list = filteredStations();
    const mapSlot = main.querySelector('#stations-map-slot');
    const gridSlot = main.querySelector('#stations-list-slot');
    mapSlot.innerHTML = renderMonroviaMap(list.length ? list : stations, { selectedId });
    bindMapClicks(mapSlot, (id) => {
      selectedId = id;
      renderListAndMap();
    });

    if (!list.length) {
      gridSlot.innerHTML = `<div class="card"><div class="empty-state"><h4>No matching stations</h4><p>Try clearing your search or category filter.</p></div></div>`;
    } else {
      gridSlot.innerHTML = `
        <div class="station-list-grid">
          ${list.map((s) => `
            <article class="station-card ${s.id === selectedId ? 'selected' : ''}" data-card-id="${s.id}" style="cursor:pointer">
              <div class="station-card-top">
                <div>
                  <span class="station-code">${esc(s.code)}</span>
                  <h4>${esc(s.name)}</h4>
                </div>
                <span class="badge badge-${esc(s.status)}"><span class="badge-dot"></span>${esc(statusLabel(s.status))}</span>
              </div>
              <div class="station-meta">
                <span>${esc(s.district)} · ${esc(s.hours)}</span>
              </div>
              <div class="cap-bar"><div class="cap-fill ${capColorClass(s.fill_percent)}" style="width:${s.fill_percent}%"></div></div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:0.78rem;color:var(--slate-500)" class="tabular">${s.fill_percent}% full · ${fmtKg(s.remaining_kg)} left</span>
                ${s.status === 'open' ? `<button type="button" class="btn btn-primary btn-sm" data-quick-dump="${s.id}">Dump Here</button>` : ''}
              </div>
            </article>
          `).join('')}
        </div>
      `;
      gridSlot.querySelectorAll('[data-card-id]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('[data-quick-dump]')) return;
          selectedId = Number(card.dataset.cardId);
          renderListAndMap();
        });
      });
      gridSlot.querySelectorAll('[data-quick-dump]').forEach((btn) => {
        btn.addEventListener('click', () => navigate(`/dump?station=${btn.dataset.quickDump}`));
      });
    }
    renderSelectedPanel();
  }

  main.innerHTML = `
    <div class="card card-pad">
      <div class="filter-bar">
        <div class="search-input">
          ${icons.search}
          <input id="st-search" type="text" placeholder="Search stations by name, district, or street…" />
        </div>
        <select id="st-status" class="filter-select" aria-label="Filter by status">
          <option value="all">All Statuses</option>
          <option value="open">Open Only</option>
          <option value="maintenance">Maintenance</option>
          <option value="full">Full</option>
          <option value="closed">Closed</option>
        </select>
        <select id="st-cat" class="filter-select" aria-label="Filter by waste type">
          <option value="all">All Waste Types</option>
          ${categories.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="stations-layout">
      <div id="stations-list-slot"></div>
      <div style="display:grid;gap:16px;position:sticky;top:84px">
        <div class="card card-pad" style="padding:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:0 4px 8px;font-size:0.84rem;font-weight:700">
            <span>Monrovia Station Map</span>
            <span style="font-size:0.75rem;color:var(--slate-500);font-weight:500">Click a pin to inspect</span>
          </div>
          <div id="stations-map-slot"></div>
        </div>
        <div id="selected-station-panel"></div>
      </div>
    </div>
  `;

  main.querySelector('#st-search').addEventListener('input', (e) => { search = e.target.value; renderListAndMap(); });
  main.querySelector('#st-status').addEventListener('change', (e) => { statusFilter = e.target.value; renderListAndMap(); });
  main.querySelector('#st-cat').addEventListener('change', (e) => { catFilter = e.target.value; renderListAndMap(); });
  renderListAndMap();
}

// ------------------------------------------------------------
// 3. NEW WASTE DROP-OFF (CREATE -> THEN CHECKOUT)
// ------------------------------------------------------------
export async function renderDumpWizard(main, { user, navigate, query }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  const [{ stations }, { categories, exchange_rate }] = await Promise.all([
    api.get('/api/stations'),
    api.get('/api/categories')
  ]);

  const openStations = stations.filter((s) => s.status === 'open');
  const preStation = Number(query.get('station')) || (openStations[0]?.id || 0);

  let state = {
    station_id: openStations.some((s) => s.id === preStation) ? preStation : (openStations[0]?.id || 0),
    category_id: categories[0]?.id || 0,
    weight_kg: 15,
    drop_type: 'bag',
    vehicle_plate: '',
    notes: ''
  };

  function currentStation() {
    return stations.find((s) => s.id === Number(state.station_id));
  }
  function currentCategory() {
    return categories.find((c) => c.id === Number(state.category_id));
  }
  function calcFee() {
    const cat = currentCategory();
    if (!cat) return { raw: 0, lrd: 0, usd: 0, minApplied: false };
    const w = Math.max(0, Number(state.weight_kg) || 0);
    const raw = Math.round(w * cat.rate_per_kg_lrd);
    const lrd = Math.max(cat.min_fee_lrd, raw);
    const usd = Math.round((lrd / exchange_rate) * 100) / 100;
    return { raw, lrd, usd, minApplied: lrd > raw };
  }

  function updateCategoryOptions() {
    const st = currentStation();
    const sel = main.querySelector('#wiz-category');
    if (!sel || !st) return;
    const valid = categories.filter((c) => !st.accepted_categories.length || st.accepted_categories.includes(c.slug));
    if (!valid.some((c) => c.id === Number(state.category_id))) {
      state.category_id = valid[0]?.id || 0;
    }
    sel.innerHTML = valid.map((c) =>
      `<option value="${c.id}" ${c.id === Number(state.category_id) ? 'selected' : ''}>${esc(c.name)} (${fmtLRD(c.rate_per_kg_lrd)}/kg · min ${fmtLRD(c.min_fee_lrd)})</option>`
    ).join('');
  }

  function updateSummary() {
    const st = currentStation();
    const cat = currentCategory();
    const fee = calcFee();
    const slot = main.querySelector('#wiz-summary');
    if (!slot) return;
    slot.innerHTML = `
      <div class="summary-row"><span>Station</span><strong style="text-align:right">${esc(st ? st.name : '—')}</strong></div>
      <div class="summary-row"><span>Waste Type</span><strong>${esc(cat ? cat.name : '—')}</strong></div>
      <div class="summary-row"><span>Load / Container</span><strong>${esc(dropTypeLabel(state.drop_type))}</strong></div>
      <div class="summary-row"><span>Estimated Weight</span><strong class="tabular">${fmtKg(state.weight_kg)}</strong></div>
      <div class="summary-row"><span>Unit Rate</span><strong class="tabular">${cat ? fmtLRD(cat.rate_per_kg_lrd) + ' / kg' : '—'}</strong></div>
      ${fee.minApplied ? `<div class="summary-row" style="color:var(--amber-700)"><span>Minimum Station Fee</span><strong class="tabular">${fmtLRD(cat.min_fee_lrd)}</strong></div>` : ''}
      <div class="summary-total">
        <span>Total Due</span>
        <strong>${fmtLRD(fee.lrd)}</strong>
      </div>
      <div style="text-align:right;font-size:0.84rem;color:var(--slate-500);margin-top:4px" class="tabular">
        ≈ ${fmtUSD(fee.usd)} USD (ref. 1 USD = ${exchange_rate} LRD)
      </div>
      ${st ? `<div style="margin-top:14px;padding:10px 12px;background:var(--surface-alt);border-radius:8px;font-size:0.8rem;color:var(--slate-600)">
        Station capacity remaining: <strong class="tabular">${fmtKg(st.remaining_kg)}</strong>
      </div>` : ''}
    `;
  }

  main.innerHTML = `
    <div class="wizard-steps">
      <div class="wiz-step active"><span class="wiz-num">1</span> Log Waste Drop-Off</div>
      <div class="wiz-step"><span class="wiz-num">2</span> Payment Checkout</div>
      <div class="wiz-step"><span class="wiz-num">3</span> Official Receipt</div>
    </div>

    ${openStations.length === 0 ? `
      <div class="card card-pad"><div class="form-error">All waste stations are currently closed or full. Please check back later.</div></div>
    ` : `
      <div class="wizard-grid">
        <div class="card card-pad">
          <h3 style="margin:0 0 4px">Drop-Off Details</h3>
          <p style="margin:0 0 20px;font-size:0.88rem;color:var(--slate-500)">Select your Monrovia station, waste category, and approximate load weight.</p>
          <div id="wiz-err" class="form-error" hidden style="margin-bottom:14px"></div>
          <form id="wiz-form" class="form-grid">
            <div class="field">
              <label for="wiz-station">Waste Transfer Station</label>
              <select id="wiz-station" name="station_id" required>
                ${openStations.map((s) => `
                  <option value="${s.id}" ${s.id === Number(state.station_id) ? 'selected' : ''}>
                    ${esc(s.name)} — ${esc(s.district)} (${s.fill_percent}% full)
                  </option>
                `).join('')}
              </select>
            </div>

            <div class="field">
              <label for="wiz-category">Waste Category</label>
              <select id="wiz-category" name="category_id" required></select>
            </div>

            <div class="field">
              <label>Quick Container Presets</label>
              <div class="preset-grid">
                <button type="button" class="preset-btn selected" data-preset-type="bag" data-preset-kg="15"><strong>Household Bags</strong><span>~15 kg</span></button>
                <button type="button" class="preset-btn" data-preset-type="wheelbarrow" data-preset-kg="45"><strong>Wheelbarrow</strong><span>~45 kg</span></button>
                <button type="button" class="preset-btn" data-preset-type="pickup" data-preset-kg="250"><strong>Pickup Load</strong><span>~250 kg</span></button>
                <button type="button" class="preset-btn" data-preset-type="truck" data-preset-kg="750"><strong>Mini-Truck</strong><span>~750 kg</span></button>
              </div>
            </div>

            <div class="form-row">
              <div class="field">
                <label for="wiz-weight">Exact Weight (kg)</label>
                <input id="wiz-weight" name="weight_kg" type="number" step="0.5" min="0.5" max="25000" value="${state.weight_kg}" required />
              </div>
              <div class="field">
                <label for="wiz-type">Drop-Off Type</label>
                <select id="wiz-type" name="drop_type">
                  <option value="bag">Bagged Waste</option>
                  <option value="wheelbarrow">Wheelbarrow</option>
                  <option value="pickup">Pickup Truck</option>
                  <option value="truck">Dump / Mini-Truck</option>
                  <option value="other">Other Load</option>
                </select>
              </div>
            </div>

            <div class="form-row">
              <div class="field">
                <label for="wiz-plate">Vehicle Plate (Optional)</label>
                <input id="wiz-plate" name="vehicle_plate" type="text" placeholder="e.g. A-48219" />
              </div>
              <div class="field">
                <label for="wiz-notes">Notes (Optional)</label>
                <input id="wiz-notes" name="notes" type="text" placeholder="e.g. Market produce waste" />
              </div>
            </div>

            <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:6px">
              <a href="#/stations" class="btn btn-secondary">Cancel</a>
              <button type="submit" class="btn btn-primary btn-lg" id="wiz-submit">Continue to Payment ${icons.arrowRight}</button>
            </div>
          </form>
        </div>

        <div class="card card-pad summary-card">
          <h3 style="margin:0 0 12px;font-size:1rem">Estimated Disposal Fee</h3>
          <div id="wiz-summary"></div>
        </div>
      </div>
    `}
  `;

  if (openStations.length === 0) return;

  updateCategoryOptions();
  updateSummary();

  main.querySelector('#wiz-station').addEventListener('change', (e) => {
    state.station_id = Number(e.target.value);
    updateCategoryOptions();
    updateSummary();
  });
  main.querySelector('#wiz-category').addEventListener('change', (e) => {
    state.category_id = Number(e.target.value);
    updateSummary();
  });
  main.querySelector('#wiz-weight').addEventListener('input', (e) => {
    state.weight_kg = Number(e.target.value) || 0;
    updateSummary();
  });
  main.querySelector('#wiz-type').addEventListener('change', (e) => {
    state.drop_type = e.target.value;
    updateSummary();
  });

  main.querySelectorAll('[data-preset-kg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      main.querySelectorAll('[data-preset-kg]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      state.weight_kg = Number(btn.dataset.presetKg);
      state.drop_type = btn.dataset.presetType;
      main.querySelector('#wiz-weight').value = state.weight_kg;
      main.querySelector('#wiz-type').value = state.drop_type;
      updateSummary();
    });
  });

  const form = main.querySelector('#wiz-form');
  const errBox = main.querySelector('#wiz-err');
  const submitBtn = main.querySelector('#wiz-submit');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating drop-off…';
    try {
      const res = await api.post('/api/dumps', {
        station_id: Number(form.station_id.value),
        category_id: Number(form.category_id.value),
        weight_kg: Number(form.weight_kg.value),
        drop_type: form.drop_type.value,
        vehicle_plate: form.vehicle_plate.value.trim(),
        notes: form.notes.value.trim()
      });
      toast(`Drop-off ${res.dump.reference_code} logged. Complete payment next.`);
      navigate(`/pay/${res.dump.id}`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Continue to Payment ${icons.arrowRight}`;
    }
  });
}

// ------------------------------------------------------------
// 4. PAYMENT CHECKOUT PAGE
// ------------------------------------------------------------
export async function renderPaymentPage(main, { user, navigate, dumpId }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  let dump;
  try {
    ({ dump } = await api.get(`/api/dumps/${dumpId}`));
  } catch (err) {
    main.innerHTML = `<div class="card card-pad"><div class="form-error">${esc(err.message)}</div><a href="#/history" class="btn btn-secondary" style="margin-top:12px">Back to History</a></div>`;
    return;
  }

  if (dump.payment_status === 'paid') {
    navigate(`/receipt/${dump.id}`);
    return;
  }

  let selectedMethod = 'mtn_momo';
  let currency = user.preferred_currency === 'USD' ? 'USD' : 'LRD';

  function renderMethodFields() {
    const slot = main.querySelector('#pay-method-fields');
    if (selectedMethod === 'mtn_momo' || selectedMethod === 'orange_money') {
      const label = selectedMethod === 'mtn_momo' ? 'MTN MoMo Number (Lonestar Cell)' : 'Orange Money Liberia Number';
      const placeholder = selectedMethod === 'mtn_momo' ? '088 / 077 XXXXXXX' : '077 / 088 XXXXXXX';
      slot.innerHTML = `
        <div class="field">
          <label for="pay-phone">${label}</label>
          <input id="pay-phone" type="tel" value="${esc(user.phone || '')}" placeholder="${placeholder}" required />
          <small>Simulated prompt: no real money will be charged in this demo environment.</small>
        </div>
      `;
    } else if (selectedMethod === 'card') {
      slot.innerHTML = `
        <div class="form-grid">
          <div class="field">
            <label for="pay-card-num">Card Number (Demo)</label>
            <input id="pay-card-num" type="text" inputmode="numeric" maxlength="19" placeholder="4532 0192 8374 4242" required />
          </div>
          <div class="form-row">
            <div class="field">
              <label for="pay-card-exp">Expiry</label>
              <input id="pay-card-exp" type="text" maxlength="5" placeholder="09/29" required />
            </div>
            <div class="field">
              <label for="pay-card-cvv">CVV</label>
              <input id="pay-card-cvv" type="password" maxlength="4" placeholder="123" required />
            </div>
          </div>
          <small style="color:var(--slate-500)">Only the last 4 digits are saved for your receipt. Raw card data is never stored.</small>
        </div>
      `;
    } else {
      slot.innerHTML = `
        <div style="padding:14px 16px;background:var(--amber-50);border:1px solid #F2D6A3;border-radius:10px;font-size:0.88rem;color:var(--amber-700)">
          <strong>Pay at Station Counter:</strong> We will generate a cash voucher for <strong>${esc(dump.reference_code)}</strong>.
          Present it to the station clerk when dumping your waste; the clerk or admin will mark it Paid and issue your final receipt.
        </div>
      `;
    }
  }

  main.innerHTML = `
    <div class="wizard-steps">
      <div class="wiz-step done"><span class="wiz-num">✓</span> Log Waste Drop-Off</div>
      <div class="wiz-step active"><span class="wiz-num">2</span> Payment Checkout</div>
      <div class="wiz-step"><span class="wiz-num">3</span> Official Receipt</div>
    </div>

    <div class="wizard-grid">
      <div class="card card-pad">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:18px">
          <div>
            <h3 style="margin:0 0 4px">Choose Payment Method</h3>
            <p style="margin:0;color:var(--slate-500);font-size:0.88rem">Reference: <strong class="tabular">${esc(dump.reference_code)}</strong></p>
          </div>
          <select id="pay-currency" class="filter-select" aria-label="Currency">
            <option value="LRD" ${currency === 'LRD' ? 'selected' : ''}>Pay in LRD (${fmtLRD(dump.amount_lrd)})</option>
            <option value="USD" ${currency === 'USD' ? 'selected' : ''}>Pay in USD (${fmtUSD(dump.amount_usd)})</option>
          </select>
        </div>

        <div id="pay-err" class="form-error" hidden style="margin-bottom:14px"></div>

        <div class="pay-methods" style="margin-bottom:20px">
          <div class="pay-option selected" data-method="mtn_momo">
            <div class="pay-badge pay-mtn">MoMo</div>
            <div><strong>MTN MoMo</strong><span>Instant mobile money</span></div>
          </div>
          <div class="pay-option" data-method="orange_money">
            <div class="pay-badge pay-orange">OM</div>
            <div><strong>Orange Money</strong><span>Instant Liberia wallet</span></div>
          </div>
          <div class="pay-option" data-method="card">
            <div class="pay-badge pay-card">CARD</div>
            <div><strong>Debit / Credit Card</strong><span>Visa &amp; Mastercard</span></div>
          </div>
          <div class="pay-option" data-method="cash_station">
            <div class="pay-badge pay-cash">CASH</div>
            <div><strong>Pay at Station</strong><span>Generate cash voucher</span></div>
          </div>
        </div>

        <form id="pay-form" class="form-grid">
          <div id="pay-method-fields"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding-top:10px;flex-wrap:wrap">
            <button type="button" class="btn btn-soft-danger btn-sm" id="cancel-dump-btn">Cancel Drop-Off</button>
            <button type="submit" class="btn btn-primary btn-lg" id="pay-submit-btn">
              Pay ${currency === 'USD' ? fmtUSD(dump.amount_usd) : fmtLRD(dump.amount_lrd)} Now
            </button>
          </div>
        </form>
      </div>

      <div class="card card-pad summary-card">
        <h3 style="margin:0 0 12px;font-size:1rem">Drop-Off Summary</h3>
        <div class="summary-row"><span>Reference</span><strong class="tabular">${esc(dump.reference_code)}</strong></div>
        <div class="summary-row"><span>Station</span><strong style="text-align:right">${esc(dump.station_name)}</strong></div>
        <div class="summary-row"><span>Category</span><strong>${esc(dump.category_name)}</strong></div>
        <div class="summary-row"><span>Weight</span><strong class="tabular">${fmtKg(dump.weight_kg)}</strong></div>
        <div class="summary-row"><span>Rate</span><strong class="tabular">${fmtLRD(dump.rate_per_kg_lrd)} / kg</strong></div>
        <div class="summary-total">
          <span>Amount Due</span>
          <strong>${fmtLRD(dump.amount_lrd)}</strong>
        </div>
        <div style="text-align:right;font-size:0.84rem;color:var(--slate-500);margin-top:4px" class="tabular">
          ≈ ${fmtUSD(dump.amount_usd)} USD
        </div>
      </div>
    </div>
  `;

  function updatePayButton() {
    const btn = main.querySelector('#pay-submit-btn');
    if (selectedMethod === 'cash_station') {
      btn.textContent = 'Generate Cash Voucher';
      btn.className = 'btn btn-amber btn-lg';
    } else {
      const amt = currency === 'USD' ? fmtUSD(dump.amount_usd) : fmtLRD(dump.amount_lrd);
      btn.textContent = `Pay ${amt} Now`;
      btn.className = 'btn btn-primary btn-lg';
    }
  }

  renderMethodFields();
  updatePayButton();

  main.querySelector('#pay-currency').addEventListener('change', (e) => {
    currency = e.target.value;
    updatePayButton();
  });

  main.querySelectorAll('.pay-option').forEach((opt) => {
    opt.addEventListener('click', () => {
      main.querySelectorAll('.pay-option').forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      selectedMethod = opt.dataset.method;
      renderMethodFields();
      updatePayButton();
    });
  });

  main.querySelector('#cancel-dump-btn').addEventListener('click', async () => {
    if (!confirm('Cancel this waste drop-off?')) return;
    try {
      await api.post(`/api/dumps/${dump.id}/cancel`);
      toast('Drop-off cancelled.');
      navigate('/history');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  main.querySelector('#pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = main.querySelector('#pay-err');
    const btn = main.querySelector('#pay-submit-btn');
    errBox.hidden = true;

    const payload = { method: selectedMethod, currency };
    if (selectedMethod === 'mtn_momo' || selectedMethod === 'orange_money') {
      payload.phone = main.querySelector('#pay-phone').value.trim();
    } else if (selectedMethod === 'card') {
      const rawCard = main.querySelector('#pay-card-num').value.replace(/\D/g, '');
      if (rawCard.length < 12) {
        errBox.textContent = 'Please enter a valid demo card number (at least 12 digits).';
        errBox.hidden = false;
        return;
      }
      payload.card_last4 = rawCard.slice(-4);
    }

    btn.disabled = true;
    btn.textContent = 'Processing payment…';
    try {
      const res = await api.post(`/api/dumps/${dump.id}/pay`, payload);
      toast(res.message);
      navigate(`/receipt/${dump.id}`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
      btn.disabled = false;
      updatePayButton();
    }
  });
}

// ------------------------------------------------------------
// 5. OFFICIAL RECEIPT VIEW (PRINTABLE)
// ------------------------------------------------------------
export async function renderReceiptPage(main, { dumpId, user }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  let dump;
  try {
    ({ dump } = await api.get(`/api/dumps/${dumpId}`));
  } catch (err) {
    main.innerHTML = `<div class="card card-pad"><div class="form-error">${esc(err.message)}</div></div>`;
    return;
  }

  const p = dump.payment;
  const isPaid = dump.payment_status === 'paid';

  main.innerHTML = `
    <div class="no-print" style="display:flex;justify-content:space-between;align-items:center;max-width:600px;margin:0 auto;width:100%;gap:12px;flex-wrap:wrap">
      <a href="${user.role === 'admin' ? '#/admin/dumps' : '#/history'}" class="btn btn-secondary btn-sm">${icons.arrowLeft} Back</a>
      <div style="display:flex;gap:8px">
        ${!isPaid && dump.payment_status !== 'cancelled' && user.role !== 'admin' ? `<a href="#/pay/${dump.id}" class="btn btn-amber btn-sm">Pay Digitally</a>` : ''}
        <button type="button" class="btn btn-primary btn-sm" id="print-receipt-btn">${icons.printer} Print / Save PDF</button>
      </div>
    </div>

    <div class="receipt-sheet">
      <div class="receipt-head">
        <div>
          <div style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.08em;opacity:0.78;font-weight:700">Monrovia Clean City · Official Sanitation Receipt</div>
          <h2 style="margin:6px 0 4px;font-size:1.45rem;letter-spacing:-0.02em">${isPaid ? 'Payment Confirmed' : 'Cash Voucher Ticket'}</h2>
          <div style="font-size:0.86rem;opacity:0.85" class="tabular">${p ? esc(p.receipt_number) : esc(dump.reference_code)}</div>
        </div>
        <span class="badge badge-${esc(dump.payment_status)}" style="font-size:0.82rem;padding:6px 14px">
          <span class="badge-dot"></span>${esc(statusLabel(dump.payment_status))}
        </span>
      </div>

      <div class="receipt-body">
        <div class="receipt-grid">
          <div class="receipt-field"><span>Drop-Off Reference</span><strong class="tabular">${esc(dump.reference_code)}</strong></div>
          <div class="receipt-field"><span>Date &amp; Time</span><strong>${fmtDateTime(p ? p.paid_at : dump.created_at)}</strong></div>
          <div class="receipt-field"><span>Citizen / Account</span><strong>${esc(dump.user_name || user.full_name)}</strong></div>
          <div class="receipt-field"><span>Payment Method</span><strong>${p ? esc(payMethodLabel(p.method)) : 'Unpaid'}</strong></div>
          <div class="receipt-field"><span>Waste Station</span><strong>${esc(dump.station_name)}</strong></div>
          <div class="receipt-field"><span>Station Code</span><strong>${esc(dump.station_code)} (${esc(dump.station_district)})</strong></div>
          <div class="receipt-field"><span>Waste Category</span><strong>${esc(dump.category_name)}</strong></div>
          <div class="receipt-field"><span>Weight / Load</span><strong class="tabular">${fmtKg(dump.weight_kg)} · ${esc(dropTypeLabel(dump.drop_type))}</strong></div>
          ${dump.vehicle_plate ? `<div class="receipt-field"><span>Vehicle Plate</span><strong>${esc(dump.vehicle_plate)}</strong></div>` : ''}
          ${p ? `<div class="receipt-field"><span>Transaction Ref</span><strong class="tabular">${esc(p.provider_ref)}</strong></div>` : ''}
        </div>

        <div class="receipt-total-box">
          <div>
            <div style="font-size:0.78rem;text-transform:uppercase;letter-spacing:0.06em;font-weight:700;color:var(--emerald-800)">Total ${isPaid ? 'Paid' : 'Due at Station'}</div>
            <div style="font-size:0.82rem;color:var(--slate-600)" class="tabular">${fmtUSD(dump.amount_usd)} USD (Rate: 1 USD = ${dump.exchange_rate} LRD)</div>
          </div>
          <strong>${fmtLRD(dump.amount_lrd)}</strong>
        </div>

        ${!isPaid && dump.payment_status === 'pending_cash' ? `
          <div style="padding:12px 14px;background:var(--amber-50);border:1px solid #F2D6A3;border-radius:8px;font-size:0.84rem;color:var(--amber-700)">
            Present reference <strong>${esc(dump.reference_code)}</strong> at <strong>${esc(dump.station_name)}</strong> to complete your cash payment.
          </div>
        ` : ''}

        <div class="receipt-stamp">
          <div>
            <strong>Verified Digital Record</strong><br/>
            <span>Monrovia Clean City Municipal Waste Portal (Demo)</span>
          </div>
          <svg width="56" height="56" viewBox="0 0 28 28" aria-hidden="true" style="border:1px solid var(--border);border-radius:6px;padding:3px;background:#fff">
            <rect x="2" y="2" width="8" height="8" fill="#0B4F3A"/><rect x="4" y="4" width="4" height="4" fill="#fff"/>
            <rect x="18" y="2" width="8" height="8" fill="#0B4F3A"/><rect x="20" y="4" width="4" height="4" fill="#fff"/>
            <rect x="2" y="18" width="8" height="8" fill="#0B4F3A"/><rect x="4" y="20" width="4" height="4" fill="#fff"/>
            <rect x="12" y="4" width="4" height="2" fill="#0B4F3A"/><rect x="12" y="10" width="6" height="4" fill="#0B4F3A"/>
            <rect x="12" y="18" width="4" height="4" fill="#0B4F3A"/><rect x="18" y="16" width="8" height="2" fill="#0B4F3A"/>
            <rect x="20" y="20" width="6" height="6" fill="#0B4F3A"/>
          </svg>
        </div>
      </div>
    </div>
  `;

  main.querySelector('#print-receipt-btn').addEventListener('click', () => window.print());
}

// ------------------------------------------------------------
// 6. MY DROP-OFFS & RECEIPTS HISTORY
// ------------------------------------------------------------
export async function renderHistoryPage(main, { user }) {
  main.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div></div>`;
  let filter = '';

  async function load() {
    const { dumps } = await api.get(`/api/dumps${filter ? `?status=${filter}` : ''}`);
    const body = main.querySelector('#hist-table-slot');
    if (!dumps.length) {
      body.innerHTML = `
        <div class="empty-state">
          ${icons.receipt}
          <h4>No records found</h4>
          <p>Try a different filter or log a new waste drop-off.</p>
          <a href="#/dump" class="btn btn-primary btn-sm">New Drop-Off</a>
        </div>
      `;
      return;
    }
    body.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Station</th>
              <th>Waste &amp; Weight</th>
              <th>Amount</th>
              <th>Payment</th>
              <th>Verification</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${dumps.map((d) => `
              <tr>
                <td><span class="td-strong tabular">${esc(d.reference_code)}</span><span class="td-sub">${fmtDate(d.created_at)}</span></td>
                <td><span class="td-strong">${esc(d.station_name)}</span><span class="td-sub">${esc(d.station_district)}</span></td>
                <td><span class="td-strong">${esc(d.category_name)}</span><span class="td-sub tabular">${fmtKg(d.weight_kg)}</span></td>
                <td class="tabular">${displayMoney(d.amount_lrd, d.amount_usd, user.preferred_currency)}</td>
                <td><span class="badge badge-${esc(d.payment_status)}"><span class="badge-dot"></span>${esc(statusLabel(d.payment_status))}</span></td>
                <td><span class="badge badge-${esc(d.verification_status)}">${esc(statusLabel(d.verification_status))}</span></td>
                <td style="white-space:nowrap">
                  ${d.payment_status === 'awaiting_payment' || d.payment_status === 'pending_cash'
                    ? `<a href="#/pay/${d.id}" class="btn btn-amber btn-sm">Pay</a>`
                    : ''}
                  ${d.payment_status === 'paid' || d.payment_status === 'pending_cash'
                    ? `<a href="#/receipt/${d.id}" class="btn btn-secondary btn-sm">${d.payment_status === 'paid' ? 'Receipt' : 'Voucher'}</a>`
                    : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">My Drop-Offs &amp; Payment Receipts</h3>
          <p class="card-subtitle">Complete history of waste disposals logged on your account</p>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <select id="hist-filter" class="filter-select" aria-label="Filter by payment status">
            <option value="">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="pending_cash">Pending Cash</option>
            <option value="awaiting_payment">Awaiting Payment</option>
            <option value="cancelled">Cancelled</option>
            <option value="refunded">Refunded</option>
          </select>
          <a href="#/dump" class="btn btn-primary btn-sm">${icons.plusCircle} New Drop-Off</a>
        </div>
      </div>
      <div id="hist-table-slot"></div>
    </div>
  `;

  main.querySelector('#hist-filter').addEventListener('change', (e) => {
    filter = e.target.value;
    load();
  });
  await load();
}

// ------------------------------------------------------------
// 7. PROFILE & PASSWORD SETTINGS
// ------------------------------------------------------------
export function renderProfilePage(main, { user, onUserUpdate }) {
  main.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px;align-items:start">
      <div class="card card-pad">
        <h3 style="margin:0 0 4px">Account Profile</h3>
        <p style="margin:0 0 20px;font-size:0.86rem;color:var(--slate-500)">Update your contact details and preferred currency.</p>
        <form id="prof-form" class="form-grid">
          <div class="field">
            <label>Full Name</label>
            <input name="full_name" type="text" value="${esc(user.full_name)}" required />
          </div>
          <div class="field">
            <label>Email Address</label>
            <input type="email" value="${esc(user.email)}" disabled />
          </div>
          <div class="form-row">
            <div class="field">
              <label>Phone Number</label>
              <input name="phone" type="tel" value="${esc(user.phone)}" />
            </div>
            <div class="field">
              <label>District</label>
              <select name="district">
                ${MONROVIA_DISTRICTS.map((d) => `<option value="${esc(d)}" ${d === user.district ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Preferred Currency Display</label>
            <select name="preferred_currency">
              <option value="BOTH" ${user.preferred_currency === 'BOTH' ? 'selected' : ''}>Both (LRD &amp; USD)</option>
              <option value="LRD" ${user.preferred_currency === 'LRD' ? 'selected' : ''}>Liberian Dollar (LRD)</option>
              <option value="USD" ${user.preferred_currency === 'USD' ? 'selected' : ''}>US Dollar (USD)</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </form>
      </div>

      <div class="card card-pad">
        <h3 style="margin:0 0 4px">Change Password</h3>
        <p style="margin:0 0 20px;font-size:0.86rem;color:var(--slate-500)">Keep your Monrovia Clean City account secure.</p>
        <form id="pw-form" class="form-grid">
          <div class="field">
            <label>Current Password</label>
            <input name="current_password" type="password" required />
          </div>
          <div class="field">
            <label>New Password</label>
            <input name="new_password" type="password" minlength="6" required />
          </div>
          <div class="field">
            <label>Confirm New Password</label>
            <input name="confirm_password" type="password" minlength="6" required />
          </div>
          <button type="submit" class="btn btn-secondary">Update Password</button>
        </form>
      </div>
    </div>
  `;

  main.querySelector('#prof-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const res = await api.put('/api/profile', {
        full_name: f.full_name.value.trim(),
        phone: f.phone.value.trim(),
        district: f.district.value,
        preferred_currency: f.preferred_currency.value
      });
      onUserUpdate(res.user);
      toast(res.message);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  main.querySelector('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.new_password.value !== f.confirm_password.value) {
      return toast('New passwords do not match.', 'error');
    }
    try {
      const res = await api.put('/api/profile/password', {
        current_password: f.current_password.value,
        new_password: f.new_password.value
      });
      f.reset();
      toast(res.message);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}
