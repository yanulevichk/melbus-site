/**
 * MELBUS OS — деньги (Пульт → «Деньги», «Отчёты»): оплаты, долги, наличные у бригадиров, расходы, зарплатная ведомость,
 * прибыль заказов, нормы времени, выгрузки CSV. Все суммы — в грошах.
 * Права: менеджер видит выручку и оплаты; прибыль, себестоимость, расходы, ставки и ведомость — только владелец
 * (сервер вырезает эти поля из ответа, а не прячет их в интерфейсе).
 */
import type { Env } from '../env';
import { BOX_MAT, route } from '../../src/data/move';
import { STAGES } from '../../src/data/os';
import { cleanMove, type MovePayload } from '../move';
import { fail, rid, str, int, dateOr, json, warsawDate, warsawRange, ID_RE } from './db';
import type { Staff } from './auth';
import type { JobFull } from './jobs';
import { rates, type Rates } from './settings';
import { materialCosts } from './stock';
import { sessions } from './people';

type Row = Record<string, unknown>;
type Q = URLSearchParams;
export const VAT = 0.23;
const owner = (me: Staff) => me.role === 'owner';
const period = (q: Q) => {
  const from = dateOr(q.get('from')) || `${warsawDate().slice(0, 7)}-01`, to = dateOr(q.get('to')) || warsawDate();
  return { from, to, range: warsawRange(from, to) };
};
const PAID = "COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0)";

/* ---------- план / факт и прибыль заказа ---------- */
export interface Costs { cost: Map<string, number>; mat: Map<string, number>; exp: Map<string, number>; rates: Rates }
export async function loadCosts(env: Env): Promise<Costs> {
  const db = env.DB!;
  const [st, ex] = await db.batch([
    db.prepare('SELECT id, cost_hour FROM staff'),
    db.prepare('SELECT job_id, SUM(amount) AS s FROM expenses WHERE job_id IS NOT NULL GROUP BY job_id'),
  ]);
  return {
    cost: new Map((st.results as Row[]).map((s) => [String(s.id), Number(s.cost_hour)])),
    exp: new Map((ex.results as Row[]).map((e) => [String(e.job_id), Number(e.s)])),
    mat: await materialCosts(env), rates: await rates(env),
  };
}
/** км между адресами заказа (по форме «Что у вас дома»); адреса не из подсказок → null */
export const routeKm = (move: MovePayload | null) => { try { const r = move ? route(cleanMove(move)) : null; return r ? Math.round(r.ab) : null; } catch { return null; } };

/** то, что нужно для план/факта одного заказа (из полной карточки или из сводного запроса по многим заказам) */
export interface Facts {
  id: string; total: number; paid: number; plan_hours: number | null; vans_needed: number | null; route_km: number | null;
  t0: string | null; t1: string | null; crew: { staff_id: string; van_id: string | null }[]; boxes: number;
}
export function factsOf(j: JobFull): Facts {
  const t = j.stages.flatMap((s) => [s.started_at, s.ended_at]).filter(Boolean).map((x) => Date.parse(String(x)));
  return { id: String(j.id), total: j.total, paid: j.paid, plan_hours: j.plan_hours as number | null, vans_needed: j.vans_needed as number | null, route_km: j.route_km,
    t0: t.length >= 2 ? new Date(Math.min(...t)).toISOString() : null, t1: t.length >= 2 ? new Date(Math.max(...t)).toISOString() : null,
    crew: (j.crew as Row[]).map((c) => ({ staff_id: String(c.staff_id), van_id: (c.van_id as string | null) || null })), boxes: (j.boxes as Row[]).length };
}

/**
 * План / факт: время от первого шага до последнего × люди. Прибыль = выручка без VAT − люди − материалы − топливо − расходы заказа.
 * Материалы: фактическое списание со склада × закупочная цена; списаний нет — расчётно (коробки × BOX_MAT).
 * Топливо: fuel_km × (км маршрута + km_per_job_extra) × бусов.
 */
