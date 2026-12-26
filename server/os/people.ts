/**
 * MELBUS OS — люди и бусы (этап 2): рабочее время с незакрытыми днями, выходные и отпуска, предупреждения при назначении
 * бригады, сроки буса (техосмотр, OC), проверка буса при начале дня, список снаряжения для приложения.
 */
import type { Env } from '../env';
import { VAN_KIT } from '../../src/data/os';
import { fail, str, int, dateOr, nowIso, warsawDate, addDays, daysBetween, dmy, later } from './db';
import type { Staff } from './auth';
import { notify, toStaff } from './notify';
import { crewMaterials } from './stock';

type Row = Record<string, unknown>;
const H16 = 16 * 3.6e6;

/* ---------- рабочее время ---------- */
export interface Session { staff_id: string; start: string; end: string | null; ms: number; open: boolean; date: string }
/**
 * Рабочие дни по отметкам: «начал день» → «закончил день» минус перерывы. Незакрытый день считается до «сейчас»
 * (или до следующего начала дня), но не дольше 16 часов, и помечается open.
 */
export function sessions(entries: { staff_id: string; kind: string; at: string }[], now = Date.now()): Session[] {
  const out: Session[] = [];
  const cur = new Map<string, { start: number; brk: number; brkStart: number | null }>();
  const close = (id: string, t: number, open: boolean) => {
    const o = cur.get(id)!;
    const end = open ? Math.min(t, o.start + H16) : t;
    const brk = o.brk + (o.brkStart && o.brkStart < end ? end - o.brkStart : 0);
    out.push({ staff_id: id, start: new Date(o.start).toISOString(), end: open ? null : new Date(t).toISOString(), ms: Math.min(Math.max(0, end - o.start - brk), H16), open, date: warsawDate(0, new Date(o.start)) });
    cur.delete(id);
  };
  for (const e of [...entries].sort((a, b) => a.at.localeCompare(b.at))) {
    const t = Date.parse(e.at), o = cur.get(e.staff_id);
    if (e.kind === 'day_start') { if (o) close(e.staff_id, t, true); cur.set(e.staff_id, { start: t, brk: 0, brkStart: null }); }
    else if (!o) continue;
    else if (e.kind === 'break_start') o.brkStart = t;
    else if (e.kind === 'break_end' && o.brkStart) { o.brk += t - o.brkStart; o.brkStart = null; }
    else if (e.kind === 'day_end') close(e.staff_id, t, false);
  }
  for (const id of [...cur.keys()]) close(id, now, true);
  return out;
}
/** часы по сотрудникам (как раньше workedMs, но с незакрытыми днями) */
export function workedMs(entries: { staff_id: string; kind: string; at: string }[], now = Date.now()) {
  const out = new Map<string, number>();
  for (const s of sessions(entries, now)) out.set(s.staff_id, (out.get(s.staff_id) || 0) + s.ms);
  return out;
}

/** незакрытые дни: начат раньше сегодняшнего дня или больше 14 часов назад */
export async function openDays(env: Env, now = new Date()) {
  const rows = (await env.DB!.prepare(`SELECT t.staff_id, s.name, t.at FROM time_entries t JOIN staff s ON s.id = t.staff_id
      WHERE t.kind = 'day_start' AND t.at >= ? AND NOT EXISTS (SELECT 1 FROM time_entries x WHERE x.staff_id = t.staff_id AND x.kind IN ('day_end','day_start') AND x.at > t.at)`)
    .bind(new Date(now.getTime() - 7 * 864e5).toISOString()).all<{ staff_id: string; name: string; at: string }>()).results;
  const today = warsawDate(0, now);
  return rows.filter((r) => warsawDate(0, new Date(r.at)) < today || now.getTime() - Date.parse(r.at) > 14 * 3.6e6).map((r) => ({ staff_id: r.staff_id, name: r.name, since: r.at }));
}

