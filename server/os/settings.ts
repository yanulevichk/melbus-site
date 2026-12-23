/**
 * MELBUS OS — настройки фирмы (Пульт → «Настройки», только владелец) и публичная часть для приложений (GET public).
 * Хранятся в таблице settings: ключ → JSON. Пока поле не задано — в приложениях его блок скрыт (данные фирмы не выдумываем).
 */
import type { Env } from '../env';
import { STOCK_NORMS, STOCK_STD } from '../../src/data/os';
import { fail, str, int, num, phoneNorm, getSetting, setSetting } from './db';
import type { Staff } from './auth';

type Row = Record<string, unknown>;

export interface Company { name?: string; phone?: string; whatsapp?: string; email?: string }
export interface Pay { account?: string; account_name?: string; blik_phone?: string; deposit_pct: number; deposit_min: number }
export interface Rates { staff_cost_hour: number; fuel_km: number; km_per_job_extra: number }
export interface Capacity { jobs_per_day: number }
export interface Tg { chat_id?: string; chat_title?: string; webhook?: boolean; bot?: string; bot_name?: string }
export type Norms = Record<string, { box?: number; item?: number }>;

export const DEF = {
  pay: { deposit_pct: 20, deposit_min: 20000 } as Pay,
  rates: { staff_cost_hour: 4000, fuel_km: 60, km_per_job_extra: 10 } as Rates,
  capacity: { jobs_per_day: 0 } as Capacity,   // 0 — не задано (расписание не помечает перегруз)
};
/** ключи, которые меняет владелец через PATCH crm/settings (tg — только через crm/tg/*) */
const KEYS = ['company', 'pay', 'review_url', 'rates', 'capacity', 'stock_norms'] as const;
/** финансовые ключи: менеджеру не показываем */
const OWNER_ONLY = ['rates'];

export const company = (env: Env) => getSetting<Company>(env, 'company', {});
export const pay = async (env: Env): Promise<Pay> => ({ ...DEF.pay, ...(await getSetting<Partial<Pay>>(env, 'pay', {})) });
export const rates = async (env: Env): Promise<Rates> => ({ ...DEF.rates, ...(await getSetting<Partial<Rates>>(env, 'rates', {})) });
export const capacity = async (env: Env): Promise<Capacity> => ({ ...DEF.capacity, ...(await getSetting<Partial<Capacity>>(env, 'capacity', {})) });
export const tgSet = (env: Env) => getSetting<Tg>(env, 'tg', {});
export const norms = async (env: Env): Promise<Norms> => ({ ...STOCK_NORMS, ...(await getSetting<Norms>(env, 'stock_norms', {})) });
/** бот подключён: есть токен, имя бота известно, адрес для сообщений (webhook) поставлен */
export const tgOn = async (env: Env) => { const t = await tgSet(env); return env.TELEGRAM_BOT_TOKEN && t.bot && t.webhook ? t.bot : ''; };