export function planFact(j: Facts, c: Costs) {
  const hours = j.t0 && j.t1 ? Math.max(0, Date.parse(j.t1) - Date.parse(j.t0)) / 3.6e6 : 0;
  const labour = Math.round(hours * j.crew.reduce((s, x) => s + (c.cost.get(x.staff_id) ?? c.rates.staff_cost_hour), 0));
  const fact = c.mat.has(j.id);
  const material = fact ? c.mat.get(j.id)! : j.boxes * BOX_MAT * 100;
  const vans = Math.max(1, new Set(j.crew.map((x) => x.van_id).filter(Boolean)).size || Number(j.vans_needed) || 1);
  const fuel = Math.round(c.rates.fuel_km * ((j.route_km || 0) + c.rates.km_per_job_extra) * vans);
  const expenses = c.exp.get(j.id) || 0;
  // MELBUS — плательщик VAT: прибыль считаем от выручки без VAT (услуги переезда — 23 %)
  const net = Math.round(j.total / (1 + VAT));
  return { plan_hours: j.plan_hours, fact_hours: Math.round(hours * 100) / 100, people: j.crew.length, boxes: j.boxes, vans, revenue: j.total, revenue_net: net, paid: j.paid,
    labour, material, material_fact: fact, fuel, expenses, profit: net - labour - material - fuel - expenses };
}

/**
 * Заказы периода сразу с фактами для план/факта — двумя запросами на любое число заказов (раньше на каждый заказ читалась вся карточка;
 * у Cloudflare ограничено число обращений к базе за запрос). where — условие на статус.
 */
async function jobsWithFacts(env: Env, from: string, to: string, where: string) {
  const db = env.DB!;
  const [jb, cr] = await db.batch([
    db.prepare(`SELECT j.id, j.date, j.status, j.level, j.price, j.extras_total, j.plan_hours, j.vans_needed, j.rating, j.move_json, c.name AS client, c.phone,
        a.address AS addr_from, b.address AS addr_to,
        (SELECT ${PAID} FROM payments p WHERE p.job_id = j.id AND p.status = 'paid') AS paid,
        (SELECT MIN(COALESCE(s.started_at, s.ended_at)) FROM stages s WHERE s.job_id = j.id) AS t0,
        (SELECT MAX(COALESCE(s.ended_at, s.started_at)) FROM stages s WHERE s.job_id = j.id) AS t1,
        (SELECT COUNT(*) FROM boxes x WHERE x.job_id = j.id) AS boxes
      FROM jobs j JOIN clients c ON c.id = j.client_id
      LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
      WHERE j.date BETWEEN ? AND ? AND ${where} ORDER BY j.date, j.id LIMIT 2000`).bind(from, to),
    db.prepare(`SELECT a.job_id, a.staff_id, a.van_id FROM assignments a JOIN jobs j ON j.id = a.job_id WHERE j.date BETWEEN ? AND ? AND ${where}`).bind(from, to),
  ]);
  const crew = new Map<string, { staff_id: string; van_id: string | null }[]>();
  for (const c of cr.results as { job_id: string; staff_id: string; van_id: string | null }[]) crew.set(c.job_id, [...(crew.get(c.job_id) || []), { staff_id: c.staff_id, van_id: c.van_id }]);
  return (jb.results as Row[]).map((j) => {
    const total = Number(j.price) + Number(j.extras_total), paid = Number(j.paid);
    const facts: Facts = { id: String(j.id), total, paid, plan_hours: j.plan_hours as number | null, vans_needed: j.vans_needed as number | null,
      route_km: routeKm(json<MovePayload | null>(j.move_json as string, null)), t0: j.t0 as string | null, t1: j.t1 as string | null, crew: crew.get(String(j.id)) || [], boxes: Number(j.boxes) };
    return { j, total, paid, due: Math.max(0, total - paid), facts };
  });
}

/** менеджеру — без себестоимости и прибыли */
export const pfFor = (me: Staff, pf: ReturnType<typeof planFact>) => {
  if (owner(me)) return pf;
  const { labour, material, material_fact, fuel, expenses, profit, ...rest } = pf;
  return rest;
};

