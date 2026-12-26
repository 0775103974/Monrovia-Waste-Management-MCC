import { api } from './api.js';
import { icons } from './icons.js';
import { renderMonroviaMap, bindMapClicks } from './map.js';
import {
  esc, fmtLRD, fmtKg, statusLabel, capColorClass, MONROVIA_DISTRICTS, toast
} from './utils.js';

function brandHtml(light = false) {
  return `
    <a href="#/" class="brand ${light ? 'brand-light' : ''}">
      <span class="brand-icon"><img src="/images/mcc-logo.png" alt="Monrovia City Corporation logo" /></span>
      <span class="brand-text">
        <strong>Monrovia Clean City</strong>
        <small>Civic Waste &amp; Sanitation</small>
      </span>
    </a>
  `;
}

export async function renderLanding(container, { navigate }) {
  container.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div><span>Loading Monrovia Clean City…</span></div>`;
  let data;
  try {
    data = await api.get('/api/public/overview');
  } catch (err) {
    container.innerHTML = `<div class="boot-screen"><span>Unable to load portal data: ${esc(err.message)}</span></div>`;
    return;
  }

  const { stats, stations, categories, exchange_rate } = data;

  container.innerHTML = `
    <header class="public-nav">
      <div class="public-nav-inner">
        ${brandHtml()}
        <nav class="nav-links" aria-label="Main navigation">
          <a href="#how-it-works" data-scroll="how-it-works">How It Works</a>
          <a href="#stations" data-scroll="stations">Waste Stations</a>
          <a href="#rates" data-scroll="rates">Fee Schedule</a>
          <a href="#/admin/login">Admin Portal</a>
        </nav>
        <div class="nav-actions">
          <a href="#/login" class="btn btn-ghost btn-sm">Sign In</a>
          <a href="#/register" class="btn btn-primary btn-sm">Create Account</a>
        </div>
      </div>
    </header>

    <section class="hero">
      <div class="hero-inner">
        <div>
          <h1>Dump responsibly. Pay transparently. Keep Monrovia clean.</h1>
          <p class="lead">
            Locate official waste transfer stations across Sinkor, Bushrod Island, Congo Town, and Paynesville.
            Log your waste drop-off, calculate exact fees in LRD or USD, pay via MTN MoMo, Orange Money, or Card, and receive instant digital receipts.
          </p>
          <div class="hero-metrics">
            <div class="hero-metric">
              <strong>${stats.open_stations} / ${stats.total_stations}</strong>
              <span>Stations open right now</span>
            </div>
            <div class="hero-metric">
              <strong>${fmtKg(stats.total_kg)}</strong>
              <span>Waste tracked &amp; processed</span>
            </div>
            <div class="hero-metric">
              <strong>${stats.citizens.toLocaleString()}</strong>
              <span>Registered citizens &amp; haulers</span>
            </div>
          </div>
        </div>
        <div class="hero-visual">
          <div class="hero-visual-head">
            <span>Live Station Network — Monrovia</span>
            <span class="badge badge-open"><span class="badge-dot"></span> ${stats.open_stations} Active</span>
          </div>
          <div id="hero-map-slot">
            ${renderMonroviaMap(stations, { dark: true })}
          </div>
          <div class="hero-map-legend">
            <span><i class="legend-dot" style="background:#137A56"></i>Open (&lt;68% full)</span>
            <span><i class="legend-dot" style="background:#D98218"></i>Busy / Maintenance</span>
            <span><i class="legend-dot" style="background:#B42318"></i>Full / Closed</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="how-it-works">
      <div class="section-head">
        <span class="section-kicker">Simple 3-Step Disposal</span>
        <h2>Built for households, market vendors, and commercial haulers</h2>
        <p>No guesswork on where to drop waste or how much to pay. Every transaction is weighed, priced at municipal rates, and issued a verifiable receipt.</p>
      </div>
      <div class="steps-grid">
        <div class="step-card">
          <div class="step-num">1</div>
          <h3>Choose a Nearby Station</h3>
          <p>Browse live fill levels, accepted waste types, and operating hours across all ${stats.total_stations} official Monrovia Clean City transfer stations.</p>
        </div>
        <div class="step-card">
          <div class="step-num">2</div>
          <h3>Log Waste Type &amp; Weight</h3>
          <p>Select Household, Organic, Recyclables, Commercial, Construction, or E-Waste. Enter weight or pick a container preset for an instant transparent fee.</p>
        </div>
        <div class="step-card">
          <div class="step-num">3</div>
          <h3>Pay &amp; Get Your Receipt</h3>
          <p>Settle securely with MTN MoMo, Orange Money, Debit/Credit Card, or reserve a Pay-at-Station cash voucher. Print or save your receipt anytime.</p>
        </div>
      </div>
    </section>

    <section class="section" id="stations" style="padding-top:12px">
      <div class="section-head" style="display:flex;justify-content:space-between;align-items:flex-end;max-width:none;flex-wrap:wrap;gap:16px">
        <div>
          <span class="section-kicker">Live Station Status</span>
          <h2>Monrovia Waste Transfer Stations</h2>
          <p>Click any station card or map pin to start logging a waste drop-off.</p>
        </div>
        <a href="#/register" class="btn btn-primary">Log a Waste Drop-Off ${icons.arrowRight}</a>
      </div>
      <div class="stations-preview-grid">
        ${stations.map((s) => `
          <article class="station-card">
            <div class="station-card-top">
              <div>
                <span class="station-code">${esc(s.code)}</span>
                <h4>${esc(s.name)}</h4>
              </div>
              <span class="badge badge-${esc(s.status)}"><span class="badge-dot"></span>${esc(statusLabel(s.status))}</span>
            </div>
            <div class="station-meta">
              <span>${icons.mapPin.replace('<svg ', '<svg style="width:13px;height:13px;vertical-align:-2px;margin-right:4px" ')}${esc(s.district)}</span>
              <span>${icons.clock.replace('<svg ', '<svg style="width:13px;height:13px;vertical-align:-2px;margin-right:4px" ')}${esc(s.hours)}</span>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.76rem;color:var(--slate-500);margin-bottom:4px">
                <span>Capacity</span><strong class="tabular">${s.fill_percent}%</strong>
              </div>
              <div class="cap-bar"><div class="cap-fill ${capColorClass(s.fill_percent)}" style="width:${s.fill_percent}%"></div></div>
            </div>
            <div class="chip-list">
              ${s.accepted_categories.slice(0, 3).map((c) => `<span class="chip">${esc(c)}</span>`).join('')}
              ${s.accepted_categories.length > 3 ? `<span class="chip">+${s.accepted_categories.length - 3}</span>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    </section>

    <section class="section" id="rates" style="padding-top:12px">
      <div class="section-head">
        <span class="section-kicker">Transparent Municipal Tariff</span>
        <h2>Current Waste Disposal Rates</h2>
        <p>Official rates in Liberian Dollars (LRD) per kilogram. USD equivalents calculated at reference rate <strong>1 USD = ${exchange_rate} LRD</strong>.</p>
      </div>
      <div class="rates-grid">
        ${categories.map((c) => `
          <div class="rate-card">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="rate-swatch" style="background:${esc(c.color)}"></span>
              <strong style="font-size:0.98rem">${esc(c.name)}</strong>
            </div>
            <div class="rate-price">${fmtLRD(c.rate_per_kg_lrd)} <small>/ kg</small></div>
            <p style="margin:0;font-size:0.84rem;color:var(--slate-600)">${esc(c.description)}</p>
            <span style="font-size:0.78rem;color:var(--slate-500);font-weight:600">Minimum charge: ${fmtLRD(c.min_fee_lrd)}</span>
          </div>
        `).join('')}
      </div>
    </section>

    <section class="section" style="padding-top:8px">
      <div class="cta-band">
        <div>
          <h2>Ready to keep your neighborhood clean?</h2>
          <p>Create your Monrovia Clean City citizen account in under a minute and manage all your waste drop-offs and digital receipts in one place.</p>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <a href="#/register" class="btn btn-amber btn-lg">Create Account</a>
          <a href="#/admin/login" class="btn btn-secondary btn-lg">Admin Login</a>
        </div>
      </div>
    </section>

    <footer class="site-footer">
      <div class="footer-inner">
        <div>
          ${brandHtml(true)}
          <p style="margin:10px 0 0;font-size:0.82rem;opacity:0.75">Sanitation Hotline: ${esc(data.hotline)} · Simulated demo payment gateway for local evaluation.</p>
        </div>
        <div class="footer-links">
          <a href="#/login">Citizen Sign In</a>
          <a href="#/register">Register</a>
          <a href="#/admin/login">Admin Login</a>
        </div>
      </div>
    </footer>
  `;

  container.querySelectorAll('[data-scroll]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(a.dataset.scroll);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    });
  });

  const mapSlot = container.querySelector('#hero-map-slot');
  if (mapSlot) {
    bindMapClicks(mapSlot, () => navigate('/register'));
  }
}

export function renderLogin(container, { onAuth, navigate }) {
  container.innerHTML = `
    <div class="auth-page">
      <aside class="auth-aside centered">
        <div class="admin-aside-center">
          <a href="#/" class="admin-brand-stack">
            <span class="admin-logo-frame">
              <img src="/images/mcc-logo.png" alt="Monrovia City Corporation logo" />
            </span>
            <span class="brand-text" style="align-items:center">
              <strong style="font-size:1.25rem;color:#fff">Monrovia Clean City</strong>
              <small style="color:rgba(255,255,255,0.68)">Civic Waste &amp; Sanitation</small>
            </span>
          </a>
          <h1>Welcome back to a cleaner Monrovia.</h1>
          <p>Sign in to log new waste drop-offs, find open transfer stations, and access your payment receipts.</p>
        </div>
        <div style="font-size:0.82rem;color:rgba(255,255,255,0.6);text-align:center">
          Monrovia Clean City · Citizen Sanitation Portal
        </div>
      </aside>
      <main class="auth-main">
        <div class="auth-box">
          <h2>Citizen Sign In</h2>
          <p class="auth-sub">Enter your account email and password to continue.</p>
          <div id="login-err" class="form-error" hidden></div>
          <form id="login-form" class="form-grid" novalidate>
            <div class="field">
              <label for="login-email">Email Address</label>
              <input id="login-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required />
            </div>
            <div class="field">
              <label for="login-password">Password</label>
              <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required />
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block" id="login-btn">Sign In</button>
          </form>

          <div class="auth-switch">
            <span>New to Monrovia Clean City? <a href="#/register">Create an account</a></span>
            <span>Are you an MCC Administrator? <a href="#/admin/login">Go to Admin Login →</a></span>
            <a href="#/" style="font-weight:500;color:var(--slate-500)">← Back to Home</a>
          </div>
        </div>
      </main>
    </div>
  `;

  const form = container.querySelector('#login-form');
  const errBox = container.querySelector('#login-err');
  const btn = container.querySelector('#login-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      const res = await api.post('/api/auth/login', {
        email: form.email.value.trim(),
        password: form.password.value,
        portal: 'user'
      });
      onAuth(res.user);
      toast(`Welcome back, ${res.user.full_name.split(' ')[0]}!`);
      navigate(res.user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

export function renderRegister(container, { onAuth, navigate }) {
  container.innerHTML = `
    <div class="auth-page">
      <aside class="auth-aside centered">
        <div class="admin-aside-center">
          <a href="#/" class="admin-brand-stack">
            <span class="admin-logo-frame">
              <img src="/images/mcc-logo.png" alt="Monrovia City Corporation logo" />
            </span>
            <span class="brand-text" style="align-items:center">
              <strong style="font-size:1.25rem;color:#fff">Monrovia Clean City</strong>
              <small style="color:rgba(255,255,255,0.68)">Civic Waste &amp; Sanitation</small>
            </span>
          </a>
          <h1>Create your Monrovia Clean City account.</h1>
          <p>Register as a citizen, landlord, market vendor, or waste hauler to access all municipal waste transfer stations.</p>
        </div>
        <div style="font-size:0.82rem;color:rgba(255,255,255,0.6);text-align:center">
          Monrovia Clean City · Montserrado County, Liberia
        </div>
      </aside>
      <main class="auth-main">
        <div class="auth-box" style="max-width:500px">
          <h2>Create Citizen Account</h2>
          <p class="auth-sub">Fill in your details below to register.</p>
          <div id="reg-err" class="form-error" hidden></div>
          <form id="reg-form" class="form-grid" novalidate>
            <div class="field">
              <label for="reg-name">Full Name</label>
              <input id="reg-name" name="full_name" type="text" placeholder="e.g. Mary Johnson" required />
            </div>
            <div class="form-row">
              <div class="field">
                <label for="reg-email">Email Address</label>
                <input id="reg-email" name="email" type="email" placeholder="mary@example.com" required />
              </div>
              <div class="field">
                <label for="reg-phone">Phone Number</label>
                <input id="reg-phone" name="phone" type="tel" placeholder="+231 77 000 0000" required />
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="reg-district">District / Community</label>
                <select id="reg-district" name="district">
                  ${MONROVIA_DISTRICTS.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="reg-currency">Preferred Currency</label>
                <select id="reg-currency" name="preferred_currency">
                  <option value="BOTH">Both (LRD &amp; USD)</option>
                  <option value="LRD">Liberian Dollar (LRD)</option>
                  <option value="USD">US Dollar (USD)</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="reg-pw">Password</label>
                <input id="reg-pw" name="password" type="password" placeholder="Min. 6 characters" required />
              </div>
              <div class="field">
                <label for="reg-pw2">Confirm Password</label>
                <input id="reg-pw2" name="confirm_password" type="password" placeholder="Repeat password" required />
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block" id="reg-btn">Create My Account</button>
          </form>

          <div class="auth-switch">
            <span>Already have an account? <a href="#/login">Sign in here</a></span>
            <span>Administrator? <a href="#/admin/login">Admin Login →</a></span>
            <a href="#/" style="font-weight:500;color:var(--slate-500)">← Back to Home</a>
          </div>
        </div>
      </main>
    </div>
  `;

  const form = container.querySelector('#reg-form');
  const errBox = container.querySelector('#reg-err');
  const btn = container.querySelector('#reg-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    if (form.password.value !== form.confirm_password.value) {
      errBox.textContent = 'Passwords do not match.';
      errBox.hidden = false;
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Creating account…';
    try {
      const res = await api.post('/api/auth/register', {
        full_name: form.full_name.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        district: form.district.value,
        preferred_currency: form.preferred_currency.value,
        password: form.password.value
      });
      onAuth(res.user);
      toast(res.message || 'Account created!');
      navigate('/dashboard');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create My Account';
    }
  });
}

export function renderAdminLogin(container, { onAuth, navigate }) {
  container.innerHTML = `
    <div class="auth-page">
      <aside class="auth-aside admin-theme">
        <div class="admin-aside-center">
          <a href="#/" class="admin-brand-stack">
            <span class="admin-logo-frame">
              <img src="/images/mcc-logo.png" alt="Monrovia City Corporation logo" />
            </span>
            <span class="brand-text" style="align-items:center">
              <strong style="font-size:1.25rem;color:#fff">Monrovia Clean City</strong>
              <small style="color:rgba(255,255,255,0.68)">Civic Waste &amp; Sanitation</small>
            </span>
          </a>
          <h1>Smart Sanitation Management Portal</h1>
          <p>Restricted access for Monrovia Clean City station supervisors, finance officers, and municipal administrators.</p>
        </div>
        <div style="font-size:0.82rem;color:rgba(255,255,255,0.55);text-align:center">
          Protected by role-based access control · All actions logged
        </div>
      </aside>
      <main class="auth-main">
        <div class="auth-box">
          <div style="display:flex;align-items:center;gap:8px;color:var(--emerald-900);font-weight:700;font-size:0.82rem;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.05em">
            ${icons.shield.replace('<svg ', '<svg style="width:16px;height:16px" ')} Administrator Access
          </div>
          <h2>Admin Sign In</h2>
          <p class="auth-sub">Sign in with your MCC administrator credentials.</p>
          <div id="admin-login-err" class="form-error" hidden></div>
          <form id="admin-login-form" class="form-grid" novalidate>
            <div class="field">
              <label for="admin-email">Administrator Email</label>
              <input id="admin-email" name="email" type="email" autocomplete="email" placeholder="admin@monroviacleancity.gov.lr" required />
            </div>
            <div class="field">
              <label for="admin-password">Password</label>
              <input id="admin-password" name="password" type="password" autocomplete="current-password" placeholder="Enter admin password" required />
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block" id="admin-login-btn">Sign In to Admin Console</button>
          </form>

          <div class="auth-switch">
            <span>Looking for the citizen portal? <a href="#/login">Citizen Sign In</a></span>
            <a href="#/" style="font-weight:500;color:var(--slate-500)">← Back to Home</a>
          </div>
        </div>
      </main>
    </div>
  `;

  const form = container.querySelector('#admin-login-form');
  const errBox = container.querySelector('#admin-login-err');
  const btn = container.querySelector('#admin-login-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Verifying credentials…';
    try {
      const res = await api.post('/api/auth/login', {
        email: form.email.value.trim(),
        password: form.password.value,
        portal: 'admin'
      });
      onAuth(res.user);
      toast('Signed in to MCC Admin Console.');
      navigate('/admin');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Admin Console';
    }
  });
}
