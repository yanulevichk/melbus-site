/**
 * MELBUS OS — склад материалов (Пульт → «Склад»): остатки, приход / списание / пересчёт, списание на заказ.
 * Остаток меняется только движением (stock_moves) — так видно, кто, когда и зачем. Закупочная цена — в грошах;
 * менеджеру цены и стоимость не показываем (себестоимость видит только владелец).
 */
import type { Env } from '../env';
import { STOCK_STD } from '../../src/data/os';
import { fail, rid, str, int, num, bool, json, nowIso, ID_RE, getSetting, setSetting } from './db';
import type { Staff } from './auth';
import { norms } from './settings';

type Row = Record<string, unknown>;
const KINDS = ['box', 'tape', 'film', 'paper', 'cover', 'label', 'wear', 'tool', 'other'];
const REASONS = ['in', 'job', 'return', 'writeoff', 'count'];
const r2 = (n: number) => Math.round(n * 100) / 100;
const owner = (me: Staff) => me.role === 'owner';

/** стандартный набор заводится один раз (остатки 0); удалённое владельцем заново не появляется */
export async function ensureStock(env: Env) {
  if (await getSetting<boolean>(env, 'stock_seeded', false)) return;
  const db = env.DB!;
  await db.batch([
    ...STOCK_STD.map((s, i) => db.prepare('INSERT OR IGNORE INTO stock_items(id, code, name, kind, unit, reusable, sort) VALUES(?,?,?,?,?,?,?)')
      .bind(`k_${s.code}`, s.code, s.name.ru, s.kind, s.unit.ru, s.reusable ? 1 : 0, (i + 1) * 10)),
    setSetting(env, 'stock_seeded', true),
  ]);
}

const view = (me: Staff) => (r: Row) => {
  const low = Number(r.qty) < Number(r.min_qty);
  const o: Row = { ...r, qty: r2(Number(r.qty)), low };
  if (!owner(me)) delete o.price; else o.value = Math.round(Math.max(0, Number(r.qty)) * Number(r.price));
  return o;
};

export async function list(env: Env, me: Staff, q: URLSearchParams) {
  await ensureStock(env);
  const rows = (await env.DB!.prepare(`SELECT id, code, name, kind, unit, qty, min_qty, price, reusable, active FROM stock_items ${q.get('all') === '1' ? '' : 'WHERE active = 1'} ORDER BY active DESC, sort, name`).all<Row>()).results;
  const items = rows.map(view(me));
  return { items, low: items.filter((i) => i.low && i.active).length, ...(owner(me) ? { value: items.reduce((s, i) => s + Number(i.value || 0), 0) } : {}) };
}

export async function create(env: Env, me: Staff, b: Row) {
  await ensureStock(env);
  const name = str(b.name, 80) || fail(400, 'name');
  const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'other';
  const id = `k_${rid(8)}`, qty = num(b.qty, 0, 1e6) || 0;
  const price = owner(me) ? int(b.price, 0, 10_000_00, 0) : 0;
  await env.DB!.batch([
    env.DB!.prepare('INSERT INTO stock_items(id, name, kind, unit, qty, min_qty, price, reusable) VALUES(?,?,?,?,?,?,?,?)')
      .bind(id, name, kind, str(b.unit, 12) || 'шт', qty, num(b.min_qty, 0, 1e6) || 0, price, bool(b.reusable) ? 1 : 0),
    ...(qty ? [env.DB!.prepare("INSERT INTO stock_moves(id, item_id, delta, reason, note, price, by_id) VALUES(?,?,?,'count',?,?,?)").bind(crypto.randomUUID(), id, qty, 'Начальный остаток', price, me.id)] : []),
  ]);
  return id;
}

