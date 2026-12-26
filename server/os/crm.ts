/**
 * MELBUS OS — Пульт (CRM) для владельца и менеджера: сегодня, заявки, оферты, заказы, расписание, сотрудники, бусы,
 * наклейки коробок, отчёты (план / факт, себестоимость, прибыль, часы сотрудников). Все суммы — в грошах.
 */
import type { Env } from '../env';
import { cleanMove, moveLines, type MovePayload } from '../move';
import {
  fail, rid, str, int, bool, num, dateOr, lang, phoneNorm, json, nowIso, warsawDate, warsawRange, addDays, dmy, logEvent, later, BOX_ABC, ID_RE, type Lang,
} from './db';
import { hashSecret, secretOk, newPin, dropSessions, isCrew, type Staff, type Role } from './auth';
import { createJob, clientFor, loadJob, changeTitle, type JobIn } from './jobs';
import { eventText } from './sync';
import { planFact, factsOf, pfFor, loadCosts } from './finance';
import { sessions, crewContext, crewWarnings, vanDue, type Warn } from './people';
import { capacity, rates, setupState } from './settings';
import { clientStats } from './clients';
import { notify, toStaff, staffVars } from './notify';
import { todo, attention } from './today';

type Row = Record<string, unknown>;
type Q = URLSearchParams;
const all = async <T = Row>(st: D1PreparedStatement) => (await st.all<T>()).results;