/* ---------- отчёты ---------- */
export async function reports(env: Env, me: Staff, q: Q) {
  const { from, to, range } = period(q);
  const db = env.DB!;
  const [ld, pay, oth] = await db.batch([
    db.prepare('SELECT status, source, COUNT(*) AS n FROM leads WHERE created_at >= ? AND created_at < ? GROUP BY status, source').bind(...range),
    db.prepare(`SELECT method, COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END), 0) AS s FROM payments WHERE status = 'paid' AND paid_at >= ? AND paid_at < ? GROUP BY method`).bind(...range),
    db.prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM expenses WHERE job_id IS NULL AND date BETWEEN ? AND ?').bind(from, to),
  ]);
  const costs = await loadCosts(env);
  const rows: Row[] = [], active: Row[] = [];
  for (const { j, facts } of await jobsWithFacts(env, from, to, "j.status IN ('in_progress','done','closed')")) {
    const pf = planFact(facts, costs);
    const base = { id: j.id, date: j.date, status: j.status, level: j.level, client: j.client, rating: j.rating };
    // прибыль и средний чек — только по завершённым; заказ в работе — отдельной строкой, без прибыли
    if (j.status === 'in_progress') active.push({ ...base, plan_hours: pf.plan_hours, fact_hours: pf.fact_hours, people: pf.people, revenue: pf.revenue, paid: pf.paid });
    else rows.push({ ...base, ...pfFor(me, pf) });
  }
  const sum = (list: Row[], k: string) => list.reduce((s, r) => s + Number(r[k] || 0), 0);
  const other = Number((oth.results[0] as Row)?.s || 0);
  const totals: Row = {
    n: rows.length, revenue: sum(rows, 'revenue'), revenue_net: sum(rows, 'revenue_net'), paid: sum(rows, 'paid'),
    plan_hours: Math.round(sum(rows, 'plan_hours') * 100) / 100, fact_hours: Math.round(sum(rows, 'fact_hours') * 100) / 100,
    avg: rows.length ? Math.round(sum(rows, 'revenue') / rows.length) : 0,
    in_progress: { n: active.length, revenue: sum(active, 'revenue'), paid: sum(active, 'paid') },
  };
  if (owner(me)) Object.assign(totals, { labour: sum(rows, 'labour'), material: sum(rows, 'material'), fuel: sum(rows, 'fuel'), expenses: sum(rows, 'expenses'),
    profit: sum(rows, 'profit'), other_expenses: other, net: sum(rows, 'profit') - other });
  return { from, to, jobs: rows, in_progress: active, totals, leads: ld.results, payments: pay.results };
}

/** нормы времени: по пакету и размеру (число бусов) — план и факт; по шагам — средняя длительность */
export async function norms(env: Env, q: Q) {
  const { from, to } = period(q);
  const db = env.DB!;
  const [jb, st] = await db.batch([
    db.prepare(`SELECT j.id, j.level, j.plan_hours, COALESCE(j.vans_needed, 1) AS vans,
        (SELECT MIN(COALESCE(s.started_at, s.ended_at)) FROM stages s WHERE s.job_id = j.id) AS t0, (SELECT MAX(COALESCE(s.ended_at, s.started_at)) FROM stages s WHERE s.job_id = j.id) AS t1
      FROM jobs j WHERE j.date BETWEEN ? AND ? AND j.status IN ('done','closed')`).bind(from, to),
    db.prepare(`SELECT s.stage, COUNT(*) AS n, AVG((julianday(s.ended_at) - julianday(s.started_at)) * 1440) AS avg_min FROM stages s JOIN jobs j ON j.id = s.job_id
      WHERE j.date BETWEEN ? AND ? AND j.status IN ('done','closed') AND s.status = 'done' AND s.started_at IS NOT NULL AND s.ended_at IS NOT NULL AND s.ended_at > s.started_at GROUP BY s.stage ORDER BY s.stage`).bind(from, to),
  ]);
  const g = new Map<string, { level: number; size: number; n: number; plan: number; fact: number }>();
  for (const j of jb.results as { level: number; plan_hours: number | null; vans: number; t0: string | null; t1: string | null }[]) {
    const fact = j.t0 && j.t1 ? (Date.parse(j.t1) - Date.parse(j.t0)) / 3.6e6 : 0;
    if (!j.plan_hours || fact <= 0) continue;
    const size = Math.min(3, Math.max(1, Number(j.vans) || 1)), k = `${j.level}:${size}`;
    const x = g.get(k) || { level: j.level, size, n: 0, plan: 0, fact: 0 };
    x.n++; x.plan += j.plan_hours; x.fact += fact;
    g.set(k, x);
  }
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const groups = [...g.values()].sort((a, b) => a.level - b.level || a.size - b.size).map((x) => ({
    level: x.level, size: x.size, n: x.n, plan_hours: r1(x.plan / x.n), fact_hours: r1(x.fact / x.n), dev_pct: Math.round(((x.fact - x.plan) / x.plan) * 100), few: x.n < 5,
  }));
  const total = (jb.results as unknown[]).length;
  return { from, to, jobs: total, few: total < 5, groups,
    stages: (st.results as { stage: number; n: number; avg_min: number }[]).map((s) => ({ stage: s.stage, key: STAGES[s.stage - 1]?.key, name: STAGES[s.stage - 1]?.t.ru, n: s.n, avg_min: Math.round(s.avg_min), few: s.n < 5 })) };
}

