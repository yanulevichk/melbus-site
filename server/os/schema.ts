/**
 * MELBUS OS — схема базы (Cloudflare D1 / SQLite). Версия 4 · 23.12.2026 (этап 2). Описание системы — docs/crm/SYSTEM.md, API — docs/crm/API.md.
 * Таблицы создаются САМИ при первом запросе (ensureSchema в db.ts) — владельцу ничего запускать не нужно.
 * Деньги — в ГРОШАХ (INTEGER, 1 zł = 100). Время — ISO 8601 UTC (TEXT). Дата переезда — YYYY-MM-DD (по Варшаве).
 * Новая версия схемы: только добавлять и поднять SCHEMA_V:
 *   • новая таблица — CREATE TABLE IF NOT EXISTS в SCHEMA (этот список выполняется при каждом обновлении, он безвреден для старых таблиц);
 *   • новая колонка в старой таблице — ТОЛЬКО строкой ALTER TABLE … ADD COLUMN в MIGRATIONS (в CREATE старой таблицы её не дописывать,
 *     иначе на пустой базе колонка создастся дважды и обновление упадёт).
 */
export const SCHEMA_V = 4;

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

-- ═══ этап 2 (версия 4): Telegram, склад, деньги, выходные, проверка буса, сообщения клиента ═══
CREATE TABLE IF NOT EXISTS notif_log (
  key TEXT PRIMARY KEY,
  kind TEXT,
  chat TEXT,
  job_id TEXT, staff_id TEXT,
  text TEXT,
  n INTEGER NOT NULL DEFAULT 1,
  ok INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS notif_at ON notif_log(at);

CREATE TABLE IF NOT EXISTS tg_chats (
  id TEXT PRIMARY KEY,
  title TEXT,
  kind TEXT NOT NULL DEFAULT 'group',
  active INTEGER NOT NULL DEFAULT 1,
  seen_at TEXT
);

CREATE TABLE IF NOT EXISTS tg_links (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('staff','client')),
  ref_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, reset_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS stock_items (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('box','tape','film','paper','cover','label','wear','tool','other')),
  unit TEXT NOT NULL DEFAULT 'шт',
  qty REAL NOT NULL DEFAULT 0,
  min_qty REAL NOT NULL DEFAULT 0,
  price INTEGER NOT NULL DEFAULT 0,
  reusable INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS stock_moves (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES stock_items(id),
  delta REAL NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('in','job','return','writeoff','count')),
  job_id TEXT,
  note TEXT,
  price INTEGER,
  by_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS stock_moves_item ON stock_moves(item_id, at);
CREATE INDEX IF NOT EXISTS stock_moves_job ON stock_moves(job_id);

CREATE TABLE IF NOT EXISTS cash_handovers (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  amount INTEGER NOT NULL,
  note TEXT,
  by_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS cash_staff ON cash_handovers(staff_id);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  cat TEXT NOT NULL CHECK (cat IN ('fuel','materials','ads','repair','insurance','other')),
  amount INTEGER NOT NULL,
  van_id TEXT, job_id TEXT,
  note TEXT,
  by_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS expenses_date ON expenses(date);
CREATE INDEX IF NOT EXISTS expenses_job ON expenses(job_id);

CREATE TABLE IF NOT EXISTS staff_off (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'off' CHECK (kind IN ('off','vacation','sick')),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'asked' CHECK (status IN ('asked','ok','no')),
  decided_by TEXT, decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS staff_off_staff ON staff_off(staff_id, from_date);

CREATE TABLE IF NOT EXISTS van_checks (
  id TEXT PRIMARY KEY,
  van_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  job_id TEXT,
  at TEXT NOT NULL,
  odo INTEGER, fuel INTEGER,
  ok_json TEXT, missing_json TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS van_checks_van ON van_checks(van_id, at);

CREATE TABLE IF NOT EXISTS client_msgs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'msg' CHECK (kind IN ('msg','reschedule','cancel')),
  text TEXT,
  date TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  seen_at TEXT, seen_by TEXT
);
CREATE INDEX IF NOT EXISTS client_msgs_job ON client_msgs(job_id, at);
`;

/**
 * Изменения после версии 2: [версия, SQL]. Одна версия = одна запись (все её команды и отметка версии выполняются одной
 * транзакцией: либо всё, либо ничего). Команды разделять «;» + перевод строки.
 */
export const MIGRATIONS: [number, string][] = [
  [3, 'ALTER TABLE photos ADD COLUMN incident_id TEXT'],  // 06.12.2026: фото повреждения привязано к происшествию
  // 23.12.2026, этап 2: напоминания по заявкам, заметка и RODO у клиента, Telegram, сроки буса, рекламации, фото клиента,
  // оплата «из приложения», распаковка коробки клиентом, заметка клиента для бригады
  [4, `ALTER TABLE leads ADD COLUMN next_at TEXT;
ALTER TABLE leads ADD COLUMN next_note TEXT;
ALTER TABLE clients ADD COLUMN note TEXT;
ALTER TABLE clients ADD COLUMN forgotten_at TEXT;
ALTER TABLE staff ADD COLUMN tg_chat TEXT;
ALTER TABLE jobs ADD COLUMN client_tg_chat TEXT;
ALTER TABLE vans ADD COLUMN insp_until TEXT;
ALTER TABLE vans ADD COLUMN oc_until TEXT;
ALTER TABLE vans ADD COLUMN odometer INTEGER;
ALTER TABLE vans ADD COLUMN service_note TEXT;
ALTER TABLE incidents ADD COLUMN source TEXT NOT NULL DEFAULT 'crew';
ALTER TABLE incidents ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE incidents ADD COLUMN amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE incidents ADD COLUMN client_text TEXT;
UPDATE incidents SET status = 'done' WHERE resolved_at IS NOT NULL;
ALTER TABLE photos ADD COLUMN kind2 TEXT;
ALTER TABLE payments ADD COLUMN via TEXT;
ALTER TABLE boxes ADD COLUMN unpacked_at TEXT;
ALTER TABLE job_addresses ADD COLUMN client_note TEXT`],
];

/** разбить SQL на отдельные команды (без комментариев) */
export const statements = (sql: string) =>
  sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(/;\s*\n/).map((s) => s.trim().replace(/;$/, '')).filter(Boolean);