/** менеджер закрывает забытый день: отметка «закончил день» задним числом (не позже 16 ч от начала дня) */
export async function closeDay(env: Env, me: Staff, staffId: string, b: Row) {
  const at = typeof b.at === 'string' && !Number.isNaN(Date.parse(b.at)) ? new Date(b.at).toISOString() : fail(400, 'at');
  if (Date.parse(at) > Date.now() + 60e3) fail(400, 'at');
  const rows = (await env.DB!.prepare("SELECT kind, at FROM time_entries WHERE staff_id = ? AND kind IN ('day_start','day_end') AND at >= ? ORDER BY at")
    .bind(staffId, new Date(Date.parse(at) - H16 - 3.6e6).toISOString()).all<{ kind: string; at: string }>()).results;
  const start = rows.filter((r) => r.kind === 'day_start' && r.at <= at).pop();
  if (!start) fail(409, 'no_day');
  if (Date.parse(at) - Date.parse(start!.at) > H16) fail(400, 'at');
  if (rows.find((r) => r.at > start!.at)?.kind === 'day_end') fail(409, 'closed');
  await env.DB!.batch([
    env.DB!.prepare("INSERT INTO time_entries(id, staff_id, kind, at) VALUES(?,?,'day_end',?)").bind(crypto.randomUUID(), staffId, at),
    env.DB!.prepare('INSERT INTO events(id, type, actor, at_client, payload) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(), 'day_closed', me.id, at, JSON.stringify({ staff: staffId })),
  ]);
}

/* ---------- выходные и отпуска ---------- */
const OFF_KIND = ['off', 'vacation', 'sick'];
const offRange = (b: Row) => {
  const from = dateOr(b.from ?? b.from_date), to = dateOr(b.to ?? b.to_date) || from;
  if (!from || !to || to < from || daysBetween(from, to) > 60) return null;
  return { from, to };
};

export async function offList(env: Env, q: URLSearchParams, staffId?: string) {
  const where: string[] = [], args: unknown[] = [];
  if (staffId) { where.push('o.staff_id = ?'); args.push(staffId); }
  const st = q.get('status');
  if (st && ['asked', 'ok', 'no'].includes(st)) { where.push('o.status = ?'); args.push(st); }
  const from = dateOr(q.get('from')), to = dateOr(q.get('to'));
  if (from) { where.push('o.to_date >= ?'); args.push(from); }
  if (to) { where.push('o.from_date <= ?'); args.push(to); }
  return (await env.DB!.prepare(`SELECT o.id, o.staff_id, s.name, o.from_date, o.to_date, o.kind, o.note, o.status, o.decided_at, o.created_at FROM staff_off o JOIN staff s ON s.id = o.staff_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.from_date DESC LIMIT 300`).bind(...args).all()).results;
}

/** менеджер вносит сам (сразу согласовано) */
export async function offCreate(env: Env, me: Staff, staffId: string, b: Row) {
  if (!(await env.DB!.prepare('SELECT 1 AS x FROM staff WHERE id = ?').bind(staffId).first())) fail(404, 'not_found');
  const r = offRange(b) || fail(400, 'dates');
  const id = crypto.randomUUID();
  const status = b.status === 'asked' ? 'asked' : 'ok';
  await env.DB!.prepare('INSERT INTO staff_off(id, staff_id, from_date, to_date, kind, note, status, decided_by, decided_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(id, staffId, r.from, r.to, OFF_KIND.includes(String(b.kind)) ? b.kind : 'off', str(b.note, 300) || null, status, status === 'ok' ? me.id : null, status === 'ok' ? nowIso() : null).run();
  return id;
}

export async function offPatch(env: Env, me: Staff, id: string, b: Row) {
  const o = await env.DB!.prepare('SELECT * FROM staff_off WHERE id = ?').bind(id).first<{ staff_id: string; from_date: string; to_date: string; status: string }>();
  if (!o) fail(404, 'not_found');
  const sets: string[] = [], args: unknown[] = [];
  let from = o!.from_date, to = o!.to_date;
  if (b.from !== undefined || b.to !== undefined || b.from_date !== undefined || b.to_date !== undefined) {
    const r = offRange({ from: b.from ?? b.from_date ?? o!.from_date, to: b.to ?? b.to_date ?? o!.to_date }) || fail(400, 'dates');
    from = r.from; to = r.to;
    sets.push('from_date = ?', 'to_date = ?'); args.push(from, to);
  }
  if (b.kind !== undefined) { sets.push('kind = ?'); args.push(OFF_KIND.includes(String(b.kind)) ? b.kind : fail(400, 'kind')); }
  if (b.note !== undefined) { sets.push('note = ?'); args.push(str(b.note, 300) || null); }
  const st = b.status === undefined ? null : ['asked', 'ok', 'no'].includes(String(b.status)) ? String(b.status) : fail(400, 'status');
  if (st) { sets.push('status = ?', 'decided_by = ?', 'decided_at = ?'); args.push(st, st === 'asked' ? null : me.id, st === 'asked' ? null : nowIso()); }
  if (!sets.length) return;
  await env.DB!.prepare(`UPDATE staff_off SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (st && st !== 'asked' && st !== o!.status) later(env, () => toStaff(env, o!.staff_id, st === 'ok' ? 's_off_ok' : 's_off_no', { from: dmy(from), to: dmy(to) }));
}

/** событие бригады off_ask: просьба о выходном (id события = id просьбы — повтор не создаёт вторую) */
export async function offAsk(env: Env, me: Staff, id: string, p: Row) {
  const r = offRange(p);
  if (!r) return 'dates';
  const kind = OFF_KIND.includes(String(p.kind)) ? String(p.kind) : 'off';
  const note = str(p.note, 300);
  const res = await env.DB!.prepare("INSERT OR IGNORE INTO staff_off(id, staff_id, from_date, to_date, kind, note, status) VALUES(?,?,?,?,?,?,'asked')").bind(id, me.id, r.from, r.to, kind, note || null).run();
  if (res.meta.changes) later(env, () => notify.offAsk(env, me.name, r.from, r.to, kind, note, `off:${id}`));
  return null;
}

/* ---------- назначение бригады: предупреждения (не запрещаем) ---------- */
const startMin = (w: string | null) => { const m = /(\d{1,2})[:.](\d{2})/.exec(w || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** окна пересекаются? нет времени начала — считаем весь день */
function overlap(a: { window: string | null; plan_hours: number | null }, b: { window: string | null; plan_hours: number | null }) {
  const sa = startMin(a.window), sb = startMin(b.window);
  if (sa === null || sb === null) return true;
  const ea = sa + (a.plan_hours || 4) * 60, eb = sb + (b.plan_hours || 4) * 60;
  return sa < eb && sb < ea;
}
export interface Warn { kind: 'off' | 'busy' | 'van_busy' | 'inactive'; staff_id?: string; van_id?: string; name: string; job_id?: string; text: string }
type Slot = { window: string | null; plan_hours: number | null };
/** всё для назначения бригады одним пакетом чтения: заказ, сотрудники, бусы, кто назначен сейчас, выходные и другие заказы в этот день */
export async function crewContext(env: Env, jobId: string) {
  const db = env.DB!;
  const DAY = '(SELECT date FROM jobs WHERE id = ?1)';
  const [jb, st, vn, was, off, other] = await db.batch([
    db.prepare(`SELECT j.date, j.window, j.plan_hours, a.address AS addr, b.address AS addr_to FROM jobs j
        LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to' WHERE j.id = ?1`).bind(jobId),
    db.prepare('SELECT id, name, active, tg_chat IS NOT NULL AS tg FROM staff'),
    db.prepare('SELECT id, name, plate FROM vans'),
    db.prepare('SELECT staff_id FROM assignments WHERE job_id = ?1').bind(jobId),
    db.prepare(`SELECT o.staff_id, o.kind, o.status, o.from_date, o.to_date FROM staff_off o WHERE o.status IN ('ok','asked') AND o.from_date <= ${DAY} AND o.to_date >= ${DAY}`).bind(jobId),
    db.prepare(`SELECT a.staff_id, a.van_id, x.id, x.window, x.plan_hours FROM assignments a JOIN jobs x ON x.id = a.job_id WHERE x.date = ${DAY} AND x.id != ?1 AND x.status NOT IN ('cancelled','done','closed')`).bind(jobId),
  ]);
  const job = (jb.results[0] as { date: string | null; window: string | null; plan_hours: number | null; addr: string | null; addr_to: string | null } | undefined) || null;
  return {
    job,
    staff: new Map((st.results as { id: string; name: string; active: number; tg: number }[]).map((s) => [s.id, s])),
    vans: new Map((vn.results as { id: string; name: string; plate: string }[]).map((v) => [v.id, `${v.name} (${v.plate})`])),
    was: new Set((was.results as { staff_id: string }[]).map((x) => x.staff_id)),
    off: off.results as { staff_id: string; kind: string; status: string; from_date: string; to_date: string }[],
    other: other.results as ({ staff_id: string; van_id: string | null; id: string } & Slot)[],
    vars: { job: jobId, date: dmy(job?.date), window: job?.window || '', from: job?.addr || '', to: job?.addr_to || '' },
  };
}
/** предупреждения (не запрещаем): выходной в этот день, другой заказ с пересекающимся временем, занятый бус */
export function crewWarnings(c: Awaited<ReturnType<typeof crewContext>>, crew: { staff_id: string; van_id: string | null }[]): Warn[] {
  const j = c.job;
  if (!j?.date || !crew.length) return [];
  const out: Warn[] = [];
  const kinds: Record<string, string> = { off: 'выходной', vacation: 'отпуск', sick: 'больничный' };
  for (const m of crew) {
    const n = c.staff.get(m.staff_id)?.name || '—';
    for (const o of c.off) if (o.staff_id === m.staff_id)
      out.push({ kind: 'off', staff_id: m.staff_id, name: n, text: `${n}: ${kinds[o.kind] || 'выходной'} ${dmy(o.from_date)}${o.to_date !== o.from_date ? ` – ${dmy(o.to_date)}` : ''}${o.status === 'asked' ? ' (просьба ещё не согласована)' : ''}` });
    for (const x of c.other) if (x.staff_id === m.staff_id && overlap(j, x))
      out.push({ kind: 'busy', staff_id: m.staff_id, name: n, job_id: x.id, text: `${n} уже стоит на заказе ${x.id}${x.window ? ` (${x.window})` : ''} в этот день` });
  }
  const seen = new Set<string>();
  for (const v of [...new Set(crew.map((m) => m.van_id).filter(Boolean) as string[])])
    for (const x of c.other) if (x.van_id === v && overlap(j, x) && !seen.has(`${v}|${x.id}`)) {
      seen.add(`${v}|${x.id}`);
      out.push({ kind: 'van_busy', van_id: v, name: c.vans.get(v) || 'Бус', job_id: x.id, text: `${c.vans.get(v) || 'Бус'} уже занят на заказе ${x.id}${x.window ? ` (${x.window})` : ''} в этот день` });
    }
  return out;
}

/* ---------- бусы: сроки и проверка ---------- */
export const DUE_DAYS = 14;
/** сроки буса: техосмотр и OC ближе 14 дней (или уже прошли) */
export function vanDue(v: { insp_until?: unknown; oc_until?: unknown }, today = warsawDate()) {
  const out: { kind: 'insp' | 'oc'; date: string; days: number }[] = [];
  for (const [kind, d] of [['insp', v.insp_until], ['oc', v.oc_until]] as const) {
    const date = dateOr(d);
    if (date && daysBetween(today, date) < DUE_DAYS) out.push({ kind, date, days: daysBetween(today, date) });
  }
  return out;
}
export const DUE_NAME = { insp: 'техосмотр', oc: 'страховка OC' } as const;

/** событие van_check: одометр, топливо (0..4), что есть и чего не хватает из VAN_KIT */
export async function vanCheck(env: Env, me: Staff, id: string, job: string | null, at: string, p: Row) {
  const db = env.DB!;
  const van = await db.prepare('SELECT id, name, plate, odometer FROM vans WHERE id = ?').bind(str(p.van, 40)).first<{ id: string; name: string; plate: string; odometer: number | null }>();
  if (!van) return 'van';
  const idx = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((x) => Number.isInteger(x) && x >= 0 && x < VAN_KIT.length) as number[])].sort((a, b) => a - b);
  const missing = idx(p.missing), okList = idx(p.ok).filter((i) => !missing.includes(i));
  const odo = int(p.odo, 1, 5_000_000, 0) || null, fuel = p.fuel === undefined || p.fuel === null ? null : int(p.fuel, 0, 4, -1);
  if (fuel === -1) return 'fuel';
  const note = str(p.note, 500);
  const res = await db.prepare('INSERT OR IGNORE INTO van_checks(id, van_id, staff_id, job_id, at, odo, fuel, ok_json, missing_json, note) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(id, van.id, me.id, job, at, odo, fuel, JSON.stringify(okList), JSON.stringify(missing), note || null).run();
  if (!res.meta.changes) return null;
  if (odo && (!van.odometer || odo >= van.odometer)) await db.prepare('UPDATE vans SET odometer = ? WHERE id = ?').bind(odo, van.id).run();
  if (missing.length) later(env, () => notify.vanCheck(env, van, me.name, missing, note, `kit:${id}`));
  return null;
}