export async function patch(env: Env, me: Staff, id: string, b: Row) {
  const sets: string[] = [], args: unknown[] = [];
  const set = (c: string, v: unknown) => { sets.push(`${c} = ?`); args.push(v); };
  if (b.name !== undefined) set('name', str(b.name, 80) || fail(400, 'name'));
  if (b.kind !== undefined) set('kind', KINDS.includes(String(b.kind)) ? b.kind : fail(400, 'kind'));
  if (b.unit !== undefined) set('unit', str(b.unit, 12) || 'шт');
  if (b.min_qty !== undefined) set('min_qty', num(b.min_qty, 0, 1e6) ?? fail(400, 'min_qty'));
  if (b.price !== undefined) { if (!owner(me)) fail(403, 'role'); set('price', int(b.price, 0, 10_000_00, -1) < 0 ? fail(400, 'price') : int(b.price, 0, 10_000_00, 0)); }
  if (b.reusable !== undefined) set('reusable', bool(b.reusable) ? 1 : 0);
  if (b.active !== undefined) set('active', bool(b.active) ? 1 : 0);
  if (!sets.length) return;
  const r = await env.DB!.prepare(`UPDATE stock_items SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (!r.meta.changes) fail(404, 'not_found');
  if (b.min_qty !== undefined) await relow(env, id);
}

/** остаток вернулся выше минимума → напоминание «мало на складе» сможет прийти снова */
const relow = (env: Env, id: string) =>
  env.DB!.prepare('DELETE FROM notif_log WHERE key = ?1 AND EXISTS (SELECT 1 FROM stock_items WHERE id = ?2 AND qty >= min_qty)').bind(`stock:${id}`, id).run();

/** движение: in / return — плюс, job / writeoff — минус, count — пересчёт (qty — сколько есть на самом деле) */
export async function move(env: Env, me: Staff, id: string, b: Row) {
  const it = await env.DB!.prepare('SELECT qty, price FROM stock_items WHERE id = ?').bind(id).first<{ qty: number; price: number }>();
  if (!it) fail(404, 'not_found');
  const reason = REASONS.includes(String(b.reason)) ? String(b.reason) : fail(400, 'reason');
  let delta: number;
  if (reason === 'count' && b.qty !== undefined) delta = (num(b.qty, 0, 1e6) ?? fail(400, 'qty')) - it!.qty;
  else {
    delta = num(b.delta, -1e6, 1e6) ?? fail(400, 'delta');
    if ((reason === 'in' || reason === 'return') && delta < 0) fail(400, 'delta');
    if (reason === 'job' || reason === 'writeoff') delta = -Math.abs(delta);   // списание: знак ставит сервер
  }
  if (!delta && reason !== 'count') fail(400, 'delta');
  const job = b.job ? (ID_RE.test(String(b.job)) ? String(b.job) : fail(400, 'job')) : null;
  if (job && !(await env.DB!.prepare('SELECT 1 AS x FROM jobs WHERE id = ?').bind(job).first())) fail(404, 'job');
  if (reason === 'job' && !job) fail(400, 'job');
  const mid = crypto.randomUUID();
  const res = await env.DB!.batch([
    env.DB!.prepare('INSERT INTO stock_moves(id, item_id, delta, reason, job_id, note, price, by_id) VALUES(?,?,?,?,?,?,?,?)').bind(mid, id, r2(delta), reason, job, str(b.note, 300) || null, it!.price, me.id),
    env.DB!.prepare('UPDATE stock_items SET qty = ROUND(qty + ?, 2) WHERE id = ? RETURNING qty').bind(r2(delta), id),
  ]);
  await relow(env, id);
  return { id: mid, qty: (res[1].results[0] as { qty: number })?.qty ?? it!.qty + delta };
}

export async function moves(env: Env, me: Staff, q: URLSearchParams) {
  const where: string[] = [], args: unknown[] = [];
  if (q.get('item')) { where.push('m.item_id = ?'); args.push(q.get('item')); }
  if (q.get('job')) { where.push('m.job_id = ?'); args.push(q.get('job')); }
  const rows = (await env.DB!.prepare(`SELECT m.id, m.item_id, i.name AS item_name, i.unit, m.delta, m.reason, m.job_id, m.note, m.price, m.by_id AS by, s.name AS by_name, m.at
      FROM stock_moves m JOIN stock_items i ON i.id = m.item_id LEFT JOIN staff s ON s.id = m.by_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.at DESC LIMIT ?`).bind(...args, int(q.get('limit'), 1, 500, 200)).all<Row>()).results;
  return owner(me) ? rows : rows.map(({ price, ...r }) => r);
}

/* ---------- материалы заказа ---------- */
interface Item { id: string; code: string | null; name: string; kind: string; unit: string; price: number; reusable: number; active: number }
export const stockItems = async (env: Env) => { await ensureStock(env); return (await env.DB!.prepare('SELECT id, code, name, kind, unit, price, reusable, active FROM stock_items ORDER BY sort, name').all<Item>()).results; };

/** найти позицию склада по тому, что прислала бригада: item_id, code или kind (первая активная позиция этого вида) */
export const resolveItem = (list: Item[], x: Row) =>
  list.find((i) => i.id === x.item_id) || list.find((i) => i.code && i.code === x.code && i.active) || list.find((i) => i.kind === x.kind && i.active) || null;

/** уже списано на заказ: позиция → количество (списания минус возвраты) и стоимость */
async function written(env: Env, job: string) {
  const rows = (await env.DB!.prepare(`SELECT m.item_id, -SUM(m.delta) AS qty, -SUM(m.delta * COALESCE(NULLIF(m.price, 0), i.price)) AS cost
      FROM stock_moves m JOIN stock_items i ON i.id = m.item_id WHERE m.job_id = ? AND m.reason IN ('job','return') GROUP BY m.item_id`).bind(job).all<{ item_id: string; qty: number; cost: number }>()).results;
  return new Map(rows.map((r) => [r.item_id, { qty: r2(r.qty), cost: Math.round(r.cost) }]));
}

/** стоимость материалов по заказам (факт списаний) — для план/факта и отчётов. Заказа нет в ответе → списаний не было. */
export async function materialCosts(env: Env, jobIds?: string[]) {
  const rows = (await env.DB!.prepare(`SELECT m.job_id, -SUM(m.delta * COALESCE(NULLIF(m.price, 0), i.price)) AS cost FROM stock_moves m JOIN stock_items i ON i.id = m.item_id
      WHERE m.job_id IS NOT NULL AND m.reason IN ('job','return') ${jobIds?.length === 1 ? 'AND m.job_id = ?' : ''} GROUP BY m.job_id`).bind(...(jobIds?.length === 1 ? jobIds : [])).all<{ job_id: string; cost: number }>()).results;
  return new Map(rows.map((r) => [r.job_id, Math.max(0, Math.round(r.cost))]));
}

/** последнее событие бригадира «сколько ушло материалов» */
async function crewReport(env: Env, job: string, list: Item[]) {
  const e = await env.DB!.prepare(`SELECT e.payload, e.at_client, e.at_server, s.name FROM events e LEFT JOIN staff s ON s.id = e.actor
      WHERE e.job_id = ? AND e.type = 'materials' AND e.error IS NULL ORDER BY COALESCE(e.at_client, e.at_server) DESC LIMIT 1`).bind(job).first<{ payload: string; at_client: string | null; at_server: string; name: string | null }>();
  if (!e) return null;
  const got = new Map<string, number>();
  for (const x of json<{ items?: Row[] }>(e.payload, {}).items || []) {
    const it = resolveItem(list, x), n = num(x.qty, 0, 100000);
    if (it && n) got.set(it.id, r2((got.get(it.id) || 0) + n));
  }
  return { at: e.at_client || e.at_server, by_name: e.name, items: got };
}

/** GET crm/jobs/<id>/materials — что списать: число бригадира, иначе коробки по счёту и расходники по нормам */
export async function jobMaterials(env: Env, me: Staff, job: string) {
  const db = env.DB!;
  const j = await db.prepare(`SELECT j.id, (SELECT COUNT(*) FROM boxes b WHERE b.job_id = j.id) AS boxes, (SELECT COALESCE(SUM(i.qty), 0) FROM job_items i WHERE i.job_id = j.id) AS things FROM jobs j WHERE j.id = ?`)
    .bind(job).first<{ id: string; boxes: number; things: number }>();
  if (!j) fail(404, 'not_found');
  const list = await stockItems(env), done = await written(env, job), crew = await crewReport(env, job, list), nm = await norms(env);
  const rows: Row[] = [];
  for (const it of list) {
    const w = done.get(it.id);
    let qty = 0, src = '';
    if (crew?.items.has(it.id)) { qty = crew.items.get(it.id)!; src = 'crew'; }
    else if (it.code === 'box_std' && j!.boxes) { qty = j!.boxes; src = 'boxes'; }
    else if (it.code && nm[it.code] && !it.reusable) { qty = r2((nm[it.code].box || 0) * j!.boxes + (nm[it.code].item || 0) * j!.things); src = qty ? 'norm' : ''; }
    if (!qty && !w) continue;
    if (!it.active && !w) continue;
    rows.push({ item_id: it.id, code: it.code, name: it.name, kind: it.kind, unit: it.unit, qty, src: src || null, written: w?.qty || 0,
      ...(owner(me) ? { price: it.price, cost: w?.cost || 0 } : {}) });
  }
  return {
    boxes: j!.boxes, things: j!.things, written: done.size > 0, items: rows,
    crew: crew ? { at: crew.at, by_name: crew.by_name, items: [...crew.items].map(([item_id, qty]) => ({ item_id, qty })) } : null,
    ...(owner(me) ? { cost: [...done.values()].reduce((s, x) => s + x.cost, 0) } : {}),
  };
}

/** POST crm/jobs/<id>/materials { items:[{item_id, qty}] } — на заказе должно быть списано ровно qty (разницу сервер дописывает сам) */
export async function jobWriteOff(env: Env, me: Staff, job: string, b: Row) {
  const db = env.DB!;
  if (!(await db.prepare('SELECT 1 AS x FROM jobs WHERE id = ?').bind(job).first())) fail(404, 'not_found');
  const want = Array.isArray(b.items) ? (b.items as Row[]).slice(0, 100) : fail(400, 'items');
  const list = await stockItems(env), done = await written(env, job);
  const st: D1PreparedStatement[] = [];
  const touched: string[] = [];
  for (const x of want) {
    const it = list.find((i) => i.id === x.item_id) || fail(400, 'item');
    const qty = num(x.qty, 0, 100000) ?? fail(400, 'qty');
    const diff = r2(qty - (done.get(it.id)?.qty || 0));   // > 0 — дописать списание, < 0 — вернуть лишнее
    if (!diff) continue;
    st.push(db.prepare('INSERT INTO stock_moves(id, item_id, delta, reason, job_id, note, price, by_id) VALUES(?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), it.id, -diff, diff > 0 ? 'job' : 'return', job, str(b.note, 300) || null, it.price, me.id));
    st.push(db.prepare('UPDATE stock_items SET qty = ROUND(qty - ?, 2) WHERE id = ?').bind(diff, it.id));
    touched.push(it.id);
  }
  if (st.length) {
    st.push(db.prepare('INSERT INTO events(id, job_id, type, actor, payload) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(), job, 'materials_written', me.id, JSON.stringify({ n: touched.length })));
    await db.batch(st);
    // остаток вернулся выше минимума → напоминание «мало на складе» сможет прийти снова (одной командой на все позиции)
    await db.prepare(`DELETE FROM notif_log WHERE key IN (SELECT 'stock:' || i.id FROM stock_items i WHERE i.qty >= i.min_qty AND i.id IN (SELECT value FROM json_each(?)))`).bind(JSON.stringify(touched)).run();
  }
  return { moves: touched.length, at: nowIso() };
}

/** позиции ниже минимума (для «Сегодня» и напоминания) */
export const lowItems = async (env: Env) =>
  (await env.DB!.prepare('SELECT id, name, unit, qty, min_qty FROM stock_items WHERE active = 1 AND qty < min_qty ORDER BY sort, name').all<{ id: string; name: string; unit: string; qty: number; min_qty: number }>()).results;

/** материалы для приложения бригады (GET app/kit): названия на 4 языках для стандартных позиций */
export async function crewMaterials(env: Env) {
  const list = (await stockItems(env)).filter((i) => i.active && !i.reusable && i.kind !== 'label');
  return list.map((i) => {
    const std = STOCK_STD.find((s) => s.code === i.code);
    const same = (t: string) => ({ ru: t, pl: t, uk: t, en: t });
    return { id: i.id, code: i.code, kind: i.kind, name: std ? std.name : same(i.name), unit: std ? std.unit : same(i.unit) };
  });
}
