/**
 * MELBUS OS — схема базы (Cloudflare D1 / SQLite). Версия 2 · 06.12.2026. Описание системы — docs/crm/SYSTEM.md, API — docs/crm/API.md.
 * Таблицы создаются САМИ при первом запросе (ensureSchema в db.ts) — владельцу ничего запускать не нужно.
 * Деньги — в ГРОШАХ (INTEGER, 1 zł = 100). Время — ISO 8601 UTC (TEXT). Дата переезда — YYYY-MM-DD (по Варшаве).
 * Новая версия схемы: только добавлять (CREATE … IF NOT EXISTS, ALTER TABLE … ADD COLUMN в MIGRATIONS) и поднять SCHEMA_V.
 */
export const SCHEMA_V = 2;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','lead','mover','packer','driver')),
  lang TEXT NOT NULL DEFAULT 'ru' CHECK (lang IN ('pl','en','ru','uk')),
  secret_hash TEXT,
  cost_hour INTEGER NOT NULL DEFAULT 4000,
  monitoring_ok TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  ua TEXT
);
CREATE INDEX IF NOT EXISTS sessions_staff ON sessions(staff_id);

CREATE TABLE IF NOT EXISTS login_fail (key TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, until TEXT);

CREATE TABLE IF NOT EXISTS vans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plate TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL DEFAULT 'Fiat Ducato L3H2',
  volume_m3 REAL NOT NULL DEFAULT 13,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT, phone TEXT, email TEXT,
  lang TEXT NOT NULL DEFAULT 'pl' CHECK (lang IN ('pl','en','ru','uk')),
  nip TEXT, consent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS clients_phone ON clients(phone);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  source TEXT NOT NULL DEFAULT 'site' CHECK (source IN ('site','phone','whatsapp','instagram','facebook','referral','other')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','video','offer_sent','won','lost')),
  lost_reason TEXT,
  move_json TEXT,
  estimate INTEGER,
  wish_date TEXT,
  route TEXT,
  note TEXT,
  videos_json TEXT,
  owner_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS leads_status ON leads(status, created_at);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  lead_id TEXT REFERENCES leads(id),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','viewed','accepted','declined','expired')),
  level INTEGER NOT NULL,
  pay TEXT NOT NULL DEFAULT 'fixed',
  total INTEGER NOT NULL,
  deposit INTEGER NOT NULL,
  date TEXT, window TEXT,
  valid_until TEXT NOT NULL,
  data_json TEXT NOT NULL,
  url TEXT,
  job_id TEXT,
  viewed_at TEXT, accepted_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS offers_lead ON offers(lead_id);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  offer_id TEXT,
  lead_id TEXT,
  client_id TEXT NOT NULL REFERENCES clients(id),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','confirmed','in_progress','done','closed','cancelled')),
  level INTEGER NOT NULL CHECK (level IN (1,2,3)),
  pay TEXT NOT NULL DEFAULT 'fixed' CHECK (pay IN ('fixed','hourly')),
  lang TEXT NOT NULL DEFAULT 'pl',
  date TEXT,
  window TEXT,
  price INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER NOT NULL DEFAULT 0,
  extras_total INTEGER NOT NULL DEFAULT 0,
  plan_hours REAL,
  crew_size INTEGER, vans_needed INTEGER,
  boxes_planned INTEGER NOT NULL DEFAULT 0,
  move_json TEXT,
  rooms_json TEXT,
  notes TEXT,
  track_token TEXT NOT NULL UNIQUE,
  rating INTEGER, client_comment TEXT,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_date ON jobs(date, status);

CREATE TABLE IF NOT EXISTS job_addresses (
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('from','to')),
  address TEXT NOT NULL DEFAULT '',
  floor INTEGER NOT NULL DEFAULT 0, lift INTEGER NOT NULL DEFAULT 0,
  house INTEGER NOT NULL DEFAULT 0, door INTEGER NOT NULL DEFAULT 0,
  access_notes TEXT,
  PRIMARY KEY (job_id, kind)
);

CREATE TABLE IF NOT EXISTS job_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  entry_json TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  asm INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0,
  plan_min INTEGER,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS job_items_job ON job_items(job_id);

