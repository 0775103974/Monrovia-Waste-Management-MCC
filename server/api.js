'use strict';

const crypto = require('node:crypto');
const { db, hashPassword } = require('./db');
const {
  verifyPassword,
  createSession,
  setSessionCookie,
  destroySession,
  sanitizeUser,
  getAuthenticatedUser
} = require('./auth');

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    const limit = 1024 * 1024; // 1 MB
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function formatStation(row) {
  let accepted = [];
  try {
    accepted = JSON.parse(row.accepted_categories || '[]');
  } catch {
    accepted = [];
  }
  const fillPct = row.capacity_kg > 0 ? Math.min(100, Math.round((row.current_load_kg / row.capacity_kg) * 100)) : 0;
  return {
    ...row,
    accepted_categories: accepted,
    fill_percent: fillPct,
    remaining_kg: Math.max(0, Math.round(row.capacity_kg - row.current_load_kg))
  };
}

function generateReference(prefix) {
  const yr = new Date().getFullYear();
  const rnd = crypto.randomInt(1000, 9999);
  const ts = String(Date.now()).slice(-3);
  return `${prefix}-${yr}-${rnd}${ts}`;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function requireAuth(req, res) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
    return null;
  }
  return user;
}

function requireAdmin(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    sendJson(res, 403, { error: 'Administrator privileges required.' });
    return null;
  }
  return user;
}

function enrichDump(row) {
  const payment = db.prepare(`
    SELECT id, receipt_number, method, account_ref, amount_lrd, amount_usd,
           currency_paid, status, provider_ref, confirmed_by, paid_at
    FROM payments
    WHERE dump_id = ?
    ORDER BY id DESC LIMIT 1
  `).get(row.id);
  return { ...row, payment: payment || null };
}

