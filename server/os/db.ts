/** MELBUS OS — общие помощники сервера: база (создаётся сама), id, даты по Варшаве, ответы API. */
import type { Env } from '../env';
import { SCHEMA, SCHEMA_V, MIGRATIONS, statements } from './schema';

export class HttpError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export const fail = (status: number, code: string): never => { throw new HttpError(status, code); };

export const ok = (data: Record<string, unknown> = {}, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ ok: true, ...data }), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

let ready: Promise<void> | null = null;
/** Таблицы создаются при первом запросе после запуска (и после обновления схемы). */
export function ensureSchema(env: Env): Promise<void> {
  if (!env.DB) fail(503, 'db_off');
  if (!ready) ready = (async () => {
    const db = env.DB!;
    let v = 0;
    try { v = Number((await db.prepare("SELECT value FROM settings WHERE key='schema_v'").first<{ value: string }>())?.value || 0); } catch { v = 0; }
    if (v >= SCHEMA_V && !MIGRATIONS.some(([n]) => n > v)) return;
    if (v < 2) await db.batch(statements(SCHEMA).map((s) => db.prepare(s)));
    for (const [n, sql] of MIGRATIONS) if (n > v) await db.batch(statements(sql).map((s) => db.prepare(s)));
    const top = Math.max(SCHEMA_V, ...MIGRATIONS.map(([n]) => n));
    await db.prepare("INSERT INTO settings(key,value) VALUES('schema_v',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(top)).run();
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

/** запись в журнал событий (сервер сам) */
export const logEvent = (env: Env, e: { job?: string | null; lead?: string | null; type: string; actor: string; payload?: unknown }) =>
  env.DB!.prepare('INSERT INTO events(id, job_id, lead_id, type, actor, payload) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), e.job || null, e.lead || null, e.type, e.actor, e.payload === undefined ? null : JSON.stringify(e.payload));