CREATE TABLE IF NOT EXISTS job_changes (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  extra_key TEXT,
  title TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL DEFAULT 0,
  included INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','rejected','done')),
  proposed_by TEXT,
  approved_at TEXT,
  approved_via TEXT,
  approved_name TEXT,
  signature_photo TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS job_changes_job ON job_changes(job_id);

CREATE TABLE IF NOT EXISTS assignments (
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  role TEXT NOT NULL CHECK (role IN ('lead','mover','packer','driver')),
  van_id TEXT REFERENCES vans(id),
  PRIMARY KEY (job_id, staff_id)
);
CREATE INDEX IF NOT EXISTS assignments_staff ON assignments(staff_id);

CREATE TABLE IF NOT EXISTS stages (
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  stage INTEGER NOT NULL CHECK (stage BETWEEN 1 AND 10),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','active','done','skipped')),
  started_at TEXT, ended_at TEXT,
  checklist_json TEXT,
  PRIMARY KEY (job_id, stage)
);

CREATE TABLE IF NOT EXISTS boxes (
  code TEXT PRIMARY KEY,
  job_id TEXT REFERENCES jobs(id),
  room TEXT,
  num INTEGER,
  contents TEXT,
  fragile INTEGER NOT NULL DEFAULT 0,
  first_night INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free','packed','loaded','unloaded','placed','unpacked','returned')),
  van_id TEXT,
  packed_at TEXT, loaded_at TEXT, unloaded_at TEXT, placed_at TEXT,
  packed_by TEXT,
  printed_at TEXT
);
CREATE INDEX IF NOT EXISTS boxes_job ON boxes(job_id, status);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  stage INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('before','after','parking','box','item','damage','signature','receipt','odometer','other')),
  box_code TEXT,
  item_id TEXT,
  r2_key TEXT NOT NULL,
  has_thumb INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER,
  sha256 TEXT NOT NULL,
  taken_by TEXT,
  taken_at TEXT NOT NULL,
  lat REAL, lng REAL, acc REAL,
  visible_to_client INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS photos_job ON photos(job_id, stage);

CREATE TABLE IF NOT EXISTS time_entries (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  job_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('day_start','arrive','break_start','break_end','leave','day_end')),
  at TEXT NOT NULL,
  lat REAL, lng REAL, acc REAL
);
CREATE INDEX IF NOT EXISTS time_staff ON time_entries(staff_id, at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('deposit','final','extra','refund')),
  method TEXT NOT NULL CHECK (method IN ('blik','card','cash','transfer','p24','stripe')),
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending','paid','failed','refunded')),
  ref TEXT,
  paid_at TEXT,
  taken_by TEXT
);
CREATE INDEX IF NOT EXISTS payments_job ON payments(job_id);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('damage','delay','access','client','vehicle','other')),
  severity INTEGER NOT NULL DEFAULT 2 CHECK (severity BETWEEN 1 AND 3),
  text TEXT,
  item_id TEXT, box_code TEXT,
  reported_by TEXT,
  reported_at TEXT NOT NULL,
  resolution TEXT, resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS incidents_job ON incidents(job_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  job_id TEXT,
  lead_id TEXT,
  type TEXT NOT NULL,
  actor TEXT,
  at_client TEXT,
  at_server TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  lat REAL, lng REAL, acc REAL,
  payload TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS events_job ON events(job_id, at_server);
CREATE INDEX IF NOT EXISTS events_lead ON events(lead_id, at_server);
`;

/** Изменения после версии 2: [версия, SQL]. Пример: [3, "ALTER TABLE jobs ADD COLUMN km REAL"] */
export const MIGRATIONS: [number, string][] = [
  [3, 'ALTER TABLE photos ADD COLUMN incident_id TEXT'],  // 06.12.2026: фото повреждения привязано к происшествию
];

/** разбить SQL на отдельные команды (без комментариев) */
export const statements = (sql: string) =>
  sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(/;\s*\n/).map((s) => s.trim().replace(/;$/, '')).filter(Boolean);