async function handleApi(req, res, url) {
  const method = req.method.toUpperCase();
  const pathname = url.pathname;

  try {
    // -----------------------------------------
    // PUBLIC CONFIG & STATS
    // -----------------------------------------
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, app: 'Monrovia Clean City' });
    }

    if (pathname === '/api/public/overview' && method === 'GET') {
      const stations = db.prepare('SELECT * FROM stations ORDER BY name ASC').all().map(formatStation);
      const categories = db.prepare('SELECT * FROM waste_categories WHERE active = 1 ORDER BY id ASC').all();
      const totals = db.prepare(`
        SELECT
          COUNT(*) AS total_dumps,
          COALESCE(SUM(weight_kg), 0) AS total_kg,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_lrd ELSE 0 END), 0) AS total_paid_lrd
        FROM dumps
        WHERE payment_status != 'cancelled'
      `).get();
      const citizenCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'user'").get().count;
      return sendJson(res, 200, {
        exchange_rate: Number(getSetting('usd_exchange_rate', '190')),
        city_name: getSetting('city_name', 'Monrovia Clean City'),
        hotline: getSetting('hotline', '+231 77 000 4200'),
        stats: {
          open_stations: stations.filter((s) => s.status === 'open').length,
          total_stations: stations.length,
          total_dumps: totals.total_dumps,
          total_kg: Math.round(totals.total_kg),
          citizens: citizenCount
        },
        stations,
        categories
      });
    }

    if (pathname === '/api/stations' && method === 'GET') {
      const stations = db.prepare('SELECT * FROM stations ORDER BY id ASC').all().map(formatStation);
      return sendJson(res, 200, { stations });
    }

    if (pathname === '/api/categories' && method === 'GET') {
      const categories = db.prepare('SELECT * FROM waste_categories WHERE active = 1 ORDER BY id ASC').all();
      return sendJson(res, 200, {
        categories,
        exchange_rate: Number(getSetting('usd_exchange_rate', '190'))
      });
    }

    // -----------------------------------------
    // AUTHENTICATION
    // -----------------------------------------
    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthenticatedUser(req);
      return sendJson(res, 200, { user });
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody(req);
      const fullName = String(body.full_name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const district = String(body.district || 'Central Monrovia').trim();
      const password = String(body.password || '');
      const currency = ['LRD', 'USD', 'BOTH'].includes(body.preferred_currency) ? body.preferred_currency : 'LRD';

      if (fullName.length < 2) {
        return sendJson(res, 400, { error: 'Please enter your full name (at least 2 characters).' });
      }
      if (!isValidEmail(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      if (phone.length < 7) {
        return sendJson(res, 400, { error: 'Please enter a valid Liberia phone number.' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        return sendJson(res, 409, { error: 'An account with this email already exists. Please sign in.' });
      }

      const pwHash = hashPassword(password);
      const result = db.prepare(`
        INSERT INTO users (full_name, email, phone, district, role, preferred_currency, password_hash)
        VALUES (?, ?, ?, ?, 'user', ?, ?)
      `).run(fullName, email, phone, district, currency, pwHash);

      const userId = Number(result.lastInsertRowid);
      const { token } = createSession(userId);
      setSessionCookie(res, token);

      const user = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      return sendJson(res, 201, { user, message: 'Account created successfully! Welcome to Monrovia Clean City.' });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const portal = body.portal === 'admin' ? 'admin' : 'user';

      if (!email || !password) {
        return sendJson(res, 400, { error: 'Email and password are required.' });
      }

      const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }

      if (row.status !== 'active') {
        return sendJson(res, 403, { error: 'This account has been suspended. Please contact MCC support.' });
      }

      if (portal === 'admin' && row.role !== 'admin') {
        return sendJson(res, 403, {
          error: 'Access denied. This portal is restricted to Monrovia Clean City administrators.'
        });
      }

      const { token } = createSession(row.id);
      setSessionCookie(res, token);

      return sendJson(res, 200, { user: sanitizeUser(row) });
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      destroySession(req, res);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/profile' && method === 'PUT') {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);

      const fullName = String(body.full_name ?? user.full_name).trim();
      const phone = String(body.phone ?? user.phone).trim();
      const district = String(body.district ?? user.district).trim();
      const preferredCurrency = ['LRD', 'USD', 'BOTH'].includes(body.preferred_currency) ? body.preferred_currency : 'LRD';

      if (fullName.length < 2) {
        return sendJson(res, 400, { error: 'Full name must be at least 2 characters.' });
      }

      db.prepare(`
        UPDATE users SET full_name = ?, phone = ?, district = ?, preferred_currency = ?
        WHERE id = ?
      `).run(fullName, phone, district, preferredCurrency, user.id);

      const updated = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id));
      return sendJson(res, 200, { user: updated, message: 'Profile updated.' });
    }

    if (pathname === '/api/profile/password' && method === 'PUT') {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);
      const currentPassword = String(body.current_password || '');
      const newPassword = String(body.new_password || '');

      if (newPassword.length < 6) {
        return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
      }

      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!verifyPassword(currentPassword, row.password_hash)) {
        return sendJson(res, 400, { error: 'Current password is incorrect.' });
      }

      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
      return sendJson(res, 200, { ok: true, message: 'Password changed successfully.' });
    }

    // -----------------------------------------
    // CITIZEN WASTE DUMP & PAYMENT ENDPOINTS
    // -----------------------------------------
    if (pathname === '/api/dumps/summary' && method === 'GET') {
      const user = requireAuth(req, res);
      if (!user) return;
      const summary = db.prepare(`
        SELECT
          COUNT(*) AS total_dumps,
          COALESCE(SUM(CASE WHEN payment_status != 'cancelled' THEN weight_kg ELSE 0 END), 0) AS total_kg,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_lrd ELSE 0 END), 0) AS total_paid_lrd,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_usd ELSE 0 END), 0) AS total_paid_usd,
          COALESCE(SUM(CASE WHEN payment_status IN ('awaiting_payment', 'pending_cash') THEN amount_lrd ELSE 0 END), 0) AS pending_lrd,
          COALESCE(SUM(CASE WHEN payment_status IN ('awaiting_payment', 'pending_cash') THEN 1 ELSE 0 END), 0) AS pending_count
        FROM dumps
        WHERE user_id = ?
      `).get(user.id);
      return sendJson(res, 200, { summary });
    }

    if (pathname === '/api/dumps' && method === 'GET') {
      const user = requireAuth(req, res);
      if (!user) return;
      const statusFilter = url.searchParams.get('status');
      let sql = `
        SELECT d.*, s.name AS station_name, s.code AS station_code, s.district AS station_district,
               s.address AS station_address, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        WHERE d.user_id = ?
      `;
      const params = [user.id];
      if (statusFilter && ['awaiting_payment', 'pending_cash', 'paid', 'refunded', 'cancelled'].includes(statusFilter)) {
        sql += ' AND d.payment_status = ?';
        params.push(statusFilter);
      }
      sql += ' ORDER BY d.id DESC';
      const dumps = db.prepare(sql).all(...params).map(enrichDump);
      return sendJson(res, 200, { dumps });
    }

    if (pathname === '/api/dumps' && method === 'POST') {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);

      const stationId = Number(body.station_id);
      const categoryId = Number(body.category_id);
      const weightKg = Number(body.weight_kg);
      const allowedDropTypes = ['bag', 'wheelbarrow', 'pickup', 'truck', 'other'];
      const dropType = allowedDropTypes.includes(body.drop_type) ? body.drop_type : 'bag';
      const vehiclePlate = String(body.vehicle_plate || '').trim().slice(0, 32);
      const notes = String(body.notes || '').trim().slice(0, 500);

      if (!Number.isInteger(stationId) || stationId <= 0) {
        return sendJson(res, 400, { error: 'Please select a valid waste station.' });
      }
      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return sendJson(res, 400, { error: 'Please select a valid waste category.' });
      }
      if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 25000) {
        return sendJson(res, 400, { error: 'Weight must be between 0.5 kg and 25,000 kg.' });
      }

      const stationRow = db.prepare('SELECT * FROM stations WHERE id = ?').get(stationId);
      if (!stationRow) {
        return sendJson(res, 404, { error: 'Selected waste station not found.' });
      }
      if (stationRow.status !== 'open') {
        return sendJson(res, 409, {
          error: `${stationRow.name} is currently marked "${stationRow.status}" and cannot accept new drop-offs.`
        });
      }

      const category = db.prepare('SELECT * FROM waste_categories WHERE id = ? AND active = 1').get(categoryId);
      if (!category) {
        return sendJson(res, 404, { error: 'Selected waste category not found.' });
      }

      const accepted = JSON.parse(stationRow.accepted_categories || '[]');
      if (accepted.length > 0 && !accepted.includes(category.slug)) {
        return sendJson(res, 400, {
          error: `${stationRow.name} does not accept ${category.name}. Please choose another station or category.`
        });
      }

      const remaining = Math.max(0, stationRow.capacity_kg - stationRow.current_load_kg);
      if (weightKg > remaining) {
        return sendJson(res, 409, {
          error: `Insufficient station capacity. ${stationRow.name} only has ${Math.round(remaining)} kg remaining.`
        });
      }

      const exRate = Number(getSetting('usd_exchange_rate', '190'));
      const amountLrd = Math.max(category.min_fee_lrd, Math.round(weightKg * category.rate_per_kg_lrd));
      const amountUsd = Math.round((amountLrd / exRate) * 100) / 100;
      const refCode = generateReference('MCC');

      const result = db.prepare(`
        INSERT INTO dumps (
          reference_code, user_id, station_id, category_id, weight_kg, drop_type,
          vehicle_plate, notes, rate_per_kg_lrd, amount_lrd, amount_usd, exchange_rate,
          payment_status, verification_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', 'pending')
      `).run(
        refCode, user.id, stationId, categoryId, Math.round(weightKg * 10) / 10,
        dropType, vehiclePlate, notes, category.rate_per_kg_lrd, amountLrd, amountUsd, exRate
      );

      const dumpId = Number(result.lastInsertRowid);
      const created = db.prepare(`
        SELECT d.*, s.name AS station_name, s.code AS station_code, s.district AS station_district,
               s.address AS station_address, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        WHERE d.id = ?
      `).get(dumpId);

      return sendJson(res, 201, { dump: enrichDump(created) });
    }

    const dumpPayMatch = pathname.match(/^\/api\/dumps\/(\d+)\/pay$/);
    if (dumpPayMatch && method === 'POST') {
      const user = requireAuth(req, res);
      if (!user) return;
      const dumpId = Number(dumpPayMatch[1]);
      const body = await readJsonBody(req);

      const dump = db.prepare('SELECT * FROM dumps WHERE id = ?').get(dumpId);
      if (!dump) return sendJson(res, 404, { error: 'Waste drop-off record not found.' });
      if (dump.user_id !== user.id && user.role !== 'admin') {
        return sendJson(res, 403, { error: 'You are not authorized to pay for this drop-off.' });
      }
      if (dump.payment_status === 'paid') {
        return sendJson(res, 409, { error: 'This drop-off has already been paid.' });
      }
      if (dump.payment_status === 'cancelled' || dump.payment_status === 'refunded') {
        return sendJson(res, 409, { error: `Cannot pay for a ${dump.payment_status} drop-off.` });
      }

      const allowedMethods = ['mtn_momo', 'orange_money', 'card', 'cash_station'];
      const payMethod = body.method;
      if (!allowedMethods.includes(payMethod)) {
        return sendJson(res, 400, { error: 'Please select a valid payment method.' });
      }

      const currencyPaid = body.currency === 'USD' ? 'USD' : 'LRD';
      let accountRef = '';
      if (payMethod === 'mtn_momo' || payMethod === 'orange_money') {
        const phone = String(body.phone || '').trim().replace(/\s+/g, '');
        if (phone.length < 7) {
          return sendJson(res, 400, { error: 'Please enter a valid mobile money number.' });
        }
        accountRef = phone;
      } else if (payMethod === 'card') {
        const digits = String(body.card_last4 || '').replace(/\D/g, '').slice(-4);
        if (digits.length !== 4) {
          return sendJson(res, 400, { error: 'Please enter valid card details.' });
        }
        accountRef = `**** ${digits}`;
      } else {
        accountRef = 'Station Counter';
      }

      const isCash = payMethod === 'cash_station';
      const newDumpPayStatus = isCash ? 'pending_cash' : 'paid';
      const newPaymentStatus = isCash ? 'pending' : 'completed';
      const receiptNumber = `RCP-${generateReference('MCC')}`;
      const providerRef = isCash ? `CASH-${crypto.randomInt(10000, 99999)}` : `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      // Remove any previous pending cash record if user switches to digital payment
      db.prepare("DELETE FROM payments WHERE dump_id = ? AND status = 'pending'").run(dumpId);

      db.prepare(`
        INSERT INTO payments (
          receipt_number, dump_id, user_id, method, account_ref,
          amount_lrd, amount_usd, currency_paid, status, provider_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        receiptNumber, dumpId, dump.user_id, payMethod, accountRef,
        dump.amount_lrd, dump.amount_usd, currencyPaid, newPaymentStatus, providerRef
      );

      db.prepare(`
        UPDATE dumps SET payment_status = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newDumpPayStatus, dumpId);

      // Update station current load when paid digitally for the first time
      if (!isCash && dump.payment_status === 'awaiting_payment') {
        db.prepare(`
          UPDATE stations
          SET current_load_kg = MIN(capacity_kg, current_load_kg + ?),
              status = CASE WHEN current_load_kg + ? >= capacity_kg THEN 'full' ELSE status END,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(dump.weight_kg, dump.weight_kg, dump.station_id);
      }

      const updated = db.prepare(`
        SELECT d.*, s.name AS station_name, s.code AS station_code, s.district AS station_district,
               s.address AS station_address, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        WHERE d.id = ?
      `).get(dumpId);

      return sendJson(res, 200, {
        dump: enrichDump(updated),
        message: isCash
          ? 'Cash voucher generated. Present this ticket at the station counter to complete payment.'
          : 'Payment completed successfully! Your official receipt is ready.'
      });
    }

    const dumpCancelMatch = pathname.match(/^\/api\/dumps\/(\d+)\/cancel$/);
    if (dumpCancelMatch && method === 'POST') {
      const user = requireAuth(req, res);
      if (!user) return;
      const dumpId = Number(dumpCancelMatch[1]);
      const dump = db.prepare('SELECT * FROM dumps WHERE id = ?').get(dumpId);
      if (!dump) return sendJson(res, 404, { error: 'Drop-off not found.' });
      if (dump.user_id !== user.id && user.role !== 'admin') {
        return sendJson(res, 403, { error: 'Not authorized.' });
      }
      if (dump.payment_status === 'paid') {
        return sendJson(res, 409, { error: 'Paid drop-offs can only be refunded by an administrator.' });
      }
      db.prepare("UPDATE dumps SET payment_status = 'cancelled', verification_status = 'rejected', updated_at = datetime('now') WHERE id = ?").run(dumpId);
      db.prepare("DELETE FROM payments WHERE dump_id = ? AND status = 'pending'").run(dumpId);
      return sendJson(res, 200, { ok: true, message: 'Drop-off cancelled.' });
    }

    const singleDumpMatch = pathname.match(/^\/api\/dumps\/(\d+)$/);
    if (singleDumpMatch && method === 'GET') {
      const user = requireAuth(req, res);
      if (!user) return;
      const dumpId = Number(singleDumpMatch[1]);
      const row = db.prepare(`
        SELECT d.*, s.name AS station_name, s.code AS station_code, s.district AS station_district,
               s.address AS station_address, s.phone AS station_phone,
               c.name AS category_name, c.slug AS category_slug, c.color AS category_color,
               u.full_name AS user_name, u.email AS user_email, u.phone AS user_phone
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        JOIN users u ON u.id = d.user_id
        WHERE d.id = ?
      `).get(dumpId);
      if (!row) return sendJson(res, 404, { error: 'Drop-off not found.' });
      if (row.user_id !== user.id && user.role !== 'admin') {
        return sendJson(res, 403, { error: 'Access denied.' });
      }
      return sendJson(res, 200, { dump: enrichDump(row) });
    }

    // -----------------------------------------
    // ADMIN ENDPOINTS
    // -----------------------------------------
    if (pathname === '/api/admin/overview' && method === 'GET') {
      const admin = requireAdmin(req, res);
      if (!admin) return;

      const kpis = db.prepare(`
        SELECT
          COUNT(*) AS total_dumps,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_lrd ELSE 0 END), 0) AS revenue_lrd,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_usd ELSE 0 END), 0) AS revenue_usd,
          COALESCE(SUM(CASE WHEN payment_status != 'cancelled' THEN weight_kg ELSE 0 END), 0) AS total_kg,
          COALESCE(SUM(CASE WHEN payment_status = 'pending_cash' THEN 1 ELSE 0 END), 0) AS pending_cash_count,
          COALESCE(SUM(CASE WHEN payment_status = 'pending_cash' THEN amount_lrd ELSE 0 END), 0) AS pending_cash_lrd,
          COALESCE(SUM(CASE WHEN payment_status = 'awaiting_payment' THEN 1 ELSE 0 END), 0) AS awaiting_count
        FROM dumps
      `).get();

      const citizenCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'user'").get().count;
      const stationRows = db.prepare('SELECT * FROM stations ORDER BY id ASC').all().map(formatStation);

      const byStation = db.prepare(`
        SELECT s.name, s.code,
               COUNT(d.id) AS dump_count,
               COALESCE(SUM(CASE WHEN d.payment_status = 'paid' THEN d.amount_lrd ELSE 0 END), 0) AS revenue_lrd,
               COALESCE(SUM(CASE WHEN d.payment_status != 'cancelled' THEN d.weight_kg ELSE 0 END), 0) AS total_kg
        FROM stations s
        LEFT JOIN dumps d ON d.station_id = s.id
        GROUP BY s.id
        ORDER BY revenue_lrd DESC
      `).all();

      const byCategory = db.prepare(`
        SELECT c.name, c.color,
               COALESCE(SUM(CASE WHEN d.payment_status != 'cancelled' THEN d.weight_kg ELSE 0 END), 0) AS total_kg,
               COALESCE(SUM(CASE WHEN d.payment_status = 'paid' THEN d.amount_lrd ELSE 0 END), 0) AS revenue_lrd
        FROM waste_categories c
        LEFT JOIN dumps d ON d.category_id = c.id
        GROUP BY c.id
        ORDER BY total_kg DESC
      `).all();

      const dailyTrend = db.prepare(`
        SELECT substr(created_at, 1, 10) AS day,
               COUNT(*) AS dumps,
               COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_lrd ELSE 0 END), 0) AS revenue_lrd,
               COALESCE(SUM(weight_kg), 0) AS total_kg
        FROM dumps
        WHERE payment_status != 'cancelled'
        GROUP BY substr(created_at, 1, 10)
        ORDER BY day DESC
        LIMIT 7
      `).all().reverse();

      return sendJson(res, 200, {
        kpis: {
          ...kpis,
          citizens: citizenCount,
          open_stations: stationRows.filter((s) => s.status === 'open').length,
          total_stations: stationRows.length
        },
        stations: stationRows,
        by_station: byStation,
        by_category: byCategory,
        daily_trend: dailyTrend,
        exchange_rate: Number(getSetting('usd_exchange_rate', '190'))
      });
    }

    if (pathname === '/api/admin/dumps' && method === 'GET') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const status = url.searchParams.get('status') || '';
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();

      let sql = `
        SELECT d.*, s.name AS station_name, s.code AS station_code,
               c.name AS category_name, c.color AS category_color,
               u.full_name AS user_name, u.email AS user_email, u.phone AS user_phone
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        JOIN users u ON u.id = d.user_id
        WHERE 1=1
      `;
      const params = [];
      if (status && ['awaiting_payment', 'pending_cash', 'paid', 'refunded', 'cancelled'].includes(status)) {
        sql += ' AND d.payment_status = ?';
        params.push(status);
      }
      if (q) {
        sql += ' AND (LOWER(d.reference_code) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(s.name) LIKE ? OR LOWER(u.email) LIKE ?)';
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }
      sql += ' ORDER BY d.id DESC LIMIT 200';
      const dumps = db.prepare(sql).all(...params).map(enrichDump);
      return sendJson(res, 200, { dumps });
    }

    const adminDumpStatusMatch = pathname.match(/^\/api\/admin\/dumps\/(\d+)$/);
    if (adminDumpStatusMatch && method === 'PATCH') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const dumpId = Number(adminDumpStatusMatch[1]);
      const body = await readJsonBody(req);

      const dump = db.prepare('SELECT * FROM dumps WHERE id = ?').get(dumpId);
      if (!dump) return sendJson(res, 404, { error: 'Drop-off not found.' });

      if (body.action === 'confirm_cash') {
        if (dump.payment_status !== 'pending_cash' && dump.payment_status !== 'awaiting_payment') {
          return sendJson(res, 409, { error: 'This drop-off is not awaiting cash confirmation.' });
        }
        const existingPay = db.prepare('SELECT * FROM payments WHERE dump_id = ? ORDER BY id DESC LIMIT 1').get(dumpId);
        if (existingPay) {
          db.prepare("UPDATE payments SET status = 'completed', confirmed_by = ?, paid_at = datetime('now') WHERE id = ?")
            .run(admin.id, existingPay.id);
        } else {
          db.prepare(`
            INSERT INTO payments (receipt_number, dump_id, user_id, method, account_ref, amount_lrd, amount_usd, currency_paid, status, provider_ref, confirmed_by)
            VALUES (?, ?, ?, 'cash_station', 'Station Counter', ?, ?, 'LRD', 'completed', ?, ?)
          `).run(`RCP-${generateReference('MCC')}`, dumpId, dump.user_id, dump.amount_lrd, dump.amount_usd, `CASH-OK-${admin.id}`, admin.id);
        }
        db.prepare("UPDATE dumps SET payment_status = 'paid', verification_status = 'verified', updated_at = datetime('now') WHERE id = ?").run(dumpId);
        db.prepare(`
          UPDATE stations
          SET current_load_kg = MIN(capacity_kg, current_load_kg + ?),
              status = CASE WHEN current_load_kg + ? >= capacity_kg THEN 'full' ELSE status END,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(dump.weight_kg, dump.weight_kg, dump.station_id);
      } else if (body.action === 'refund') {
        if (dump.payment_status !== 'paid') {
          return sendJson(res, 409, { error: 'Only paid drop-offs can be refunded.' });
        }
        db.prepare("UPDATE dumps SET payment_status = 'refunded', verification_status = 'rejected', updated_at = datetime('now') WHERE id = ?").run(dumpId);
        db.prepare("UPDATE payments SET status = 'refunded' WHERE dump_id = ?").run(dumpId);
      } else if (body.verification_status && ['pending', 'verified', 'processed', 'rejected'].includes(body.verification_status)) {
        db.prepare("UPDATE dumps SET verification_status = ?, updated_at = datetime('now') WHERE id = ?")
          .run(body.verification_status, dumpId);
      } else {
        return sendJson(res, 400, { error: 'No valid update action provided.' });
      }

      const updated = db.prepare(`
        SELECT d.*, s.name AS station_name, s.code AS station_code,
               c.name AS category_name, c.color AS category_color,
               u.full_name AS user_name, u.email AS user_email
        FROM dumps d
        JOIN stations s ON s.id = d.station_id
        JOIN waste_categories c ON c.id = d.category_id
        JOIN users u ON u.id = d.user_id
        WHERE d.id = ?
      `).get(dumpId);
      return sendJson(res, 200, { dump: enrichDump(updated), message: 'Drop-off record updated.' });
    }

    // Admin Stations CRUD
    if (pathname === '/api/admin/stations' && method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await readJsonBody(req);

      const code = String(body.code || '').trim().toUpperCase();
      const name = String(body.name || '').trim();
      const district = String(body.district || '').trim();
      const address = String(body.address || '').trim();
      const phone = String(body.phone || '').trim();
      const hours = String(body.hours || '06:00 - 18:00').trim();
      const capacityKg = Number(body.capacity_kg);
      const currentLoadKg = Math.max(0, Number(body.current_load_kg || 0));
      const status = ['open', 'maintenance', 'full', 'closed'].includes(body.status) ? body.status : 'open';
      const accepted = Array.isArray(body.accepted_categories) ? body.accepted_categories : ['household', 'organic', 'recyclables'];
      const mapX = Math.min(92, Math.max(8, Number(body.map_x || 50)));
      const mapY = Math.min(90, Math.max(10, Number(body.map_y || 50)));

      if (!code || !name || !district || !address) {
        return sendJson(res, 400, { error: 'Code, name, district, and address are required.' });
      }
      if (!Number.isFinite(capacityKg) || capacityKg < 100) {
        return sendJson(res, 400, { error: 'Capacity must be at least 100 kg.' });
      }

      const exists = db.prepare('SELECT id FROM stations WHERE code = ?').get(code);
      if (exists) {
        return sendJson(res, 409, { error: `Station code "${code}" already exists.` });
      }

      const result = db.prepare(`
        INSERT INTO stations (code, name, district, address, phone, hours, capacity_kg, current_load_kg, accepted_categories, status, map_x, map_y)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(code, name, district, address, phone, hours, capacityKg, Math.min(currentLoadKg, capacityKg), JSON.stringify(accepted), status, mapX, mapY);

      const station = formatStation(db.prepare('SELECT * FROM stations WHERE id = ?').get(Number(result.lastInsertRowid)));
      return sendJson(res, 201, { station, message: 'Waste station added.' });
    }

    const adminStationMatch = pathname.match(/^\/api\/admin\/stations\/(\d+)$/);
    if (adminStationMatch && method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const stationId = Number(adminStationMatch[1]);
      const existing = db.prepare('SELECT * FROM stations WHERE id = ?').get(stationId);
      if (!existing) return sendJson(res, 404, { error: 'Station not found.' });

      const body = await readJsonBody(req);
      const name = String(body.name ?? existing.name).trim();
      const district = String(body.district ?? existing.district).trim();
      const address = String(body.address ?? existing.address).trim();
      const phone = String(body.phone ?? existing.phone).trim();
      const hours = String(body.hours ?? existing.hours).trim();
      const capacityKg = Number(body.capacity_kg ?? existing.capacity_kg);
      const currentLoadKg = Math.max(0, Math.min(capacityKg, Number(body.current_load_kg ?? existing.current_load_kg)));
      const status = ['open', 'maintenance', 'full', 'closed'].includes(body.status) ? body.status : existing.status;
      const accepted = Array.isArray(body.accepted_categories)
        ? JSON.stringify(body.accepted_categories)
        : existing.accepted_categories;

      db.prepare(`
        UPDATE stations
        SET name = ?, district = ?, address = ?, phone = ?, hours = ?,
            capacity_kg = ?, current_load_kg = ?, accepted_categories = ?, status = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(name, district, address, phone, hours, capacityKg, currentLoadKg, accepted, status, stationId);

      const station = formatStation(db.prepare('SELECT * FROM stations WHERE id = ?').get(stationId));
      return sendJson(res, 200, { station, message: 'Station updated.' });
    }

    if (adminStationMatch && method === 'DELETE') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const stationId = Number(adminStationMatch[1]);
      const refCount = db.prepare('SELECT COUNT(*) AS c FROM dumps WHERE station_id = ?').get(stationId).c;
      if (refCount > 0) {
        return sendJson(res, 409, {
          error: `Cannot delete station with ${refCount} historical dump record(s). Set status to "closed" instead.`
        });
      }
      db.prepare('DELETE FROM stations WHERE id = ?').run(stationId);
      return sendJson(res, 200, { ok: true, message: 'Station deleted.' });
    }

    // Admin Pricing & Categories
    if (pathname === '/api/admin/pricing' && method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await readJsonBody(req);

      if (body.exchange_rate !== undefined) {
        const rate = Number(body.exchange_rate);
        if (!Number.isFinite(rate) || rate < 10 || rate > 10000) {
          return sendJson(res, 400, { error: 'Exchange rate must be between 10 and 10,000 LRD per USD.' });
        }
        db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('usd_exchange_rate', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')")
          .run(String(rate));
      }

      if (Array.isArray(body.categories)) {
        const updateCat = db.prepare(`
          UPDATE waste_categories
          SET rate_per_kg_lrd = ?, min_fee_lrd = ?, description = ?, updated_at = datetime('now')
          WHERE id = ?
        `);
        for (const cat of body.categories) {
          const id = Number(cat.id);
          const rateKg = Number(cat.rate_per_kg_lrd);
          const minFee = Number(cat.min_fee_lrd);
          if (!Number.isInteger(id) || !Number.isFinite(rateKg) || rateKg < 0 || !Number.isFinite(minFee) || minFee < 0) {
            return sendJson(res, 400, { error: 'Invalid category rate values.' });
          }
          updateCat.run(rateKg, minFee, String(cat.description || '').trim(), id);
        }
      }

      const categories = db.prepare('SELECT * FROM waste_categories ORDER BY id ASC').all();
      return sendJson(res, 200, {
        categories,
        exchange_rate: Number(getSetting('usd_exchange_rate', '190')),
        message: 'Pricing updated and live for all stations.'
      });
    }

    // Admin Users Management
    if (pathname === '/api/admin/users' && method === 'GET') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const users = db.prepare(`
        SELECT u.id, u.full_name, u.email, u.phone, u.district, u.role, u.preferred_currency, u.status, u.created_at,
               COUNT(d.id) AS dump_count,
               COALESCE(SUM(CASE WHEN d.payment_status = 'paid' THEN d.amount_lrd ELSE 0 END), 0) AS total_spent_lrd,
               COALESCE(SUM(CASE WHEN d.payment_status != 'cancelled' THEN d.weight_kg ELSE 0 END), 0) AS total_kg
        FROM users u
        LEFT JOIN dumps d ON d.user_id = u.id
        GROUP BY u.id
        ORDER BY u.role ASC, u.id DESC
      `).all();
      return sendJson(res, 200, { users });
    }

    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserMatch && method === 'PATCH') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const userId = Number(adminUserMatch[1]);
      if (userId === admin.id) {
        return sendJson(res, 400, { error: 'You cannot suspend your own administrator account.' });
      }
      const body = await readJsonBody(req);
      if (!['active', 'suspended'].includes(body.status)) {
        return sendJson(res, 400, { error: 'Status must be "active" or "suspended".' });
      }
      db.prepare('UPDATE users SET status = ? WHERE id = ?').run(body.status, userId);
      if (body.status === 'suspended') {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      }
      return sendJson(res, 200, { ok: true, message: `User status updated to ${body.status}.` });
    }

    return sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) {
      console.error('[API Error]', err);
    }
    return sendJson(res, status, { error: status === 500 ? 'Internal server error.' : err.message });
  }
}

module.exports = { handleApi };
