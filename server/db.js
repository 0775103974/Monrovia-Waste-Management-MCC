'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'monrovia_clean_city_data')
  : path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'monrovia_clean_city.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT 'Central Monrovia',
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      preferred_currency TEXT NOT NULL DEFAULT 'LRD' CHECK (preferred_currency IN ('LRD', 'USD', 'BOTH')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS waste_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      rate_per_kg_lrd REAL NOT NULL CHECK (rate_per_kg_lrd >= 0),
      min_fee_lrd REAL NOT NULL DEFAULT 100 CHECK (min_fee_lrd >= 0),
      color TEXT NOT NULL DEFAULT '#0E6245',
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      hours TEXT NOT NULL DEFAULT '06:00 - 19:00',
      capacity_kg REAL NOT NULL DEFAULT 50000 CHECK (capacity_kg > 0),
      current_load_kg REAL NOT NULL DEFAULT 0 CHECK (current_load_kg >= 0),
      accepted_categories TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'maintenance', 'full', 'closed')),
      map_x REAL NOT NULL DEFAULT 50,
      map_y REAL NOT NULL DEFAULT 50,
      lat REAL NOT NULL DEFAULT 6.3156,
      lng REAL NOT NULL DEFAULT -10.8074,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dumps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      station_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      weight_kg REAL NOT NULL CHECK (weight_kg > 0),
      drop_type TEXT NOT NULL DEFAULT 'bag' CHECK (drop_type IN ('bag', 'wheelbarrow', 'pickup', 'truck', 'other')),
      vehicle_plate TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      rate_per_kg_lrd REAL NOT NULL,
      amount_lrd REAL NOT NULL,
      amount_usd REAL NOT NULL,
      exchange_rate REAL NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (payment_status IN ('awaiting_payment', 'pending_cash', 'paid', 'refunded', 'cancelled')),
      verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'verified', 'processed', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE RESTRICT,
      FOREIGN KEY (category_id) REFERENCES waste_categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      dump_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      method TEXT NOT NULL CHECK (method IN ('mtn_momo', 'orange_money', 'card', 'cash_station')),
      account_ref TEXT NOT NULL DEFAULT '',
      amount_lrd REAL NOT NULL,
      amount_usd REAL NOT NULL,
      currency_paid TEXT NOT NULL DEFAULT 'LRD' CHECK (currency_paid IN ('LRD', 'USD')),
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
      provider_ref TEXT NOT NULL DEFAULT '',
      confirmed_by INTEGER,
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (dump_id) REFERENCES dumps(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_dumps_user ON dumps(user_id);
    CREATE INDEX IF NOT EXISTS idx_dumps_station ON dumps(station_id);
    CREATE INDEX IF NOT EXISTS idx_dumps_status ON dumps(payment_status);
    CREATE INDEX IF NOT EXISTS idx_payments_dump ON payments(dump_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
}

function seedData() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const stationCount = db.prepare('SELECT COUNT(*) AS count FROM stations').get().count;
  const catCount = db.prepare('SELECT COUNT(*) AS count FROM waste_categories').get().count;

  // Settings
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  insertSetting.run('usd_exchange_rate', '190');
  insertSetting.run('city_name', 'Monrovia Clean City');
  insertSetting.run('hotline', '+231 77 000 4200');
  insertSetting.run('service_fee_note', 'Official simulated municipal sanitation payment portal for Monrovia.');

  // Waste Categories
  if (catCount === 0) {
    const insertCat = db.prepare(`
      INSERT INTO waste_categories (slug, name, description, rate_per_kg_lrd, min_fee_lrd, color)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertCat.run('household', 'Household / General', 'Everyday residential waste, non-hazardous bagged refuse', 25, 200, '#0E6245');
    insertCat.run('organic', 'Organic & Market Waste', 'Food scraps, produce, yard clippings & biodegradable market refuse', 15, 150, '#2E8B57');
    insertCat.run('recyclables', 'Recyclables & Plastics', 'Sorted PET bottles, aluminum cans, cardboard, glass & paper (eco rate)', 10, 100, '#175CD3');
    insertCat.run('commercial', 'Commercial / Bulk', 'Shops, offices, hotels, restaurants & bulk bagged collections', 35, 500, '#D98218');
    insertCat.run('construction', 'Construction Debris', 'Rubble, concrete, timber, tiles & renovation waste', 45, 800, '#6F4E37');
    insertCat.run('ewaste', 'E-Waste & Hazardous', 'Electronics, batteries, fluorescent bulbs & small chemical containers', 60, 400, '#B42318');
  }

  // Stations across Monrovia
  if (stationCount === 0) {
    const insertStation = db.prepare(`
      INSERT INTO stations (
        code, name, district, address, phone, hours, capacity_kg, current_load_kg,
        accepted_categories, status, map_x, map_y, lat, lng
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const stations = [
      [
        'MCC-WT01', 'Whein Town Sanitary Landfill', 'Paynesville',
        'Whein Town Road, Off Red Light Corridor, Paynesville', '+231 77 510 0101',
        '06:00 - 20:00 (Daily)', 250000, 148500,
        JSON.stringify(['household', 'organic', 'recyclables', 'commercial', 'construction', 'ewaste']),
        'open', 82, 42, 6.2981, -10.6745
      ],
      [
        'MCC-FM02', 'Fiamah Transfer Station', 'Sinkor',
        '18th Street & Fiamah Bypass, Sinkor, Monrovia', '+231 77 510 0204',
        '06:00 - 18:30 (Mon-Sat)', 45000, 29400,
        JSON.stringify(['household', 'organic', 'recyclables', 'commercial']),
        'open', 51, 56, 6.2950, -10.7798
      ],
      [
        'MCC-SC03', 'Stockton Creek Collection Hub', 'Bushrod Island',
        'Somalia Drive, Near Stockton Creek Bridge, Bushrod Island', '+231 88 620 0309',
        '05:30 - 19:00 (Daily)', 65000, 56200,
        JSON.stringify(['household', 'commercial', 'recyclables', 'construction']),
        'open', 46, 28, 6.3422, -10.7850
      ],
      [
        'MCC-WP04', 'West Point Transfer Point', 'Central Monrovia',
        'West Point Coastal Access Road, Central Monrovia', '+231 77 510 0412',
        '06:30 - 17:30 (Daily)', 28000, 19100,
        JSON.stringify(['household', 'organic', 'recyclables']),
        'open', 31, 41, 6.3266, -10.8087
      ],
      [
        'MCC-RL05', 'Red Light Market Waste Depot', 'Paynesville',
        'Behind Red Light General Market, AB Tolbert Junction', '+231 88 620 0550',
        '05:00 - 19:30 (Daily)', 55000, 44900,
        JSON.stringify(['organic', 'commercial', 'household', 'recyclables']),
        'open', 76, 59, 6.2715, -10.7010
      ],
      [
        'MCC-EL06', 'ELWA Junction Eco-Drop', 'Congo Town',
        'Tubman Boulevard, ELWA Roundabout, Congo Town', '+231 77 510 0688',
        '07:00 - 18:00 (Mon-Sat)', 32000, 11800,
        JSON.stringify(['household', 'recyclables', 'ewaste', 'organic']),
        'open', 65, 67, 6.2654, -10.7310
      ],
      [
        'MCC-DL07', 'Duala Market Station', 'Bushrod Island',
        'UN Drive, Duala Commercial Strip, Bushrod Island', '+231 88 620 0715',
        '06:00 - 18:00 (Mon-Sat)', 40000, 39600,
        JSON.stringify(['household', 'organic', 'commercial']),
        'full', 35, 19, 6.3612, -10.7931
      ],
      [
        'MCC-MP08', 'Mamba Point Green Station', 'Mamba Point',
        'UN Drive, Opposite Old Diplomatic Quarter, Mamba Point', '+231 77 510 0821',
        '07:00 - 17:00 (Tue-Sun)', 22000, 8400,
        JSON.stringify(['recyclables', 'ewaste', 'household']),
        'open', 22, 54, 6.3108, -10.8180
      ]
    ];

    for (const s of stations) {
      insertStation.run(...s);
    }
  }

  // Users (Admin + Demo Citizen + extra sample citizens)
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, phone, district, role, preferred_currency, password_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const adminId = Number(
      insertUser.run(
        'Grace Toe-Kollie',
        'admin@monroviacleancity.gov.lr',
        '+231 77 000 0100',
        'Central Monrovia',
        'admin',
        'LRD',
        hashPassword(process.env.ADMIN_PASSWORD || (process.env.VERCEL ? (() => { throw new Error('Set the ADMIN_PASSWORD environment variable in Vercel before using the API.') })() : 'AdminMCC2026!'))
      ).lastInsertRowid
    );

    const citizen1 = Number(
      insertUser.run(
        'John Flomo',
        'john.flomo@example.com',
        '+231 77 654 2210',
        'Sinkor',
        'user',
        'LRD',
        hashPassword('Citizen2026!')
      ).lastInsertRowid
    );

    const citizen2 = Number(
      insertUser.run(
        'Fatu Kamara',
        'fatu.kamara@example.com',
        '+231 88 412 9087',
        'Paynesville',
        'user',
        'LRD',
        hashPassword('Citizen2026!')
      ).lastInsertRowid
    );

    const citizen3 = Number(
      insertUser.run(
        'Samuel Weah',
        'samuel.weah@example.com',
        '+231 77 320 4491',
        'Bushrod Island',
        'user',
        'USD',
        hashPassword('Citizen2026!')
      ).lastInsertRowid
    );

    // Seed sample historical dumps & payments so dashboards feel alive immediately
    const getStation = db.prepare('SELECT id FROM stations WHERE code = ?');
    const getCat = db.prepare('SELECT id, rate_per_kg_lrd, min_fee_lrd FROM waste_categories WHERE slug = ?');
    const exRate = 190;

    const sampleDumps = [
      { ref: 'MCC-2026-1001', user: citizen1, station: 'MCC-FM02', cat: 'household', weight: 18, type: 'bag', plate: '', notes: 'Weekly household bags', payStatus: 'paid', verStatus: 'processed', method: 'mtn_momo', account: '0776542210', daysAgo: 6 },
      { ref: 'MCC-2026-1002', user: citizen2, station: 'MCC-RL05', cat: 'organic', weight: 65, type: 'wheelbarrow', plate: '', notes: 'Produce stalls organic waste', payStatus: 'paid', verStatus: 'verified', method: 'orange_money', account: '0884129087', daysAgo: 5 },
      { ref: 'MCC-2026-1003', user: citizen3, station: 'MCC-SC03', cat: 'commercial', weight: 180, type: 'pickup', plate: 'A-48219', notes: 'Auto parts warehouse clearance', payStatus: 'paid', verStatus: 'processed', method: 'card', account: '**** 4821', daysAgo: 4 },
      { ref: 'MCC-2026-1004', user: citizen1, station: 'MCC-EL06', cat: 'recyclables', weight: 24, type: 'bag', plate: '', notes: 'Sorted PET bottles and cans', payStatus: 'paid', verStatus: 'verified', method: 'mtn_momo', account: '0776542210', daysAgo: 3 },
      { ref: 'MCC-2026-1005', user: citizen2, station: 'MCC-WT01', cat: 'construction', weight: 320, type: 'truck', plate: 'B-11904', notes: 'Renovation concrete debris', payStatus: 'paid', verStatus: 'verified', method: 'orange_money', account: '0884129087', daysAgo: 2 },
      { ref: 'MCC-2026-1006', user: citizen1, station: 'MCC-MP08', cat: 'ewaste', weight: 12, type: 'bag', plate: '', notes: 'Old UPS batteries and routers', payStatus: 'pending_cash', verStatus: 'pending', method: 'cash_station', account: 'Station Counter', daysAgo: 1 },
      { ref: 'MCC-2026-1007', user: citizen3, station: 'MCC-WP04', cat: 'household', weight: 35, type: 'wheelbarrow', plate: '', notes: 'Community clean-up Saturday haul', payStatus: 'paid', verStatus: 'verified', method: 'mtn_momo', account: '0773204491', daysAgo: 1 },
      { ref: 'MCC-2026-1008', user: citizen2, station: 'MCC-FM02', cat: 'commercial', weight: 90, type: 'pickup', plate: 'C-77032', notes: 'Bakery packaging and refuse', payStatus: 'awaiting_payment', verStatus: 'pending', method: null, account: null, daysAgo: 0 }
    ];

    const insertDump = db.prepare(`
      INSERT INTO dumps (
        reference_code, user_id, station_id, category_id, weight_kg, drop_type,
        vehicle_plate, notes, rate_per_kg_lrd, amount_lrd, amount_usd, exchange_rate,
        payment_status, verification_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPay = db.prepare(`
      INSERT INTO payments (
        receipt_number, dump_id, user_id, method, account_ref,
        amount_lrd, amount_usd, currency_paid, status, provider_ref, confirmed_by, paid_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    sampleDumps.forEach((d, idx) => {
      const stationRow = getStation.get(d.station);
      const catRow = getCat.get(d.cat);
      const amountLrd = Math.max(catRow.min_fee_lrd, Math.round(d.weight * catRow.rate_per_kg_lrd));
      const amountUsd = Math.round((amountLrd / exRate) * 100) / 100;
      const dt = new Date(Date.now() - d.daysAgo * 86400 * 1000).toISOString().replace('T', ' ').slice(0, 19);

      const dumpId = Number(
        insertDump.run(
          d.ref, d.user, stationRow.id, catRow.id, d.weight, d.type,
          d.plate, d.notes, catRow.rate_per_kg_lrd, amountLrd, amountUsd, exRate,
          d.payStatus, d.verStatus, dt, dt
        ).lastInsertRowid
      );

      if (d.method) {
        const payRowStatus = d.payStatus === 'paid' ? 'completed' : 'pending';
        insertPay.run(
          `RCP-MCC-${String(2026001 + idx)}`,
          dumpId,
          d.user,
          d.method,
          d.account,
          amountLrd,
          amountUsd,
          'LRD',
          payRowStatus,
          d.method === 'cash_station' ? 'CASH-TICKET' : `SIM-${100000 + idx * 713}`,
          d.payStatus === 'paid' ? adminId : null,
          dt
        );
      }
    });
  }
}

function migrateUsersCurrency() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (!row || !row.sql || row.sql.includes("'BOTH'")) return;
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`
    BEGIN TRANSACTION;
    CREATE TABLE users_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT 'Central Monrovia',
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      preferred_currency TEXT NOT NULL DEFAULT 'LRD' CHECK (preferred_currency IN ('LRD', 'USD', 'BOTH')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO users_new (id, full_name, email, phone, district, role, preferred_currency, status, password_hash, created_at)
    SELECT id, full_name, email, phone, district, role, preferred_currency, status, password_hash, created_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_new RENAME TO users;
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON;');
}

initSchema();
migrateUsersCurrency();
seedData();

module.exports = {
  db,
  hashPassword,
  DB_PATH
};
