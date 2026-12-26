import { api } from './api.js';
import { icons } from './icons.js';
import { esc, initials, toast } from './utils.js';
import { renderLanding, renderLogin, renderRegister, renderAdminLogin } from './views-public.js';
import {
  renderCitizenDashboard, renderStationsPage, renderDumpWizard,
  renderPaymentPage, renderReceiptPage, renderHistoryPage, renderProfilePage
} from './views-citizen.js';
import {
  renderAdminOverview, renderAdminStations, renderAdminDumps,
  renderAdminPricing, renderAdminUsers
} from './views-admin.js';

const appEl = document.getElementById('app');
let currentUser = null;

function parseHash() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  return { path, query: new URLSearchParams(queryPart) };
}

function navigate(route) {
  const target = route.startsWith('#') ? route : `#${route}`;
  if (window.location.hash === target) {
    renderRoute();
  } else {
    window.location.hash = target;
  }
}

function renderShell({ title, isAdmin, activePath, navItems, onMount }) {
  appEl.innerHTML = `
    <div class="sidebar-backdrop" id="sb-backdrop"></div>
    <div class="app-shell">
      <aside class="sidebar ${isAdmin ? 'admin-sidebar' : ''}" id="sidebar">
        <div class="sidebar-brand">
          <a href="#/" class="brand brand-light">
            <span class="brand-icon"><img src="/images/mcc-logo.png" alt="Monrovia City Corporation logo" /></span>
            <span class="brand-text">
              <strong>Monrovia Clean City</strong>
              <small>${isAdmin ? 'Admin Console' : 'Citizen Portal'}</small>
            </span>
          </a>
        </div>
        <div class="sidebar-label">${isAdmin ? 'Operations' : 'Waste Services'}</div>
        <nav class="sidebar-nav">
          ${navItems.map((item) => `
            <a href="#${item.path}" class="side-link ${activePath === item.path ? 'active' : ''}">
              ${item.icon}
              <span>${esc(item.label)}</span>
            </a>
          `).join('')}
        </nav>
        <div class="sidebar-user">
          <div class="user-chip">
            <div class="avatar">${esc(initials(currentUser.full_name))}</div>
            <div class="user-chip-info">
              <strong>${esc(currentUser.full_name)}</strong>
              <span>${isAdmin ? 'Administrator' : esc(currentUser.district)}</span>
            </div>
          </div>
          <button type="button" class="side-link" id="logout-btn" style="border:none;background:transparent;width:100%;text-align:left">
            ${icons.logout}<span>Sign Out</span>
          </button>
        </div>
      </aside>
      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="btn btn-ghost btn-sm mobile-menu-btn" id="menu-toggle" aria-label="Menu">${icons.menu}</button>
            <h1 class="topbar-title">${esc(title)}</h1>
          </div>
          <div class="topbar-right">
            ${isAdmin
              ? `<a href="#/admin/stations" class="btn btn-secondary btn-sm no-print">${icons.mapPin} Stations</a>`
              : `<a href="#/dump" class="btn btn-primary btn-sm no-print">${icons.plusCircle} Dump Waste</a>`}
          </div>
        </header>
        <main class="content" id="shell-main"></main>
      </div>
    </div>
  `;

  const sb = appEl.querySelector('#sidebar');
  const bd = appEl.querySelector('#sb-backdrop');
  const toggleMenu = () => {
    sb.classList.toggle('open');
    bd.classList.toggle('open');
  };
  appEl.querySelector('#menu-toggle').addEventListener('click', toggleMenu);
  bd.addEventListener('click', toggleMenu);
  sb.querySelectorAll('a.side-link').forEach((a) => a.addEventListener('click', () => {
    sb.classList.remove('open');
    bd.classList.remove('open');
  }));

  appEl.querySelector('#logout-btn').addEventListener('click', async () => {
    try {
      await api.post('/api/auth/logout');
    } catch { /* ignore */ }
    currentUser = null;
    toast('Signed out.');
    navigate('/');
  });

  onMount(appEl.querySelector('#shell-main'));
}

const citizenNav = [
  { path: '/dashboard', label: 'Overview', icon: icons.home },
  { path: '/stations', label: 'Waste Stations', icon: icons.mapPin },
  { path: '/dump', label: 'Log Drop-Off', icon: icons.plusCircle },
  { path: '/history', label: 'My Drop-Offs', icon: icons.receipt },
  { path: '/profile', label: 'Profile Settings', icon: icons.user }
];

const adminNav = [
  { path: '/admin', label: 'Overview', icon: icons.chart },
  { path: '/admin/dumps', label: 'Dump Logs & Cash', icon: icons.receipt },
  { path: '/admin/stations', label: 'Stations Manager', icon: icons.building },
  { path: '/admin/pricing', label: 'Pricing & Rates', icon: icons.tag },
  { path: '/admin/users', label: 'Users Directory', icon: icons.users }
];