/* ---------- сегодня ---------- */
export async function dash(env: Env, me: Staff) {
  const db = env.DB!;
  const today = warsawDate(), week = warsawDate(7), m0 = `${today.slice(0, 7)}-01`;
  const [jobs, leads, offers, inc, nocrew, money] = await db.batch([
    db.prepare(`SELECT j.id, j.status, j.level, j.window, j.price, j.extras_total, c.name AS client, a.address AS addr_from, b.address AS addr_to,
        (SELECT COUNT(*) FROM stages s WHERE s.job_id = j.id) AS st_all,
        (SELECT COUNT(*) FROM stages s WHERE s.job_id = j.id AND s.status IN ('done','skipped')) AS st_done,
        (SELECT stage FROM stages s WHERE s.job_id = j.id AND s.status = 'active' ORDER BY stage DESC LIMIT 1) AS st_active,
        (SELECT COUNT(*) FROM boxes x WHERE x.job_id = j.id) AS boxes,
        (SELECT COUNT(*) FROM boxes x WHERE x.job_id = j.id AND x.status IN ('loaded','unloaded','placed','unpacked')) AS boxes_loaded,
        (SELECT GROUP_CONCAT(s.name, ', ') FROM assignments x JOIN staff s ON s.id = x.staff_id WHERE x.job_id = j.id) AS crew
      FROM jobs j JOIN clients c ON c.id = j.client_id
      LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
      WHERE j.date = ? AND j.status != 'cancelled' ORDER BY j.window`).bind(today),
    db.prepare("SELECT status, COUNT(*) AS n FROM leads GROUP BY status"),
    db.prepare("SELECT COUNT(*) AS n FROM offers WHERE status IN ('sent','viewed') AND valid_until > ?").bind(nowIso()),
    db.prepare(`SELECT i.*, j.date FROM incidents i JOIN jobs j ON j.id = i.job_id WHERE i.status != 'done' ORDER BY i.reported_at DESC LIMIT 20`),
    db.prepare(`SELECT j.id, j.date, j.window, c.name AS client FROM jobs j JOIN clients c ON c.id = j.client_id
      WHERE j.date BETWEEN ? AND ? AND j.status IN ('booked','confirmed') AND NOT EXISTS (SELECT 1 FROM assignments x WHERE x.job_id = j.id) ORDER BY j.date`).bind(today, week),
    db.prepare(`SELECT COALESCE(SUM(price + extras_total), 0) AS sold, COUNT(*) AS n FROM jobs WHERE date >= ? AND date <= ? AND status IN ('done','closed')`).bind(m0, today),
  ]);
  const paid = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END), 0) AS s FROM payments WHERE status = 'paid' AND paid_at >= ?`).bind(warsawRange(m0, today)[0]).first<{ s: number }>();
  return {
    today, jobs: jobs.results, leads: Object.fromEntries((leads.results as Row[]).map((r) => [r.status, r.n])),
    offers_open: (offers.results[0] as Row)?.n || 0, incidents: inc.results, no_crew: nocrew.results,
    month: { ...(money.results[0] as Row), paid: paid?.s || 0 },
    // этап 2: «Сделать сегодня», «Требует внимания», мастер первого запуска (владельцу)
    todo: await todo(env), attention: await attention(env),
    ...(me.role === 'owner' ? { setup: await setupState(env) } : {}),
  };
}

/* ---------- заявки ---------- */
const LEAD_STATUS = ['new', 'contacted', 'video', 'offer_sent', 'won', 'lost'];
const SOURCES = ['site', 'phone', 'whatsapp', 'instagram', 'facebook', 'referral', 'other'];

export async function leads(env: Env, q: Q) {
  const st = q.get('status'), s = str(q.get('q'), 60);
  const where: string[] = [], args: unknown[] = [];
  if (st && LEAD_STATUS.includes(st)) { where.push('l.status = ?'); args.push(st); }
  if (q.get('open') === '1') where.push("l.status NOT IN ('won','lost')");
  if (q.get('due') === '1') { where.push("l.next_at IS NOT NULL AND l.next_at <= ? AND l.status NOT IN ('won','lost')"); args.push(warsawDate()); }
  if (s) { where.push('(c.name LIKE ? OR c.phone LIKE ? OR l.id LIKE ? OR l.route LIKE ?)'); args.push(`%${s}%`, `%${s}%`, `%${s}%`, `%${s}%`); }
  return all(env.DB!.prepare(`SELECT l.id, l.status, l.source, l.estimate, l.wish_date, l.route, l.note, l.lost_reason, l.created_at, l.updated_at, l.owner_id, l.next_at, l.next_note,
      (SELECT COUNT(*) FROM jobs j WHERE j.client_id = l.client_id AND j.status != 'cancelled' AND (j.lead_id IS NULL OR j.lead_id != l.id)) AS client_jobs,
      l.videos_json IS NOT NULL AS has_video, json_extract(l.move_json, '$.level') AS level,
      c.id AS client_id, c.name, c.phone, c.lang, (SELECT COUNT(*) FROM offers o WHERE o.lead_id = l.id) AS offers,
      (SELECT o.status FROM offers o WHERE o.lead_id = l.id ORDER BY o.created_at DESC LIMIT 1) AS offer_status
    FROM leads l JOIN clients c ON c.id = l.client_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.created_at DESC LIMIT 300`).bind(...args));
}

/** новая заявка (звонок, WhatsApp, Instagram …) — в ленту; с сайта — leadFromSite() */
export async function leadCreate(env: Env, me: Staff, b: Row) {
  const phone = phoneNorm(b.phone);
  if (!phone && !str(b.name, 80)) fail(400, 'phone');
  const cid = await clientFor(env, { name: b.name, phone, lang: b.lang });
  const d = new Date();
  const id = `M-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}-${rid(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;
  const source = SOURCES.includes(String(b.source)) ? String(b.source) : 'phone';
  await env.DB!.batch([
    env.DB!.prepare('INSERT INTO leads(id, client_id, source, wish_date, route, note, owner_id, next_at, next_note) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(id, cid, source, dateOr(b.wish_date), str(b.route, 200) || null, str(b.note, 2000) || null, me.id, dateOr(b.next_at), str(b.next_note, 300) || null),
    logEvent(env, { lead: id, type: 'lead_created', actor: me.id, payload: { source } }),
  ]);
  return id;
}

export async function leadGet(env: Env, id: string) {
  const db = env.DB!;
  const l = await db.prepare(`SELECT l.*, c.name, c.phone, c.email, c.lang FROM leads l JOIN clients c ON c.id = l.client_id WHERE l.id = ?`).bind(id).first<Row>();
  if (!l) fail(404, 'not_found');
  const [offers, ev, jobs] = await db.batch([
    db.prepare('SELECT id, status, level, pay, total, deposit, date, window, valid_until, url, job_id, viewed_at, accepted_at, created_at FROM offers WHERE lead_id = ? ORDER BY created_at DESC').bind(id),
    db.prepare('SELECT type, actor, at_server, payload FROM events WHERE lead_id = ? ORDER BY at_server DESC LIMIT 100').bind(id),
    db.prepare('SELECT id, status, date FROM jobs WHERE lead_id = ?').bind(id),
  ]);
  const move = json<MovePayload | null>(l!.move_json as string, null);
  let lines: string[] = [];
  if (move) { try { lines = moveLines(cleanMove(move)).lines.map((s) => s.replace(/<[^>]+>/g, '')); } catch { lines = []; } }
  return { ...l, move, lines, offers: offers.results, jobs: jobs.results,
    client_stats: await clientStats(env, String(l!.client_id), { lead: id }),   // «уже был: N заказов»
    events: (ev.results as Row[]).map((e) => ({ ...e, text: eventText(String(e.type), e.payload as string) })) };
}

export async function leadPatch(env: Env, me: Staff, id: string, b: Row) {
  const sets: string[] = [], args: unknown[] = [];
  if (b.status !== undefined) { if (!LEAD_STATUS.includes(String(b.status))) fail(400, 'status'); sets.push('status = ?'); args.push(b.status); }
  if (b.lost_reason !== undefined) { sets.push('lost_reason = ?'); args.push(str(b.lost_reason, 300) || null); }
  if (b.note !== undefined) { sets.push('note = ?'); args.push(str(b.note, 2000) || null); }
  if (b.wish_date !== undefined) { sets.push('wish_date = ?'); args.push(dateOr(b.wish_date)); }
  if (b.owner_id !== undefined) { sets.push('owner_id = ?'); args.push(str(b.owner_id, 40) || null); }
  if (b.next_at !== undefined) { sets.push('next_at = ?'); args.push(dateOr(b.next_at)); }
  if (b.next_note !== undefined) { sets.push('next_note = ?'); args.push(str(b.next_note, 300) || null); }
  if (b.move !== undefined && typeof b.move === 'object') { sets.push('move_json = ?'); args.push(JSON.stringify(b.move)); }
  if (!sets.length && !(b.client && typeof b.client === 'object')) return;
  const st = [env.DB!.prepare(`UPDATE leads SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`).bind(...args, nowIso(), id)];
  if (b.status !== undefined) st.push(logEvent(env, { lead: id, type: 'lead_status', actor: me.id, payload: { status: b.status, reason: b.lost_reason || null } }));
  if (b.client && typeof b.client === 'object') {
    const c = b.client as Row;
    st.push(env.DB!.prepare('UPDATE clients SET name = COALESCE(?, name), phone = COALESCE(?, phone), email = COALESCE(?, email), lang = COALESCE(?, lang) WHERE id = (SELECT client_id FROM leads WHERE id = ?)')
      .bind(str(c.name, 80) || null, phoneNorm(c.phone) || null, str(c.email, 120) || null, c.lang ? lang(c.lang) : null, id));
  }
  const r = await env.DB!.batch(st);
  if (!r[0].meta.changes) fail(404, 'not_found');
}

/** заказ прямо из заявки (клиент согласился по телефону, без ссылки-оферты) */
export async function leadToJob(env: Env, me: Staff, id: string, b: Row) {
  const l = await env.DB!.prepare('SELECT client_id, move_json, wish_date FROM leads WHERE id = ?').bind(id).first<Row>();
  if (!l) fail(404, 'not_found');
  const move = json<MovePayload>(l!.move_json as string, {});
  return createJob(env, { ...(b as JobIn), client_id: String(l!.client_id), lead_id: id, move: (b.move as MovePayload) || move, date: b.date ?? l!.wish_date }, me.id);
}

export async function offers(env: Env, q: Q) {
  const st = q.get('status');
  return all(env.DB!.prepare(`SELECT o.id, o.lead_id, o.status, o.level, o.pay, o.total, o.deposit, o.date, o.window, o.valid_until, o.url, o.job_id,
      o.viewed_at, o.accepted_at, o.created_at, json_extract(o.data_json, '$.name') AS name, json_extract(o.data_json, '$.phone') AS phone
    FROM offers o ${st ? 'WHERE o.status = ?' : ''} ORDER BY o.created_at DESC LIMIT 300`).bind(...(st ? [st] : [])));
}

/* ---------- заказы ---------- */
export async function jobs(env: Env, q: Q) {
  const from = dateOr(q.get('from')), to = dateOr(q.get('to')), st = q.get('status'), s = str(q.get('q'), 60);
  const where: string[] = [], args: unknown[] = [];
  if (from) { where.push('j.date >= ?'); args.push(from); }
  if (to) { where.push('j.date <= ?'); args.push(to); }
  if (st) { where.push('j.status = ?'); args.push(st); }
  if (q.get('nodate') === '1') where.push('j.date IS NULL');
  if (s) { where.push('(j.id LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR a.address LIKE ? OR b.address LIKE ?)'); args.push(...Array(5).fill(`%${s}%`)); }
  return all(env.DB!.prepare(`SELECT j.id, j.status, j.level, j.pay, j.date, j.window, j.price, j.extras_total, j.deposit, j.plan_hours, j.crew_size, j.vans_needed,
      c.name AS client, c.phone, a.address AS addr_from, a.floor AS floor_from, b.address AS addr_to, b.floor AS floor_to,
      (SELECT GROUP_CONCAT(x.staff_id || ':' || x.role || ':' || COALESCE(x.van_id, ''), ',') FROM assignments x WHERE x.job_id = j.id) AS crew,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0) FROM payments p WHERE p.job_id = j.id AND p.status = 'paid') AS paid,
      (SELECT COUNT(*) FROM stages s WHERE s.job_id = j.id) AS st_all,
      (SELECT COUNT(*) FROM stages s WHERE s.job_id = j.id AND s.status IN ('done','skipped')) AS st_done
    FROM jobs j JOIN clients c ON c.id = j.client_id
    LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY j.date IS NULL, j.date, j.window LIMIT 500`).bind(...args));
}

export async function jobGet(env: Env, me: Staff, id: string) {
  const j = await loadJob(env, id, 'ru');
  if (!j) fail(404, 'not_found');
  const db = env.DB!;
  const [ev, ms] = await db.batch([
    db.prepare(`SELECT e.id, e.type, e.actor, s.name AS actor_name, e.at_client, e.at_server, e.payload, e.error, e.lat, e.lng FROM events e
      LEFT JOIN staff s ON s.id = e.actor WHERE e.job_id = ? ORDER BY COALESCE(e.at_client, e.at_server) DESC LIMIT 400`).bind(id),
    db.prepare('SELECT id, kind, text, date, at, seen_at FROM client_msgs WHERE job_id = ? ORDER BY at DESC LIMIT 50').bind(id),
  ]);
  const itemName = new Map(j!.items.map((i) => [String(i.id), i]));
  // план / факт: менеджеру — без себестоимости и прибыли (pfFor вырезает поля на сервере)
  return { ...j!, pf: pfFor(me, planFact(factsOf(j!), await loadCosts(env))),
    client_stats: await clientStats(env, String(j!.client.id), { job: id }), messages: ms.results,
    events: (ev.results as Row[]).map((e) => {
      let text = eventText(String(e.type), e.payload as string);
      if (e.type === 'item_step') {
        const p = json<{ item?: string; step?: number }>(e.payload as string, {});
        const it = itemName.get(String(p.item));
        if (it) text = `${it.name}: ${Number(p.step) > 0 ? it.stepNames[Number(p.step) - 1] || `этап ${p.step}` : 'этапы сброшены'}`;
      }
      return { ...e, text };
    }) };
}

export async function jobCreate(env: Env, me: Staff, b: Row) {
  if (!b.client_id && !phoneNorm((b.client as Row | undefined)?.phone) && !str((b.client as Row | undefined)?.name, 80)) fail(400, 'client');
  return createJob(env, b as JobIn, me.id);
}

export async function jobPatch(env: Env, me: Staff, id: string, b: Row) {
  const sets: string[] = [], args: unknown[] = [];
  const set = (col: string, v: unknown) => { sets.push(`${col} = ?`); args.push(v); };
  if (b.date !== undefined) set('date', dateOr(b.date));
  if (b.window !== undefined) set('window', str(b.window, 40) || null);
  if (b.status !== undefined) {
    if (!['booked', 'confirmed', 'in_progress', 'done', 'closed', 'cancelled'].includes(String(b.status))) fail(400, 'status');
    set('status', b.status);
    if (b.status === 'done' || b.status === 'closed') { sets.push('done_at = COALESCE(done_at, ?)'); args.push(nowIso()); }
  }
  if (b.price !== undefined) set('price', int(b.price, 0, 100_000_00, 0));
  if (b.deposit !== undefined) set('deposit', int(b.deposit, 0, 100_000_00, 0));
  if (b.notes !== undefined) set('notes', str(b.notes, 2000) || null);
  if (b.crew_size !== undefined) set('crew_size', int(b.crew_size, 1, 20, 2));
  if (b.vans_needed !== undefined) set('vans_needed', int(b.vans_needed, 1, 10, 1));
  if (b.plan_hours !== undefined) set('plan_hours', num(b.plan_hours, 0, 200));
  if (b.boxes_planned !== undefined) set('boxes_planned', int(b.boxes_planned, 0, 500, 0));
  if (b.rooms !== undefined) set('rooms_json', JSON.stringify(Array.isArray(b.rooms) ? b.rooms.slice(0, 20) : []));
  if (!sets.length) return;
  const old = await env.DB!.prepare('SELECT date, window, status FROM jobs WHERE id = ?').bind(id).first<{ date: string | null; window: string | null; status: string }>();
  if (!old) fail(404, 'not_found');
  await env.DB!.batch([
    env.DB!.prepare(`UPDATE jobs SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...args, nowIso(), id),
    logEvent(env, { job: id, type: 'job_updated', actor: me.id, payload: Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'rooms')) }),
  ]);
  // Telegram: бригаде — перенос или отмена, клиенту — «заказ подтверждён»
  const moved = (b.date !== undefined && dateOr(b.date) !== old!.date) || (b.window !== undefined && (str(b.window, 40) || null) !== old!.window);
  const cancelled = b.status === 'cancelled' && old!.status !== 'cancelled';
  if (moved || cancelled) later(env, async () => {
    const v = await staffVars(env, id);
    const crew = (await env.DB!.prepare('SELECT staff_id FROM assignments WHERE job_id = ?').bind(id).all<{ staff_id: string }>()).results;
    for (const c of crew) await toStaff(env, c.staff_id, cancelled ? 's_cancelled' : 's_changed', cancelled ? { ...v, date: dmy(old!.date) } : v, { job: id });
  });
  if (b.status === 'confirmed' && old!.status === 'booked') later(env, () => notify.confirmed(env, id));
}

/** бригада заказа (заменяет всю). Ответ — предупреждения: выходной, другой заказ в это же время, занятый бус. Не запрещаем. */
export async function jobCrew(env: Env, me: Staff, id: string, b: Row): Promise<Warn[]> {
  const list = Array.isArray(b.crew) ? (b.crew as Row[]).slice(0, 20) : fail(400, 'crew');
  const db = env.DB!;
  // всё, что нужно для проверки, предупреждений и сообщений, — одним пакетом чтения
  const ctx = await crewContext(env, id);
  if (!ctx.job) fail(404, 'not_found');
  const crew = list.map((c) => ({ staff_id: str(c.staff_id, 40), role: ['lead', 'mover', 'packer', 'driver'].includes(String(c.role)) ? String(c.role) : 'mover', van_id: str(c.van_id, 40) || null }));
  for (const c of crew) { if (!ctx.staff.get(c.staff_id)?.active) fail(400, 'staff'); if (c.van_id && !ctx.vans.has(c.van_id)) fail(400, 'van'); }
  await db.batch([
    db.prepare('DELETE FROM assignments WHERE job_id = ?').bind(id),
    db.prepare(`INSERT OR REPLACE INTO assignments(job_id, staff_id, role, van_id) SELECT ?1, json_extract(value, '$.staff_id'), json_extract(value, '$.role'), json_extract(value, '$.van_id') FROM json_each(?2)`).bind(id, JSON.stringify(crew)),
    logEvent(env, { job: id, type: 'crew_set', actor: me.id, payload: crew }),
  ]);
  // Telegram сотрудникам: кого поставили и кого сняли (только тем, у кого он привязан)
  const now = new Map(crew.map((c) => [c.staff_id, c.role]));
  const added = [...now].filter(([sid]) => !ctx.was.has(sid) && ctx.staff.get(sid)?.tg), removed = [...ctx.was].filter((sid) => !now.has(sid) && ctx.staff.get(sid)?.tg);
  if (added.length || removed.length) later(env, async () => {
    const v = { ...ctx.vars, crew: crew.map((c) => ctx.staff.get(c.staff_id)?.name).filter(Boolean).join(', ') };
    for (const [sid, role] of added) await toStaff(env, sid, 's_assigned', { ...v, role }, { job: id });
    for (const sid of removed) await toStaff(env, sid, 's_removed', v, { job: id });
  });
  return crewWarnings(ctx, crew);
}

export async function jobAddresses(env: Env, id: string, b: Row) {
  const st: D1PreparedStatement[] = [];
  for (const kind of ['from', 'to'] as const) {
    const a = b[kind] as Row | undefined;
    if (!a) continue;
    st.push(env.DB!.prepare(`INSERT INTO job_addresses(job_id, kind, address, floor, lift, house, door, access_notes) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(job_id, kind) DO UPDATE SET address = excluded.address, floor = excluded.floor, lift = excluded.lift, house = excluded.house, door = excluded.door, access_notes = excluded.access_notes`)
      .bind(id, kind, str(a.address, 200), int(a.floor, 0, 40, 0), bool(a.lift) ? 1 : 0, int(a.house, 0, 2, 0), int(a.door, 0, 2, 0), str(a.access_notes, 500) || null));
  }
  if (st.length) await env.DB!.batch(st);
}

export async function jobPayment(env: Env, me: Staff, id: string, b: Row) {
  const kind = ['deposit', 'final', 'extra', 'refund'].includes(String(b.kind)) ? String(b.kind) : fail(400, 'kind');
  const method = ['blik', 'card', 'cash', 'transfer', 'p24', 'stripe'].includes(String(b.method)) ? String(b.method) : fail(400, 'method');
  const amount = int(b.amount, 1, 100_000_00, 0) || fail(400, 'amount');
  const pid = `p_${rid(10)}`;
  await env.DB!.batch([
    env.DB!.prepare("INSERT INTO payments(id, job_id, kind, method, amount, status, ref, paid_at, taken_by) VALUES(?,?,?,?,?,'paid',?,?,?)")
      .bind(pid, id, kind, method, amount, str(b.ref, 80) || null, nowIso(), me.id),
    ...(kind === 'deposit' ? [env.DB!.prepare("UPDATE jobs SET status = 'confirmed', updated_at = ? WHERE id = ? AND status = 'booked'").bind(nowIso(), id)] : []),
    logEvent(env, { job: id, type: 'payment', actor: me.id, payload: { kind, method, amount } }),
  ]);
  if (kind === 'deposit') later(env, () => notify.confirmed(env, id));
  return pid;
}

/** доп. работа из Пульта: клиент согласует по ссылке (/t/) или менеджер отмечает «согласовано по телефону» */
export async function jobChange(env: Env, me: Staff, id: string, b: Row) {
  const title = str(b.title, 120) || fail(400, 'title');
  const price = int(b.price, 0, 5_000_000, -1);
  if (price < 0) fail(400, 'price');
  const qty = int(b.qty, 1, 50, 1), byPhone = bool(b.phone_ok);
  const cid = crypto.randomUUID();
  await env.DB!.batch([
    env.DB!.prepare('INSERT INTO job_changes(id, job_id, title, qty, price, status, proposed_by, approved_at, approved_via) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(cid, id, title, qty, price, byPhone ? 'approved' : 'proposed', me.id, byPhone ? nowIso() : null, byPhone ? 'phone' : null),
    ...(byPhone ? [env.DB!.prepare('UPDATE jobs SET extras_total = extras_total + ? WHERE id = ?').bind(price * qty, id)] : []),
  ]);
  if (!byPhone) later(env, () => notify.changeAsk(env, id, cid, (L: Lang) => changeTitle({ extra_key: null, title }, L)));
  return cid;
}

export async function changePatch(env: Env, id: string, b: Row) {
  const c = await env.DB!.prepare('SELECT job_id, status, price, qty, included FROM job_changes WHERE id = ?').bind(id).first<Row>();
  if (!c) fail(404, 'not_found');
  const st = String(b.status || c!.status);
  if (!['proposed', 'approved', 'rejected', 'done'].includes(st)) fail(400, 'status');
  const price = b.price !== undefined ? int(b.price, 0, 5_000_000, Number(c!.price)) : Number(c!.price);
  const was = ['approved', 'done'].includes(String(c!.status)) && !c!.included ? Number(c!.price) * Number(c!.qty) : 0;
  const now = ['approved', 'done'].includes(st) && !c!.included ? price * Number(c!.qty) : 0;
  await env.DB!.batch([
    env.DB!.prepare("UPDATE job_changes SET status = ?, price = ?, approved_at = CASE WHEN ? IN ('approved','done') THEN COALESCE(approved_at, ?) ELSE approved_at END, approved_via = CASE WHEN ? = 'approved' AND approved_via IS NULL THEN 'phone' ELSE approved_via END WHERE id = ?")
      .bind(st, price, st, nowIso(), st, id),
    env.DB!.prepare('UPDATE jobs SET extras_total = extras_total + ? WHERE id = ?').bind(now - was, c!.job_id),
  ]);
}

export async function photoPatch(env: Env, id: string, b: Row) {
  await env.DB!.prepare('UPDATE photos SET visible_to_client = ? WHERE id = ?').bind(bool(b.visible_to_client) ? 1 : 0, id).run();
}

/* ---------- сотрудники и бусы ---------- */
const ROLES: Role[] = ['owner', 'manager', 'lead', 'mover', 'packer', 'driver'];
export async function staffList(env: Env, me: Staff, q: Q) {
  const from = dateOr(q.get('from')) || `${warsawDate().slice(0, 7)}-01`, to = dateOr(q.get('to')) || warsawDate(), today = warsawDate();
  const db = env.DB!;
  const [st, te, jobsN, off] = await db.batch([
    db.prepare('SELECT id, name, phone, role, lang, cost_hour, monitoring_ok, active, created_at, secret_hash IS NOT NULL AS has_secret, tg_chat IS NOT NULL AS tg FROM staff ORDER BY active DESC, role, name'),
    db.prepare('SELECT staff_id, kind, at FROM time_entries WHERE at >= ? AND at < ?').bind(...warsawRange(from, to)),
    db.prepare(`SELECT a.staff_id, COUNT(*) AS n FROM assignments a JOIN jobs j ON j.id = a.job_id WHERE j.date BETWEEN ? AND ? AND j.status != 'cancelled' GROUP BY a.staff_id`).bind(from, to),
    db.prepare("SELECT id, staff_id, from_date, to_date, kind, note, status FROM staff_off WHERE to_date >= ? AND status != 'no' ORDER BY from_date").bind(today),
  ]);
  // часы: незакрытый день считается до «сейчас» (не дольше 16 ч) и помечается day_open
  const ses = sessions(te.results as never);
  const jn = new Map((jobsN.results as Row[]).map((r) => [String(r.staff_id), Number(r.n)]));
  return (st.results as Row[]).map((s) => {
    const mine = ses.filter((x) => x.staff_id === s.id), open = mine.filter((x) => x.open).pop();
    const row: Row = { ...s, hours: Math.round((mine.reduce((a, x) => a + x.ms, 0) / 3.6e6) * 10) / 10, jobs: jn.get(String(s.id)) || 0,
      day_open: !!open, open_since: open?.start || null, open_days: mine.filter((x) => x.open).length,
      off: (off.results as Row[]).filter((o) => o.staff_id === s.id) };
    if (me.role !== 'owner') delete row.cost_hour;   // ставки — только владельцу
    return row;
  });
}

export async function staffCreate(env: Env, me: Staff, b: Row) {
  const name = str(b.name, 60) || fail(400, 'name');
  const phone = phoneNorm(b.phone) || fail(400, 'phone');
  const role = (ROLES.includes(b.role as Role) ? b.role : 'mover') as Role;
  if (role === 'owner' && me.role !== 'owner') fail(403, 'role');
  const id = `s_${rid(8)}`;
  let pin: string | null = null, hash: string | null = null;
  const given = str(b.secret, 100);
  if (given) { if (!secretOk(role, given)) fail(400, 'secret'); hash = await hashSecret(env, given); }
  else if (isCrew(role)) { pin = newPin(); hash = await hashSecret(env, pin); }
  // ставку задаёт только владелец; менеджеру (и без ставки) — ставка по умолчанию из настроек
  const def = (await rates(env)).staff_cost_hour;
  try {
    await env.DB!.prepare('INSERT INTO staff(id, name, phone, role, lang, secret_hash, cost_hour) VALUES(?,?,?,?,?,?,?)')
      .bind(id, name, phone, role, lang(b.lang, 'ru'), hash, me.role === 'owner' ? int(b.cost_hour, 0, 100000, def) : def).run();
  } catch { fail(409, 'phone_taken'); }
  return { id, pin };
}

export async function staffPatch(env: Env, me: Staff, id: string, b: Row) {
  const s = await env.DB!.prepare('SELECT role FROM staff WHERE id = ?').bind(id).first<{ role: Role }>();
  if (!s) fail(404, 'not_found');
  if ((s!.role === 'owner' || b.role === 'owner') && me.role !== 'owner') fail(403, 'role');
  const sets: string[] = [], args: unknown[] = [];
  if (b.name !== undefined) { sets.push('name = ?'); args.push(str(b.name, 60) || fail(400, 'name')); }
  if (b.phone !== undefined) { sets.push('phone = ?'); args.push(phoneNorm(b.phone) || fail(400, 'phone')); }
  if (b.role !== undefined && ROLES.includes(b.role as Role)) { sets.push('role = ?'); args.push(b.role); }
  if (b.lang !== undefined) { sets.push('lang = ?'); args.push(lang(b.lang, 'ru')); }
  if (b.cost_hour !== undefined) { if (me.role !== 'owner') fail(403, 'role'); sets.push('cost_hour = ?'); args.push(int(b.cost_hour, 0, 100000, 4000)); }
  if (b.active !== undefined) { if (id === me.id) fail(400, 'self'); sets.push('active = ?'); args.push(bool(b.active) ? 1 : 0); }
  if (!sets.length) return;
  const st = [env.DB!.prepare(`UPDATE staff SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id)];
  if (b.active !== undefined && !bool(b.active)) st.push(dropSessions(env, id));
  try { await env.DB!.batch(st); } catch { fail(409, 'phone_taken'); }
}

/** новый PIN (бригада) или пароль (Пульт); все входы сотрудника закрываются */
export async function staffSecret(env: Env, me: Staff, id: string, b: Row) {
  const s = await env.DB!.prepare('SELECT role FROM staff WHERE id = ?').bind(id).first<{ role: Role }>();
  if (!s) fail(404, 'not_found');
  if (s!.role === 'owner' && me.id !== id) fail(403, 'role');
  let secret = str(b.secret, 100);
  if (!secret) { if (!isCrew(s!.role)) fail(400, 'secret'); secret = newPin(); }
  if (!secretOk(s!.role, secret)) fail(400, 'secret');
  await env.DB!.batch([
    env.DB!.prepare('UPDATE staff SET secret_hash = ? WHERE id = ?').bind(await hashSecret(env, secret), id),
    ...(id === me.id ? [] : [dropSessions(env, id)]),
  ]);
  return isCrew(s!.role) && !str(b.secret, 100) ? secret : null;
}

/** бусы со сроками: due — техосмотр / OC ближе 14 дней (или просрочены), attn — требует внимания */
export async function vans(env: Env) {
  const today = warsawDate();
  return (await all(env.DB!.prepare('SELECT * FROM vans ORDER BY active DESC, name'))).map((v) => { const due = vanDue(v, today); return { ...v, due, attn: !!v.active && due.length > 0 }; });
}
/** новый бус (name и plate обязательны) или правка (только переданные поля) */
export async function vanSave(env: Env, id: string | null, b: Row) {
  const f: Row = {};
  if (b.name !== undefined || !id) f.name = str(b.name, 40) || fail(400, 'name');
  if (b.plate !== undefined || !id) f.plate = str(b.plate, 20).toUpperCase() || fail(400, 'plate');
  if (b.model !== undefined) f.model = str(b.model, 60) || 'Fiat Ducato L3H2';
  if (b.volume_m3 !== undefined) f.volume_m3 = num(b.volume_m3, 1, 100) || 13;
  if (b.active !== undefined) f.active = bool(b.active) ? 1 : 0;
  if (b.notes !== undefined) f.notes = str(b.notes, 500) || null;
  for (const k of ['insp_until', 'oc_until'] as const) if (b[k] !== undefined) { if (b[k] && !dateOr(b[k])) fail(400, k); f[k] = dateOr(b[k]); }
  if (b.odometer !== undefined) f.odometer = b.odometer === null || b.odometer === '' ? null : int(b.odometer, 0, 5_000_000, -1) < 0 ? fail(400, 'odometer') : int(b.odometer, 0, 5_000_000, 0);
  if (b.service_note !== undefined) f.service_note = str(b.service_note, 500) || null;
  const keys = Object.keys(f);
  try {
    if (id) {
      if (!keys.length) return id;
      const r = await env.DB!.prepare(`UPDATE vans SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => f[k]), id).run();
      if (!r.meta.changes) fail(404, 'not_found');
      // срок перенесли — напоминание о новом сроке придёт заново (ключ напоминания включает дату)
    } else {
      id = `v_${rid(6)}`;
      await env.DB!.prepare(`INSERT INTO vans(id, ${keys.join(', ')}) VALUES(?, ${keys.map(() => '?').join(', ')})`).bind(id, ...keys.map((k) => f[k])).run();
    }
  } catch (e) { if (e instanceof Error && /UNIQUE/i.test(e.message)) fail(409, 'plate_taken'); throw e; }
  return id;
}

/* ---------- наклейки и коробки ---------- */
/** N новых уникальных кодов MB-XXXXX для печати наклеек (/team/#/labels) */
export async function labels(env: Env, b: Row) {
  const n = int(b.count, 1, 500, 10);
  const codes = new Set<string>();
  while (codes.size < n) codes.add(`MB-${rid(5, BOX_ABC)}`);
  const list = [...codes];
  // одной командой на все коды (json_each), сколько бы наклеек ни печатали
  await env.DB!.prepare("INSERT OR IGNORE INTO boxes(code, status, printed_at) SELECT value, 'free', ?1 FROM json_each(?2)").bind(nowIso(), JSON.stringify(list)).run();
  return list;
}
export async function boxes(env: Env, q: Q) {
  const job = q.get('job');
  if (job && ID_RE.test(job)) return all(env.DB!.prepare('SELECT * FROM boxes WHERE job_id = ? ORDER BY room, num').bind(job));
  return all(env.DB!.prepare(`SELECT status, COUNT(*) AS n FROM boxes GROUP BY status`));
}

/* ---------- расписание (неделя × бусы/люди) ---------- */
export async function schedule(env: Env, q: Q) {
  const from = dateOr(q.get('from')) || warsawDate(), to = dateOr(q.get('to')) || warsawDate(6);
  const db = env.DB!;
  const [j, a, s, v, o] = await db.batch([
    db.prepare(`SELECT j.id, j.status, j.level, j.date, j.window, j.crew_size, j.vans_needed, j.plan_hours, j.price, j.deposit, c.name AS client,
        x.address AS addr_from, y.address AS addr_to FROM jobs j JOIN clients c ON c.id = j.client_id
        LEFT JOIN job_addresses x ON x.job_id = j.id AND x.kind = 'from' LEFT JOIN job_addresses y ON y.job_id = j.id AND y.kind = 'to'
        WHERE j.date BETWEEN ? AND ? AND j.status != 'cancelled' ORDER BY j.date, j.window`).bind(from, to),
    db.prepare(`SELECT a.* FROM assignments a JOIN jobs j ON j.id = a.job_id WHERE j.date BETWEEN ? AND ?`).bind(from, to),
    db.prepare("SELECT id, name, role, phone FROM staff WHERE active = 1 AND role IN ('lead','mover','packer','driver') ORDER BY role, name"),
    db.prepare('SELECT id, name, plate FROM vans WHERE active = 1 ORDER BY name'),
    db.prepare("SELECT o.id, o.staff_id, o.from_date, o.to_date, o.kind, o.status FROM staff_off o WHERE o.status IN ('ok','asked') AND o.from_date <= ? AND o.to_date >= ?").bind(to, from),
  ]);
  // вместимость дня = число бригад (Настройки); 0 — не задано. День сверх вместимости — over
  const cap = (await capacity(env)).jobs_per_day;
  const days: { date: string; n: number; over: boolean }[] = [];
  for (let d = from, i = 0; d <= to && i < 62; d = addDays(d, 1), i++) {
    const n = (j.results as Row[]).filter((x) => x.date === d).length;
    days.push({ date: d, n, over: cap > 0 && n > cap });
  }
  return { from, to, jobs: j.results, assignments: a.results, staff: s.results, vans: v.results, off: o.results, capacity: cap, days,
    unscheduled: (await db.prepare("SELECT j.id, j.level, c.name AS client, j.created_at FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.date IS NULL AND j.status IN ('booked','confirmed') ORDER BY j.created_at").all()).results };
}