/* ---------- деньги ---------- */
const CREW_ROLES = "('lead','mover','packer','driver')";
/** наличные у сотрудников: принято в приложении минус сдано менеджеру */
export async function cashBalances(env: Env, staffId?: string) {
  const rows = (await env.DB!.prepare(`SELECT * FROM (SELECT s.id AS staff_id, s.name,
        (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.taken_by = s.id AND p.method = 'cash' AND p.status = 'paid' AND p.kind != 'refund'
          AND (p.via = 'app' OR (p.via IS NULL AND s.role IN ${CREW_ROLES}))) AS taken,
        (SELECT COALESCE(SUM(h.amount), 0) FROM cash_handovers h WHERE h.staff_id = s.id) AS handed
      FROM staff s ${staffId ? 'WHERE s.id = ?' : ''}) WHERE taken > 0 OR handed > 0`).bind(...(staffId ? [staffId] : [])).all<{ staff_id: string; name: string; taken: number; handed: number }>()).results;
  return rows.map((x) => ({ staff_id: x.staff_id, name: x.name, taken: Number(x.taken), handed: Number(x.handed), left: Number(x.taken) - Number(x.handed) })).sort((a, b) => b.left - a.left);
}

export async function finance(env: Env, me: Staff, q: Q) {
  const { from, to, range } = period(q);
  const db = env.DB!;
  const today = warsawDate();
  const [pay, debts, dep] = await db.batch([
    db.prepare(`SELECT p.id, p.paid_at, p.job_id, c.name AS client, p.kind, p.method, p.amount, p.ref, p.taken_by, s.name AS taken_by_name FROM payments p
        JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id LEFT JOIN staff s ON s.id = p.taken_by
        WHERE p.status = 'paid' AND p.paid_at >= ? AND p.paid_at < ? ORDER BY p.paid_at DESC LIMIT 1000`).bind(...range),
    db.prepare(`SELECT j.id, j.date, j.status, c.name AS client, c.phone, j.price + j.extras_total AS total, (SELECT ${PAID} FROM payments p WHERE p.job_id = j.id AND p.status = 'paid') AS paid
        FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.status IN ('done','closed') ORDER BY j.date DESC LIMIT 500`),
    db.prepare(`SELECT j.id, j.date, j.window, c.name AS client, c.phone, j.deposit,
        (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.job_id = j.id AND p.status = 'paid' AND p.kind = 'deposit') AS deposit_paid
        FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.status = 'booked' AND j.deposit > 0 AND j.date IS NOT NULL AND j.date <= ? ORDER BY j.date`).bind(warsawDate(14)),
  ]);
  const payments = pay.results as Row[];
  const by_method: Record<string, number> = {};
  let paid = 0, refunds = 0;
  for (const p of payments) {
    const a = Number(p.amount) * (p.kind === 'refund' ? -1 : 1);
    by_method[String(p.method)] = (by_method[String(p.method)] || 0) + a;
    if (p.kind === 'refund') refunds += Number(p.amount); else paid += Number(p.amount);
  }
  const debtList = (debts.results as Row[]).map((d) => ({ ...d, due: Number(d.total) - Number(d.paid) })).filter((d) => d.due > 0);
  const waitList = (dep.results as Row[]).filter((d) => Number(d.deposit_paid) < Number(d.deposit));
  const cash = (await cashBalances(env)).filter((c) => c.taken || c.handed);
  const out: Row = { from, to, today, payments, by_method, debts: debtList, deposits_wait: waitList, cash,
    totals: { paid, refunds, net: paid - refunds, debts: debtList.reduce((s, d) => s + d.due, 0),
      deposits_wait: waitList.reduce((s, d) => s + Number(d.deposit) - Number(d.deposit_paid), 0), cash_left: cash.reduce((s, c) => s + c.left, 0) } };
  if (owner(me)) {
    const ex = await expenses(env, q);
    out.expenses = ex.expenses;
    (out.totals as Row).expenses = ex.total;
  }
  return out;
}