async function renderRoute() {
  const { path, query } = parseHash();
  window.scrollTo(0, 0);

  // Public routes
  if (path === '/' || path === '') {
    return renderLanding(appEl, { navigate });
  }
  if (path === '/login') {
    return renderLogin(appEl, { onAuth: (u) => { currentUser = u; }, navigate });
  }
  if (path === '/register') {
    return renderRegister(appEl, { onAuth: (u) => { currentUser = u; }, navigate });
  }
  if (path === '/admin/login') {
    return renderAdminLogin(appEl, { onAuth: (u) => { currentUser = u; }, navigate });
  }

  // Protected Admin Routes
  if (path.startsWith('/admin')) {
    if (!currentUser) return navigate('/admin/login');
    if (currentUser.role !== 'admin') {
      toast('Administrator access required.', 'error');
      return navigate('/dashboard');
    }
    if (path === '/admin') {
      return renderShell({
        title: 'Admin Command Center',
        isAdmin: true,
        activePath: '/admin',
        navItems: adminNav,
        onMount: (m) => renderAdminOverview(m)
      });
    }
    if (path === '/admin/stations') {
      return renderShell({
        title: 'Stations Manager',
        isAdmin: true,
        activePath: '/admin/stations',
        navItems: adminNav,
        onMount: (m) => renderAdminStations(m)
      });
    }
    if (path === '/admin/dumps') {
      return renderShell({
        title: 'Dump Logs & Payments',
        isAdmin: true,
        activePath: '/admin/dumps',
        navItems: adminNav,
        onMount: (m) => renderAdminDumps(m)
      });
    }
    if (path === '/admin/pricing') {
      return renderShell({
        title: 'Pricing & Tariffs',
        isAdmin: true,
        activePath: '/admin/pricing',
        navItems: adminNav,
        onMount: (m) => renderAdminPricing(m)
      });
    }
    if (path === '/admin/users') {
      return renderShell({
        title: 'Users Directory',
        isAdmin: true,
        activePath: '/admin/users',
        navItems: adminNav,
        onMount: (m) => renderAdminUsers(m, { user: currentUser })
      });
    }
    return navigate('/admin');
  }

  // Protected Citizen Routes (admin can also inspect receipts)
  if (!currentUser) {
    return navigate('/login');
  }

  const receiptMatch = path.match(/^\/receipt\/(\d+)$/);
  if (receiptMatch) {
    const isAdmin = currentUser.role === 'admin';
    return renderShell({
      title: 'Official Receipt',
      isAdmin,
      activePath: isAdmin ? '/admin/dumps' : '/history',
      navItems: isAdmin ? adminNav : citizenNav,
      onMount: (m) => renderReceiptPage(m, { dumpId: Number(receiptMatch[1]), user: currentUser })
    });
  }

  const payMatch = path.match(/^\/pay\/(\d+)$/);
  if (payMatch) {
    return renderShell({
      title: 'Payment Checkout',
      isAdmin: false,
      activePath: '/dump',
      navItems: citizenNav,
      onMount: (m) => renderPaymentPage(m, { user: currentUser, navigate, dumpId: Number(payMatch[1]) })
    });
  }

  if (path === '/dashboard') {
    return renderShell({
      title: 'Citizen Dashboard',
      isAdmin: false,
      activePath: '/dashboard',
      navItems: citizenNav,
      onMount: (m) => renderCitizenDashboard(m, { user: currentUser, navigate })
    });
  }
  if (path === '/stations') {
    return renderShell({
      title: 'Monrovia Waste Stations',
      isAdmin: false,
      activePath: '/stations',
      navItems: citizenNav,
      onMount: (m) => renderStationsPage(m, { navigate })
    });
  }
  if (path === '/dump') {
    return renderShell({
      title: 'Log Waste Drop-Off',
      isAdmin: false,
      activePath: '/dump',
      navItems: citizenNav,
      onMount: (m) => renderDumpWizard(m, { user: currentUser, navigate, query })
    });
  }
  if (path === '/history') {
    return renderShell({
      title: 'My Drop-Offs & Receipts',
      isAdmin: false,
      activePath: '/history',
      navItems: citizenNav,
      onMount: (m) => renderHistoryPage(m, { user: currentUser })
    });
  }
  if (path === '/profile') {
    return renderShell({
      title: 'Profile Settings',
      isAdmin: false,
      activePath: '/profile',
      navItems: citizenNav,
      onMount: (m) => renderProfilePage(m, {
        user: currentUser,
        onUserUpdate: (u) => { currentUser = u; renderRoute(); }
      })
    });
  }

  navigate(currentUser.role === 'admin' ? '/admin' : '/dashboard');
}

async function boot() {
  try {
    const res = await api.get('/api/auth/me');
    currentUser = res.user || null;
  } catch {
    currentUser = null;
  }
  window.addEventListener('hashchange', renderRoute);
  renderRoute();
}

boot();
