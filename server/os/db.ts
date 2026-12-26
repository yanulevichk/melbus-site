/** MELBUS OS — общие помощники сервера: база (создаётся сама), id, даты по Варшаве, ответы API. */
import type { Env } from '../env';
import { SCHEMA, SCHEMA_V, MIGRATIONS, statements } from './schema';

export class HttpError extends Error {
  constructor(public status: number, public code: string, public detail?: string) { super(code); }
}
/** ошибка для клиента API: { ok:false, error: code, detail? } */
export const fail = (status: number, code: string, detail?: string): never => { throw new HttpError(status, code, detail); };

export const ok = (data: Record<string, unknown> = {}, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ ok: true, ...data }), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

let ready: Promise<void> | null = null;
const readV = async (db: D1Database) => {
  try { return Number((await db.prepare("SELECT value FROM settings WHERE key='schema_v'").first<{ value: string }>())?.value || 0); } catch { return 0; }
};
/**
 * Таблицы создаются при первом запросе после запуска (и после обновления схемы).
 * SCHEMA — только CREATE … IF NOT EXISTS, поэтому выполняется при любом обновлении (добавляет новые таблицы, старые не трогает).
 * Каждая запись MIGRATIONS идёт одной транзакцией вместе с отметкой версии: упала — база осталась на прежней версии целиком.
 */
export function ensureSchema(env: Env): Promise<void> {
  if (!env.DB) fail(503, 'db_off');
  if (!ready) ready = (async () => {
    const db = env.DB!;
    const top = Math.max(SCHEMA_V, ...MIGRATIONS.map(([n]) => n));
    const v = await readV(db);
    if (v >= top) return;
    const mark = (n: number) => db.prepare("INSERT INTO settings(key,value) VALUES('schema_v',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(n));
    await db.batch(statements(SCHEMA).map((s) => db.prepare(s)));
    for (const [n, sql] of [...MIGRATIONS].sort((a, b) => a[0] - b[0])) {
      if (n <= v) continue;
      try { await db.batch([...statements(sql).map((s) => db.prepare(s)), mark(n)]); }
      catch (e) { if ((await readV(db)) < n) throw e; }   // то же обновление успел сделать соседний запрос
    }
    await mark(top).run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

/* ---------- id и время ---------- */
const AZ = 'abcdefghijkmnpqrstuvwxyz23456789';
export const rid = (n = 12, abc = AZ) => {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, (b) => abc[b % abc.length]).join('');
};
export const BOX_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const BOX_RE = /^MB-[A-HJ-NP-Z2-9]{5}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ID_RE = /^[A-Za-z0-9_-]{4,40}$/;
export const nowIso = () => new Date().toISOString();

/** дата YYYY-MM-DD по Варшаве (плюс сдвиг в днях) */
export const warsawDate = (shiftDays = 0, d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(d.getTime() + shiftDays * 864e5));

const WPARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const wparts = (d: Date) => Object.fromEntries(WPARTS.formatToParts(d).map((p) => [p.type, Number(p.value)])) as Record<string, number>;
/** час (0–23) и минута по Варшаве */
export const warsawHour = (d = new Date()) => wparts(d).hour;
/** насколько Варшава впереди UTC в этот момент, мс (зима +1 ч, лето +2 ч) */
const warsawOffset = (d: Date) => { const p = wparts(d); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000; };
/** полночь по Варшаве для даты YYYY-MM-DD → момент в UTC (ISO) */
export const warsawStart = (date: string) => { const g = Date.parse(`${date}T00:00:00Z`); return new Date(g - warsawOffset(new Date(g))).toISOString(); };
/** дата + n дней (YYYY-MM-DD) */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** период дат по Варшаве → границы в UTC: [начало первого дня, начало дня после последнего) */
export const warsawRange = (from: string, to: string): [string, string] => [warsawStart(from), warsawStart(addDays(to, 1))];
/** сколько дней от даты a до даты b */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
/** дата для людей: 24.12.2026 */
export const dmy = (date: string | null | undefined) => (date && /^\d{4}-\d{2}-\d{2}/.test(date) ? `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}` : '');
/** время по Варшаве для сообщений: 14:05 */
export const warsawTime = (iso: string | Date) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

/** номер заказа по порядку в месяце: MB-2612-014 */
export async function nextJobId(env: Env) {
  const ym = warsawDate().slice(2, 7).replace('-', '');
  const key = `seq:job:${ym}`;
  const row = await env.DB!.prepare(
    "INSERT INTO settings(key,value) VALUES(?, '1') ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value",
  ).bind(key).first<{ value: string }>();
  return `MB-${ym}-${String(row?.value || 1).padStart(3, '0')}`;
}

/* ---------- проверка входящих данных ---------- */
export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const int = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : def;
};
export const num = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : null;
};
export const bool = (v: unknown) => v === true || v === 1 || v === '1';
export const isoOr = (v: unknown, def: string) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) && v.length <= 40 ? new Date(v).toISOString() : def);
export const dateOr = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
export const LANGS = ['pl', 'en', 'ru', 'uk'] as const;
export type Lang = (typeof LANGS)[number];
export const lang = (v: unknown, def: Lang = 'pl'): Lang => (LANGS.includes(v as Lang) ? (v as Lang) : def);
/** телефон: только цифры и ведущий +, польский номер без кода → +48 */
export const phoneNorm = (v: unknown) => {
  let p = str(v, 40).replace(/[^\d+]/g, '');
  if (/^\d{9}$/.test(p)) p = `+48${p}`;
  if (/^00\d+/.test(p)) p = `+${p.slice(2)}`;
  return /^\+?\d{7,15}$/.test(p) ? p : '';
};
export const json = <T>(s: string | null | undefined, def: T): T => { try { return s ? (JSON.parse(s) as T) : def; } catch { return def; } };

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return fail(400, 'bad_json'); }
}