/** менеджер принял наличные у бригадира */
export async function cashHandover(env: Env, me: Staff, b: Row) {
  const sid = str(b.staff_id, 40);
  const amount = int(b.amount, 1, 100_000_00, 0) || fail(400, 'amount');
  const bal = (await cashBalances(env, sid))[0];
  if (!bal) fail(404, 'not_found');
  if (amount > bal.left) fail(400, 'amount', String(bal.left));
  const id = `h_${rid(10)}`;
  await env.DB!.prepare('INSERT INTO cash_handovers(id, staff_id, amount, note, by_id) VALUES(?,?,?,?,?)').bind(id, sid, amount, str(b.note, 300) || null, me.id).run();
  return { id, left: bal.left - amount };
}

/** GET app/cash — наличные на руках у сотрудника (бригадира) */
export async function appCash(env: Env, me: Staff) {
  const db = env.DB!;
  const bal = (await cashBalances(env, me.id))[0] || { taken: 0, handed: 0, left: 0 };
  const [pay, hd] = await db.batch([
    db.prepare(`SELECT p.id, p.job_id, c.name AS client, p.amount, p.kind, p.paid_at FROM payments p JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id
        WHERE p.taken_by = ? AND p.method = 'cash' AND p.status = 'paid' AND p.kind != 'refund' ORDER BY p.paid_at DESC LIMIT 50`).bind(me.id),
    db.prepare('SELECT h.id, h.amount, h.note, h.at, s.name AS by_name FROM cash_handovers h LEFT JOIN staff s ON s.id = h.by_id WHERE h.staff_id = ? ORDER BY h.at DESC LIMIT 50').bind(me.id),
  ]);
  return { taken: bal.taken, handed: bal.handed, left: bal.left, payments: pay.results, handovers: hd.results };
}