/** +48 600 111 222 */
export const phoneNice = (p: string) => (/^\+48\d{9}$/.test(p) ? `+48 ${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : p);

async function all(env: Env) {
  const rows = (await env.DB!.prepare(`SELECT key, value FROM settings WHERE key IN ('company','pay','review_url','rates','capacity','tg','stock_norms','last_tick')`).all<{ key: string; value: string }>()).results;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const j = <T>(k: string, def: T): T => { try { return m.has(k) ? (JSON.parse(m.get(k)!) as T) : def; } catch { return def; } };
  return {
    company: j<Company>('company', {}), pay: { ...DEF.pay, ...j<Partial<Pay>>('pay', {}) }, review_url: j<string>('review_url', ''),
    rates: { ...DEF.rates, ...j<Partial<Rates>>('rates', {}) }, capacity: { ...DEF.capacity, ...j<Partial<Capacity>>('capacity', {}) },
    tg: j<Tg>('tg', {}), stock_norms: { ...STOCK_NORMS, ...j<Norms>('stock_norms', {}) }, last_tick: j<string | null>('last_tick', null),
  };
}

/** что уже настроено (мастер первого запуска в Пульте) */
export async function setupState(env: Env) {
  const db = env.DB!;
  const [c, t, st, v, sk] = await db.batch([
    db.prepare("SELECT value FROM settings WHERE key = 'company'"),
    db.prepare("SELECT value FROM settings WHERE key = 'tg'"),
    db.prepare("SELECT COUNT(*) AS n FROM staff WHERE active = 1 AND role IN ('lead','mover','packer','driver')"),
    db.prepare('SELECT COUNT(*) AS n FROM vans WHERE active = 1'),
    db.prepare('SELECT COUNT(*) AS n FROM stock_items WHERE qty > 0'),
  ]);
  const parse = <T>(r: unknown, def: T): T => { try { return r ? (JSON.parse((r as { value: string }).value) as T) : def; } catch { return def; } };
  const comp = parse<Company>(c.results[0], {}), tg = parse<Tg>(t.results[0], {});
  const n = (r: { results: unknown[] }) => Number((r.results[0] as { n: number })?.n || 0);
  const s = { phone: !!comp.phone, telegram: !!(env.TELEGRAM_BOT_TOKEN && tg.webhook && (env.TELEGRAM_CHAT_ID || tg.chat_id)), staff: n(st) > 0, vans: n(v) > 0, stock: n(sk) > 0 };
  return { ...s, done: Object.values(s).every(Boolean) };
}

export async function settingsGet(env: Env, me: Staff) {
  const s = await all(env) as Row;
  if (me.role !== 'owner') for (const k of OWNER_ONLY) delete s[k];
  return {
    settings: s, last_tick: s.last_tick, tg_token: !!env.TELEGRAM_BOT_TOKEN, tg_env_chat: !!env.TELEGRAM_CHAT_ID,
    norm_items: STOCK_STD.filter((i) => !i.reusable).map((i) => ({ code: i.code, name: i.name.ru, unit: i.unit.ru })),
    ...(me.role === 'owner' ? { setup: await setupState(env) } : {}),
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean: Record<(typeof KEYS)[number], (v: unknown, old: unknown) => unknown> = {
  company(v, old) {
    const b = (v && typeof v === 'object' ? v : fail(400, 'company')) as Row, o = { ...(old as Company) };
    if (b.name !== undefined) o.name = str(b.name, 80) || undefined;
    for (const k of ['phone', 'whatsapp'] as const) if (b[k] !== undefined) {
      const p = str(b[k], 40) ? phoneNorm(b[k]) || fail(400, 'phone') : '';
      o[k] = p || undefined;
    }
    if (b.email !== undefined) { const e = str(b.email, 120); if (e && !EMAIL_RE.test(e)) fail(400, 'email'); o.email = e || undefined; }
    return o;
  },
  pay(v, old) {
    const b = (v && typeof v === 'object' ? v : fail(400, 'pay')) as Row, o = { ...DEF.pay, ...(old as Partial<Pay>) };
    if (b.account !== undefined) {
      let a = str(b.account, 60).replace(/[\s-]/g, '').toUpperCase();
      if (/^\d{26}$/.test(a)) a = `PL${a}`;
      if (a && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(a)) fail(400, 'account');
      o.account = a || undefined;
    }
    if (b.account_name !== undefined) o.account_name = str(b.account_name, 80) || undefined;
    if (b.blik_phone !== undefined) o.blik_phone = (str(b.blik_phone, 40) ? phoneNorm(b.blik_phone) || fail(400, 'phone') : '') || undefined;
    if (b.deposit_pct !== undefined) o.deposit_pct = int(b.deposit_pct, 0, 100, -1) < 0 ? fail(400, 'deposit_pct') : int(b.deposit_pct, 0, 100, 20);
    if (b.deposit_min !== undefined) o.deposit_min = int(b.deposit_min, 0, 10_000_00, -1) < 0 ? fail(400, 'deposit_min') : int(b.deposit_min, 0, 10_000_00, 20000);
    return o;
  },
  review_url(v) {
    const u = str(v, 300);
    if (u && !/^https:\/\/[^\s]+$/.test(u)) fail(400, 'review_url');
    return u;
  },
  rates(v, old) {
    const b = (v && typeof v === 'object' ? v : fail(400, 'rates')) as Row, o = { ...DEF.rates, ...(old as Partial<Rates>) };
    for (const [k, max] of [['staff_cost_hour', 100000], ['fuel_km', 10000], ['km_per_job_extra', 1000]] as const) if (b[k] !== undefined) {
      const n = int(b[k], 0, max, -1);
      if (n < 0) fail(400, k);
      o[k] = n;
    }
    return o;
  },
  capacity(v, old) {
    const b = (v && typeof v === 'object' ? v : fail(400, 'capacity')) as Row, o = { ...DEF.capacity, ...(old as Partial<Capacity>) };
    if (b.jobs_per_day !== undefined) { const n = int(b.jobs_per_day, 0, 100, -1); if (n < 0) fail(400, 'jobs_per_day'); o.jobs_per_day = n; }
    return o;
  },
  stock_norms(v, old) {
    const b = (v && typeof v === 'object' ? v : fail(400, 'stock_norms')) as Record<string, Row | null>, o = { ...(old as Norms) };
    for (const [code, x] of Object.entries(b).slice(0, 60)) {
      if (!/^[a-z0-9_]{1,30}$/.test(code)) fail(400, 'stock_norms');
      if (!x || typeof x !== 'object') { delete o[code]; continue; }
      const box = num(x.box, 0, 1000), item = num(x.item, 0, 1000);
      o[code] = { ...(box ? { box } : {}), ...(item ? { item } : {}) };
    }
    return o;
  },
};

/** PATCH crm/settings { ключ: значение } — объект дополняет сохранённое (переданные поля заменяются, '' — очистить поле) */
export async function settingsPatch(env: Env, b: Row) {
  const keys = Object.keys(b);
  if (!keys.length) return;
  if (keys.some((k) => !(KEYS as readonly string[]).includes(k))) fail(400, 'key');
  const st: D1PreparedStatement[] = [];
  for (const k of keys as (typeof KEYS)[number][]) st.push(setSetting(env, k, clean[k](b[k], await getSetting<unknown>(env, k, k === 'review_url' ? '' : {}))));
  await env.DB!.batch(st);
}

/** GET public — без входа: контакты фирмы, отзыв, бот, реквизиты для задатка. Только заполненное. */
export async function publicInfo(env: Env) {
  const s = await all(env);
  const out: Row = {};
  const c = s.company;
  if (c.name) out.name = c.name;
  if (c.phone) { out.phone = phoneNice(c.phone); out.phone_href = `tel:${c.phone}`; }
  if (c.whatsapp) out.whatsapp = `https://wa.me/${c.whatsapp.replace(/\D/g, '')}`;
  if (c.email) out.email = c.email;
  if (s.review_url) out.review_url = s.review_url;
  if (env.TELEGRAM_BOT_TOKEN && s.tg.bot && s.tg.webhook) out.tg_bot = s.tg.bot;
  if (s.pay.account || s.pay.blik_phone) out.pay = {
    ...(s.pay.account ? { account: s.pay.account, account_name: s.pay.account_name || c.name || '' } : {}),
    ...(s.pay.blik_phone ? { blik_phone: phoneNice(s.pay.blik_phone) } : {}),
    deposit_pct: s.pay.deposit_pct, deposit_min: s.pay.deposit_min,
  };
  return out;
}
