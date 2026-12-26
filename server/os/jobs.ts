/**
 * MELBUS OS — заказы (переезды): создание (из принятой оферты или вручную в Пульте), полная карточка для бригады и Пульта,
 * короткая карточка для клиента (страница /t/). Список вещей и допов берётся из формы «Что у вас дома» (move.ts),
 * та же формула calc() даёт план часов, людей и бусов.
 */
import type { Env } from '../env';
import { ITEM, P, EXTRAS, calc, asmOn, specOf } from '../../src/data/move';
import { mf } from '../../src/content/moveform';
import { BOX_ROOMS, STAGES, flow, ITEM_STEPS } from '../../src/data/os';
import { cleanMove, type MovePayload } from '../move';
import { route } from '../../src/data/move';
import { fail, rid, json, nextJobId, phoneNorm, str, int, lang, dateOr, logEvent, type Lang } from './db';

const FLAG_TITLE = { kitchen: mf.kitchen, ahead: mf.ahead, unpack: mf.unpack } as const;
type Flag = keyof typeof FLAG_TITLE;

export interface AddrIn { address?: unknown; floor?: unknown; lift?: unknown; house?: unknown; door?: unknown; access_notes?: unknown }
export interface JobIn {
  client?: { name?: unknown; phone?: unknown; lang?: unknown; email?: unknown };
  client_id?: string; lead_id?: string | null; offer_id?: string | null;
  level?: unknown; pay?: unknown; date?: unknown; window?: unknown; price?: unknown; deposit?: unknown; notes?: unknown;
  move?: MovePayload; from?: AddrIn; to?: AddrIn; lang?: unknown;
}

/** клиент по телефону (или новый) */
export async function clientFor(env: Env, c: { name?: unknown; phone?: unknown; lang?: unknown; email?: unknown }) {
  const phone = phoneNorm(c.phone);
  const name = str(c.name, 80);
  if (phone) {
    const old = await env.DB!.prepare('SELECT id, name FROM clients WHERE phone = ? ORDER BY created_at LIMIT 1').bind(phone).first<{ id: string; name: string | null }>();
    if (old) {
      if (name && !old.name) await env.DB!.prepare('UPDATE clients SET name = ? WHERE id = ?').bind(name, old.id).run();
      return old.id;
    }
  }
  const id = `c_${rid(10)}`;
  await env.DB!.prepare('INSERT INTO clients(id, name, phone, email, lang) VALUES(?,?,?,?,?)')
    .bind(id, name || null, phone || null, str(c.email, 120) || null, lang(c.lang)).run();
  return id;
}

const addr = (a: AddrIn | undefined, def: { address: string; floor: number; lift: boolean; house: number; door: number }) => ({
  address: str(a?.address, 200) || def.address,
  floor: int(a?.floor, 0, 40, def.floor), lift: a?.lift === undefined ? (def.lift ? 1 : 0) : (a.lift === true || a.lift === 1 ? 1 : 0),
  house: int(a?.house, 0, 2, def.house), door: int(a?.door, 0, 2, def.door), access_notes: str(a?.access_notes, 500) || null,
});