/** последние проверки бусов за сегодня, где чего-то не хватает (для «Сегодня») */
export async function kitIssues(env: Env, now = new Date()) {
  const rows = (await env.DB!.prepare(`SELECT c.id, c.van_id, v.name, v.plate, c.at, s.name AS by_name, c.missing_json, c.note FROM van_checks c JOIN vans v ON v.id = c.van_id LEFT JOIN staff s ON s.id = c.staff_id
      WHERE c.at >= ? AND c.at = (SELECT MAX(x.at) FROM van_checks x WHERE x.van_id = c.van_id)`).bind(new Date(now.getTime() - 36 * 3.6e6).toISOString()).all<Row>()).results;
  return rows.map(({ missing_json, ...r }) => ({ ...r, missing: (JSON.parse(String(missing_json || '[]')) as number[]).map((i) => ({ i, t: VAN_KIT[i]?.ru || '' })) })).filter((r) => r.missing.length);
}

/** GET app/kit — снаряжение буса, материалы для отчёта «сколько ушло», бусы */
export async function appKit(env: Env, me: Staff) {
  const today = warsawDate();
  const vans = (await env.DB!.prepare('SELECT id, name, plate, odometer FROM vans WHERE active = 1 ORDER BY name').all()).results;
  const mine = await env.DB!.prepare(`SELECT a.van_id FROM assignments a JOIN jobs j ON j.id = a.job_id WHERE a.staff_id = ? AND a.van_id IS NOT NULL AND j.date BETWEEN ? AND ? AND j.status != 'cancelled' ORDER BY j.date LIMIT 1`)
    .bind(me.id, today, addDays(today, 1)).first<{ van_id: string }>();
  const last = await env.DB!.prepare('SELECT id, van_id, at, odo, fuel, ok_json, missing_json, note FROM van_checks WHERE staff_id = ? AND at >= ? ORDER BY at DESC LIMIT 1')
    .bind(me.id, new Date(Date.now() - 20 * 3.6e6).toISOString()).first<Row>();
  return {
    kit: VAN_KIT.map((t, i) => ({ i, t })), materials: await crewMaterials(env), vans, my_van: mine?.van_id || null,
    last_check: last ? { id: last.id, van_id: last.van_id, at: last.at, odo: last.odo, fuel: last.fuel, ok: JSON.parse(String(last.ok_json || '[]')), missing: JSON.parse(String(last.missing_json || '[]')), note: last.note } : null,
  };
}