/* ---------- настройки (settings: ключ → JSON) ---------- */
export async function getSetting<T>(env: Env, key: string, def: T): Promise<T> {
  const r = await env.DB!.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return r ? json<T>(r.value, def) : def;
}
export const setSetting = (env: Env, key: string, value: unknown) =>
  env.DB!.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value));

/** не чаще max раз за период (счётчик в базе): иначе 429 limit */
export async function rateLimit(env: Env, key: string, max: number, seconds: number) {
  const now = nowIso(), next = new Date(Date.now() + seconds * 1000).toISOString();
  const r = await env.DB!.prepare(`INSERT INTO rate_limits(key, n, reset_at) VALUES(?1, 1, ?3) ON CONFLICT(key) DO UPDATE SET
      n = CASE WHEN reset_at <= ?2 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at <= ?2 THEN ?3 ELSE reset_at END RETURNING n`)
    .bind(key, now, next).first<{ n: number }>();
  if ((r?.n || 1) > max) fail(429, 'limit');
}

/* ---------- бюджет обращений к базе ---------- */
/**
 * Cloudflare (бесплатный тариф) даёт 50 обращений к базе на один запрос. Считаем каждую команду, в том числе каждую команду пакета
 * (batch) — по самому строгому счёту. LIMIT оставляет запас. Счётчик ставится на запрос не всегда (см. router.ts):
 * в проверке (OS_TEST=1 — тогда он уходит в заголовке x-db-q), у приёма событий бригады и у планировщика — им он нужен, чтобы остановиться вовремя.
 */
export const LIMIT = 45;
export type Budget = NonNullable<Env['Q']>;
/** обёртка базы: каждая подготовленная команда = одно обращение (в этом коде команда готовится ровно под одно выполнение) */
export function counted(db: D1Database, q: Budget): D1Database {
  return {
    prepare: (sql: string) => { q.n++; return db.prepare(sql); },
    batch: (list: D1PreparedStatement[]) => db.batch(list),
    exec: (sql: string) => { q.n++; return db.exec(sql); },
    dump: () => db.dump(),
  } as unknown as D1Database;
}
/** сколько обращений ещё можно сделать в этом запросе (с учётом отложенных сообщений, которые ещё не отправлены) */
export const budgetLeft = (env: Env, cap = LIMIT) => (env.Q ? cap - env.Q.n - env.Q.pending * LATER_COST : Infinity);
/** запас на одно отложенное сообщение Telegram: прочитать получателя, записать в журнал, отметить результат */
const LATER_COST = 4;

/** функции сайта вне /api/os (заявка, оферта): в проверке (OS_TEST=1) — тот же счётчик и заголовок x-db-q; в работе — ничего лишнего */
export async function measured(env: Env, run: (env: Env) => Promise<Response>): Promise<Response> {
  if (env.OS_TEST !== '1' || !env.DB) return run(env);
  const q: Budget = { n: 0, pending: 0, tasks: null };
  const res = await run(Object.assign(Object.create(env), { DB: counted(env.DB, q), Q: q }) as Env);
  res.headers.set('x-db-q', String(q.n));
  return res;
}

/** доделать после ответа (Telegram и т. п.): не задерживает и не ломает запрос пользователя */
export function later(env: Env, work: () => Promise<unknown>) {
  const q = env.Q;
  if (q) q.pending++;
  const p = (async () => { try { await work(); } catch (e) { console.error('later', e instanceof Error ? e.message : e); } finally { if (q) q.pending--; } })();
  if (q?.tasks) q.tasks.push(p);   // в проверке ответ ждёт отложенную работу, чтобы счётчик в заголовке был полным
  if (env.CTX) env.CTX.waitUntil(p);
  return p;
}

/** запись в журнал событий (сервер сам) */
export const logEvent = (env: Env, e: { job?: string | null; lead?: string | null; type: string; actor: string; payload?: unknown }) =>
  env.DB!.prepare('INSERT INTO events(id, job_id, lead_id, type, actor, payload) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), e.job || null, e.lead || null, e.type, e.actor, e.payload === undefined ? null : JSON.stringify(e.payload));