/** Создать заказ. Цена в грошах; если не задана — считается формулой по списку вещей. */
export async function createJob(env: Env, x: JobIn, actor: string) {
  const db = env.DB!;
  const S = cleanMove(x.move || {});
  if (x.level !== undefined) S.level = int(x.level, 1, 3, S.level);
  const r = calc(S);
  const id = await nextJobId(env);
  const clientId = x.client_id || (await clientFor(env, { ...x.client, lang: x.client?.lang ?? x.lang }));
  // язык заказа (сообщения клиенту): язык оферты или сайта, иначе язык клиента
  const jobLang = x.lang ? lang(x.lang) : lang((await db.prepare('SELECT lang FROM clients WHERE id = ?').bind(clientId).first<{ lang: string }>())?.lang);
  const price = int(x.price, 0, 100_000_00, r.empty ? 0 : Math.round(r.total) * 100);
  const deposit = int(x.deposit, 0, price, 0);
  const hasAsm = S.list.some((e) => asmOn(e, S.level, S.asmAll) || (ITEM[e.id]?.kind === 'ward' && e.cond === 'fix'));
  const def = (e: typeof S.from) => ({ address: e.place, floor: e.floor, lift: e.lift, house: e.house, door: e.door });
  const from = addr(x.from, def(S.from)), to = addr(x.to, def(S.to));
  // строки вещей, включённых работ и шагов вставляются одной командой каждая (json_each): число обращений к базе не зависит от числа вещей
  const X = (i: number) => `json_extract(value, '$[${i}]')`;
  const st: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO jobs(id, offer_id, lead_id, client_id, level, pay, lang, date, window, price, deposit, plan_hours, crew_size, vans_needed,
        boxes_planned, move_json, notes, track_token) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id, x.offer_id || null, x.lead_id || null, clientId, S.level, x.pay === 'hourly' || S.level === 1 ? 'hourly' : 'fixed', jobLang,
        dateOr(x.date), str(x.window, 40) || null, price, deposit, r.empty ? null : Math.round(r.dur * 10) / 10, r.crew || null, r.buses || null,
        S.boxes, JSON.stringify(x.move || {}), str(x.notes, 2000) || null, rid(24)),
    db.prepare('INSERT INTO job_addresses(job_id, kind, address, floor, lift, house, door, access_notes) VALUES(?,?,?,?,?,?,?,?), (?,?,?,?,?,?,?,?)')
      .bind(id, 'from', from.address, from.floor, from.lift, from.house, from.door, from.access_notes, id, 'to', to.address, to.floor, to.lift, to.house, to.door, to.access_notes),
  ];
  const items = S.level > 1 ? S.list.map((e) => {
    const sp = specOf(e), on = asmOn(e, S.level, S.asmAll);
    return [`i_${rid(10)}`, e.id, JSON.stringify(e), e.n, on ? 1 : 0, Math.round((sp.c + (on ? sp.a : 0)) * e.n)];
  }) : [];
  if (items.length) st.push(db.prepare(`INSERT INTO job_items(id, job_id, item_key, entry_json, qty, asm, plan_min)
      SELECT ${X(0)}, ?1, ${X(1)}, ${X(2)}, ${X(3)}, ${X(4)}, ${X(5)} FROM json_each(?2) ORDER BY key`).bind(id, JSON.stringify(items)));
  const included: unknown[][] = [];
  for (const ex of EXTRAS) { const n = S.extras[ex.id] || 0; if (n) included.push([`x_${rid(10)}`, ex.id, ex.name.ru, n]); }
  for (const f of ['kitchen', 'ahead', 'unpack'] as Flag[]) if (S[f]) included.push([`x_${rid(10)}`, f, FLAG_TITLE[f].ru, 1]);
  if (included.length) st.push(db.prepare(`INSERT INTO job_changes(id, job_id, extra_key, title, qty, price, included, status, approved_via)
      SELECT ${X(0)}, ?1, ${X(1)}, ${X(2)}, ${X(3)}, 0, 1, 'approved', 'offer' FROM json_each(?2) ORDER BY key`).bind(id, JSON.stringify(included)));
  st.push(db.prepare('INSERT INTO stages(job_id, stage) SELECT ?1, value FROM json_each(?2)').bind(id, JSON.stringify(flow(S.level, hasAsm))));
  st.push(logEvent(env, { job: id, lead: x.lead_id, type: 'job_created', actor, payload: { offer: x.offer_id || null, price } }));
  if (x.lead_id) st.push(db.prepare("UPDATE leads SET status = 'won', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(x.lead_id));
  await db.batch(st);
  return id;
}

/* ---------- чтение ---------- */
type Row = Record<string, unknown>;
interface StageRow { stage: number; status: string; started_at: string | null; ended_at: string | null; checklist_json: string | null }
interface ChangeRow extends Row { id: string; extra_key: string | null; title: string; qty: number; price: number; included: number; status: string; approved_at: string | null; approved_via: string | null }
const stepsFor = (key: string, asm: boolean): string => {
  const kind = ITEM[key]?.kind || '';
  if (kind === 'conn') return 'conn';
  if (kind === 'tv') return 'tv';
  return asm ? 'asm' : 'plain';
};
export function itemView(row: Row, L: Lang, level: number) {
  const e = json<{ id: string; n: number; sel: Record<string, number>; cond?: string }>(row.entry_json as string, { id: String(row.item_key), n: 1, sel: {} });
  const it = ITEM[e.id];
  const parts = it ? (it.p || []).map((k) => P[k]?.opts[e.sel?.[k] ?? 0]?.t[L]).filter(Boolean) : [];
  if (it?.kind === 'ward' && e.cond && e.cond !== 'ok') parts.push(({ whole: mf.wWhole, fix: mf.wFix, drop: mf.wDrop } as Record<string, Record<Lang, string>>)[e.cond]?.[L]);
  const asm = !!row.asm;
  if (it && specOf(e as never).a > 0 && level > 1) parts.push((asm ? mf.wAsm : mf.wNoAsm)[L]);
  const steps = stepsFor(e.id, asm);
  return {
    id: row.id, key: e.id, name: it ? it.name[L] : String(row.item_key), spec: parts.filter(Boolean).join(', '), qty: row.qty, asm,
    icon: it ? it.iconFor({ ...it.def, ...e.sel }) : 'box', cond: e.cond || 'ok', step: row.step, steps,
    stepNames: ITEM_STEPS[steps].map((s) => s[L]), plan_min: row.plan_min,
  };
}
export const changeTitle = (row: Row, L: Lang) => {
  const k = row.extra_key as string | null;
  const ex = k ? EXTRAS.find((e) => e.id === k) : null;
  if (ex) return ex.name[L];
  if (k && k in FLAG_TITLE) return FLAG_TITLE[k as Flag][L];
  return String(row.title || '');
};

/** Полная карточка заказа (бригада, Пульт). Возвращает null, если нет. */
export async function loadJob(env: Env, id: string, L: Lang = 'ru') {
  const db = env.DB!;
  const job = await db.prepare(`SELECT j.*, c.name AS client_name, c.phone AS client_phone, c.lang AS client_lang, c.email AS client_email
      FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.id = ?`).bind(id).first<Row>();
  if (!job) return null;
  const [ad, it, ch, cr, sg, bx, ph, pa, inc] = await db.batch([
    db.prepare('SELECT kind, address, floor, lift, house, door, access_notes, client_note FROM job_addresses WHERE job_id = ?').bind(id),
    db.prepare('SELECT * FROM job_items WHERE job_id = ? ORDER BY rowid').bind(id),
    db.prepare('SELECT * FROM job_changes WHERE job_id = ? ORDER BY created_at').bind(id),
    db.prepare(`SELECT a.staff_id, a.role, a.van_id, s.name, s.phone, v.name AS van_name, v.plate FROM assignments a JOIN staff s ON s.id = a.staff_id
        LEFT JOIN vans v ON v.id = a.van_id WHERE a.job_id = ? ORDER BY CASE a.role WHEN 'lead' THEN 0 WHEN 'driver' THEN 1 ELSE 2 END, s.name`).bind(id),
    db.prepare('SELECT stage, status, started_at, ended_at, checklist_json FROM stages WHERE job_id = ? ORDER BY stage').bind(id),
    db.prepare('SELECT code, room, num, contents, fragile, first_night, status, van_id, packed_at, loaded_at, unloaded_at, placed_at, unpacked_at FROM boxes WHERE job_id = ? ORDER BY room, num').bind(id),
    db.prepare('SELECT id, stage, COALESCE(kind2, kind) AS kind, box_code, item_id, incident_id, has_thumb, taken_at, taken_by, lat, lng, visible_to_client FROM photos WHERE job_id = ? ORDER BY taken_at').bind(id),
    db.prepare('SELECT * FROM payments WHERE job_id = ? ORDER BY paid_at').bind(id),
    db.prepare('SELECT * FROM incidents WHERE job_id = ? ORDER BY reported_at').bind(id),
  ]);
  const level = Number(job.level);
  const A = (k: string) => (ad.results as Row[]).find((a) => a.kind === k) || null;
  const paid = (pa.results as Row[]).filter((p) => p.status === 'paid').reduce((s, p) => s + (p.kind === 'refund' ? -1 : 1) * Number(p.amount), 0);
  const total = Number(job.price) + Number(job.extras_total);
  const depositPaid = (pa.results as Row[]).filter((p) => p.status === 'paid' && p.kind === 'deposit').reduce((s, p) => s + Number(p.amount), 0);
  let routeKm: number | null = null;
  try { const rt = route(cleanMove(json<MovePayload>(job.move_json as string, {}))); routeKm = rt ? Math.round(rt.ab) : null; } catch { routeKm = null; }
  return {
    id: job.id, status: job.status, level, pay: job.pay, lang: job.lang, date: job.date, window: job.window,
    price: job.price, deposit: job.deposit, extras_total: job.extras_total, total, paid, due: Math.max(0, total - paid),
    deposit_paid: depositPaid, route_km: routeKm, client_tg: !!job.client_tg_chat,
    plan_hours: job.plan_hours, crew_size: job.crew_size, vans_needed: job.vans_needed, boxes_planned: job.boxes_planned,
    notes: job.notes, rooms: json(job.rooms_json as string, null), rating: job.rating, client_comment: job.client_comment,
    offer_id: job.offer_id, lead_id: job.lead_id, track_token: job.track_token, created_at: job.created_at, done_at: job.done_at,
    client: { id: job.client_id, name: job.client_name, phone: job.client_phone, lang: job.client_lang, email: job.client_email },
    from: A('from'), to: A('to'),
    crew: cr.results,
    stages: (sg.results as unknown as StageRow[]).map(({ checklist_json, ...s }) => ({ ...s, key: STAGES[s.stage - 1].key, checklist: json<unknown>(checklist_json, []) })),
    items: (it.results as Row[]).map((r) => itemView(r, L, level)),
    changes: (ch.results as unknown as ChangeRow[]).map((c) => ({ ...c, title: changeTitle(c, L) })),
    boxes: bx.results, photos: ph.results, payments: pa.results, incidents: inc.results,
  };
}

export type JobFull = NonNullable<Awaited<ReturnType<typeof loadJob>>>;

/** Карточка для клиента (без телефонов бригады, координат, внутренних заметок и себестоимости). */
export async function clientView(env: Env, token: string, L: Lang) {
  const row = await env.DB!.prepare('SELECT id FROM jobs WHERE track_token = ?').bind(token).first<{ id: string }>();
  if (!row) fail(404, 'not_found');
  const j = (await loadJob(env, row!.id, L))!;
  const seen = (s: string) => j.stages.find((x) => x.key === s);
  const cur = j.stages.find((s) => s.status === 'active') || null;
  return {
    id: j.id, status: j.status, level: j.level, pay: j.pay, date: j.date, window: j.window, lang: j.lang,
    price: j.price, deposit: j.deposit, deposit_paid: j.deposit_paid, extras_total: j.extras_total, total: j.total, paid: j.paid, due: j.due,
    client: { name: j.client.name }, tg: j.client_tg,
    from: j.from ? { address: j.from.address, floor: j.from.floor, lift: j.from.lift, client_note: j.from.client_note || null } : null,
    to: j.to ? { address: j.to.address, floor: j.to.floor, lift: j.to.lift, client_note: j.to.client_note || null } : null,
    crew: (j.crew as Row[]).map((c) => ({ name: String(c.name).split(' ')[0], role: c.role, plate: c.plate || null })),
    stages: j.stages.map((s) => ({ stage: s.stage, key: s.key, status: s.status, started_at: s.started_at, ended_at: s.ended_at })),
    current: cur ? cur.key : null, arrived: seen('arrive')?.status === 'done',
    items: j.items.map((i) => ({ id: i.id, name: i.name, spec: i.spec, qty: i.qty, icon: i.icon, step: i.step, stepNames: i.stepNames })),
    boxes: (j.boxes as Row[]).map((b) => ({ ...b, van_id: undefined })),
    photos: (j.photos as Row[]).filter((p) => p.visible_to_client && p.kind !== 'signature' && p.kind !== 'odometer' && p.kind !== 'receipt' && p.kind !== 'claim')
      .map((p) => ({ id: p.id, stage: p.stage, kind: p.kind, box_code: p.box_code, item_id: p.item_id, has_thumb: p.has_thumb, taken_at: p.taken_at })),
    changes: j.changes.filter((c) => !c.included).map((c) => ({ id: c.id, title: c.title, qty: c.qty, price: c.price, status: c.status, approved_at: c.approved_at, approved_via: c.approved_via })),
    included: j.changes.filter((c) => c.included).map((c) => ({ title: c.title, qty: c.qty })),
    rating: j.rating, client_comment: j.client_comment, done_at: j.done_at, rooms: BOX_ROOMS.map((r) => ({ id: r.id, c: r.c, n: r.n[L] })),
  };
}

/** доступ бригады к заказу: назначен на него (владелец и менеджер — ко всем) */
export async function canSee(env: Env, staff: { id: string; role: string }, jobId: string) {
  if (staff.role === 'owner' || staff.role === 'manager') return true;
  const r = await env.DB!.prepare('SELECT 1 AS x FROM assignments WHERE job_id = ? AND staff_id = ?').bind(jobId, staff.id).first();
  return !!r;
}