/* ---------- расходы (владелец) ---------- */
const CATS = ['fuel', 'materials', 'ads', 'repair', 'insurance', 'other'];
export async function expenses(env: Env, q: Q) {
  const { from, to } = period(q);
  const cat = q.get('cat');
  const rows = (await env.DB!.prepare(`SELECT e.id, e.date, e.cat, e.amount, e.van_id, v.name AS van_name, e.job_id, e.note, e.by_id AS by, s.name AS by_name, e.created_at FROM expenses e
      LEFT JOIN vans v ON v.id = e.van_id LEFT JOIN staff s ON s.id = e.by_id WHERE e.date BETWEEN ? AND ? ${cat && CATS.includes(cat) ? 'AND e.cat = ?' : ''} ORDER BY e.date DESC, e.created_at DESC LIMIT 1000`)
    .bind(from, to, ...(cat && CATS.includes(cat) ? [cat] : [])).all<Row>()).results;
  const by_cat: Record<string, number> = {};
  for (const r of rows) by_cat[String(r.cat)] = (by_cat[String(r.cat)] || 0) + Number(r.amount);
  return { from, to, expenses: rows, by_cat, total: rows.reduce((s, r) => s + Number(r.amount), 0) };
}
async function expenseFields(env: Env, b: Row, old?: Row) {
  const f: Row = {};
  if (b.date !== undefined || !old) f.date = dateOr(b.date) || (old ? fail(400, 'date') : warsawDate());
  if (b.cat !== undefined || !old) f.cat = CATS.includes(String(b.cat)) ? b.cat : fail(400, 'cat');
  if (b.amount !== undefined || !old) f.amount = int(b.amount, 1, 1_000_000_00, 0) || fail(400, 'amount');
  if (b.note !== undefined || !old) f.note = str(b.note, 300) || null;
  for (const [k, t] of [['van_id', 'vans'], ['job_id', 'jobs']] as const) if (b[k] !== undefined || !old) {
    const v = str(b[k], 40);
    if (v && (!ID_RE.test(v) || !(await env.DB!.prepare(`SELECT 1 AS x FROM ${t} WHERE id = ?`).bind(v).first()))) fail(400, k);
    f[k] = v || null;
  }
  return f;
}
export async function expenseCreate(env: Env, me: Staff, b: Row) {
  const f = await expenseFields(env, b);
  const id = `e_${rid(10)}`;
  await env.DB!.prepare('INSERT INTO expenses(id, date, cat, amount, van_id, job_id, note, by_id) VALUES(?,?,?,?,?,?,?,?)').bind(id, f.date, f.cat, f.amount, f.van_id, f.job_id, f.note, me.id).run();
  return id;
}
export async function expensePatch(env: Env, id: string, b: Row) {
  const old = await env.DB!.prepare('SELECT * FROM expenses WHERE id = ?').bind(id).first<Row>();
  if (!old) fail(404, 'not_found');
  const f = await expenseFields(env, b, old!);
  const keys = Object.keys(f);
  if (keys.length) await env.DB!.prepare(`UPDATE expenses SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => f[k]), id).run();
}
export async function expenseDelete(env: Env, id: string) {
  const r = await env.DB!.prepare('DELETE FROM expenses WHERE id = ?').bind(id).run();
  if (!r.meta.changes) fail(404, 'not_found');
}

/* ---------- зарплатная ведомость (владелец) ---------- */
export async function payroll(env: Env, q: Q) {
  const { from, to, range } = period(q);
  const db = env.DB!;
  const [st, te, jn] = await db.batch([
    db.prepare("SELECT id, name, role, cost_hour, active FROM staff WHERE role IN ('lead','mover','packer','driver') ORDER BY active DESC, name"),
    db.prepare('SELECT staff_id, kind, at FROM time_entries WHERE at >= ? AND at < ? ORDER BY at').bind(...range),
    db.prepare(`SELECT a.staff_id, COUNT(*) AS n FROM assignments a JOIN jobs j ON j.id = a.job_id WHERE j.date BETWEEN ? AND ? AND j.status != 'cancelled' GROUP BY a.staff_id`).bind(from, to),
  ]);
  const ses = sessions(te.results as never);
  const jobs = new Map((jn.results as Row[]).map((r) => [String(r.staff_id), Number(r.n)]));
  const rows = (st.results as { id: string; name: string; role: string; cost_hour: number; active: number }[]).map((s) => {
    const mine = ses.filter((x) => x.staff_id === s.id);
    const hours = Math.round((mine.reduce((a, x) => a + x.ms, 0) / 3.6e6) * 100) / 100;
    return { id: s.id, name: s.name, role: s.role, active: s.active, days: new Set(mine.map((x) => x.date)).size, hours, cost_hour: s.cost_hour,
      amount: Math.round(hours * s.cost_hour), jobs: jobs.get(s.id) || 0, open_days: mine.filter((x) => x.open).length };
  }).filter((r) => r.active || r.hours || r.jobs);
  return { from, to, staff: rows, totals: { hours: Math.round(rows.reduce((a, r) => a + r.hours, 0) * 100) / 100, amount: rows.reduce((a, r) => a + r.amount, 0) } };
}

/* ---------- выгрузки CSV (UTF-8 с BOM, разделитель «;» — открывается в Excel) ---------- */
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s.replace(',', '.')))) s = `'${s}`;   // формулы в Excel не запускаем
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (gr: unknown) => (Number(gr || 0) / 100).toFixed(2).replace('.', ',');
const hoursC = (h: unknown) => String(Math.round(Number(h || 0) * 100) / 100).replace('.', ',');
function csv(name: string, head: string[], rows: unknown[][]) {
  const text = '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
  return new Response(text, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
}
const day = (iso: unknown) => (iso ? warsawDate(0, new Date(String(iso))) : '');

export async function exportCsv(env: Env, me: Staff, file: string, q: Q) {
  const m = /^(payments|payroll|jobs|leads|expenses)\.csv$/.exec(file);
  if (!m) fail(404, 'not_found');
  const kind = m![1];
  if ((kind === 'payroll' || kind === 'expenses') && !owner(me)) fail(403, 'role');
  const { from, to, range } = period(q);
  const fname = `melbus-${kind}-${from}_${to}.csv`;
  const db = env.DB!;
  if (kind === 'payments') {
    const f = await finance(env, me, q);
    return csv(fname, ['Дата', 'Заказ', 'Клиент', 'Вид', 'Способ', 'Сумма, zł', 'Принял', 'Номер'],
      (f.payments as Row[]).map((p) => [day(p.paid_at), p.job_id, p.client, p.kind, p.method, money(Number(p.amount) * (p.kind === 'refund' ? -1 : 1)), p.taken_by_name, p.ref]));
  }
  if (kind === 'payroll') {
    const p = await payroll(env, q);
    return csv(fname, ['Сотрудник', 'Роль', 'Дней', 'Часов', 'Ставка, zł/ч', 'Сумма, zł', 'Заказов', 'Незакрытых дней'],
      p.staff.map((s) => [s.name, s.role, s.days, hoursC(s.hours), money(s.cost_hour), money(s.amount), s.jobs, s.open_days]));
  }
  if (kind === 'expenses') {
    const e = await expenses(env, q);
    return csv(fname, ['Дата', 'Категория', 'Сумма, zł', 'Бус', 'Заказ', 'Заметка', 'Внёс'], e.expenses.map((x) => [x.date, x.cat, money(x.amount), x.van_name, x.job_id, x.note, x.by_name]));
  }
  if (kind === 'leads') {
    const rows = (await db.prepare(`SELECT l.id, l.created_at, l.status, l.source, c.name, c.phone, c.lang, l.estimate, l.wish_date, l.route, l.lost_reason, l.next_at, l.note FROM leads l JOIN clients c ON c.id = l.client_id
        WHERE l.created_at >= ? AND l.created_at < ? ORDER BY l.created_at`).bind(...range).all<Row>()).results;
    return csv(fname, ['Номер', 'Создана', 'Статус', 'Источник', 'Клиент', 'Телефон', 'Язык', 'Оценка, zł', 'Желаемая дата', 'Маршрут', 'Причина потери', 'Перезвонить', 'Заметка'],
      rows.map((l) => [l.id, day(l.created_at), l.status, l.source, l.name, l.phone, l.lang, l.estimate == null ? '' : money(l.estimate), l.wish_date, l.route, l.lost_reason, l.next_at, l.note]));
  }
  // jobs: все заказы периода; прибыль и себестоимость — только владельцу
  const costs = await loadCosts(env);
  const head = ['Заказ', 'Дата', 'Статус', 'Клиент', 'Телефон', 'Пакет', 'Откуда', 'Куда', 'Цена, zł', 'Доп. работы, zł', 'Итого, zł', 'Оплачено, zł', 'К оплате, zł', 'План, ч', 'Факт, ч', 'Людей', 'Оценка'];
  if (owner(me)) head.push('Люди, zł', 'Материалы, zł', 'Топливо, zł', 'Расходы, zł', 'Прибыль, zł');
  const rows: unknown[][] = [];
  for (const { j, total, paid, due, facts } of await jobsWithFacts(env, from, to, "j.status != 'cancelled'")) {
    const pf = planFact(facts, costs), fin = ['done', 'closed'].includes(String(j.status));
    const r: unknown[] = [j.id, j.date, j.status, j.client, j.phone, j.level, j.addr_from, j.addr_to, money(j.price), money(j.extras_total), money(total),
      money(paid), money(due), j.plan_hours == null ? '' : hoursC(j.plan_hours), hoursC(pf.fact_hours), pf.people, j.rating];
    if (owner(me)) r.push(...(fin ? [money(pf.labour), money(pf.material), money(pf.fuel), money(pf.expenses), money(pf.profit)] : ['', '', '', '', '']));
    rows.push(r);
  }
  return csv(fname, head, rows);
}
