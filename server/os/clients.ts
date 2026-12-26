/**
 * MELBUS OS — клиенты (Пульт → «Клиенты»): список и история, правка, «забыть клиента» (RODO); готовые тексты сообщений
 * клиенту на его языке (crm/msg); сообщения клиента из кабинета; рекламации и происшествия (Пульт → «Рекламации»).
 */
import type { Env } from '../env';
import { MSG, MSG_HELLO, INCIDENTS } from '../../src/data/os';
import { PLACE } from '../../src/data/move';
import { fail, str, int, bool, lang, phoneNorm, nowIso, dmy, ID_RE, UUID_RE, logEvent, later, type Lang } from './db';
import type { Staff } from './auth';
import { company, phoneNice } from './settings';
import { fill, zl, trackLink, notify } from './notify';

type Row = Record<string, unknown>;
type Q = URLSearchParams;
const all = async <T = Row>(st: D1PreparedStatement) => (await st.all<T>()).results;

/* ---------- клиенты ---------- */
const STATS = `(SELECT COUNT(*) FROM leads l WHERE l.client_id = c.id) AS leads,
  (SELECT COUNT(*) FROM jobs j WHERE j.client_id = c.id AND j.status != 'cancelled') AS jobs,
  (SELECT COUNT(*) FROM jobs j WHERE j.client_id = c.id AND j.status IN ('done','closed')) AS jobs_done,
  (SELECT COALESCE(SUM(j.price + j.extras_total), 0) FROM jobs j WHERE j.client_id = c.id AND j.status IN ('done','closed')) AS sum,
  (SELECT MAX(j.date) FROM jobs j WHERE j.client_id = c.id AND j.status != 'cancelled') AS last_date`;

export async function clients(env: Env, q: Q) {
  const s = str(q.get('q'), 60);
  return all(env.DB!.prepare(`SELECT c.id, c.name, c.phone, c.email, c.lang, c.note, c.created_at, c.forgotten_at, ${STATS} FROM clients c
      ${s ? 'WHERE c.name LIKE ?1 OR c.phone LIKE ?1 OR c.email LIKE ?1' : ''} ORDER BY c.created_at DESC LIMIT 300`).bind(...(s ? [`%${s}%`] : [])));
}

/** сколько у клиента было заказов и заявок (для карточек «уже был: N заказов») */
export async function clientStats(env: Env, clientId: string, except: { job?: string; lead?: string } = {}) {
  const r = await env.DB!.prepare(`SELECT (SELECT COUNT(*) FROM jobs j WHERE j.client_id = ?1 AND j.status != 'cancelled' AND j.id != ?2) AS jobs,
      (SELECT COUNT(*) FROM jobs j WHERE j.client_id = ?1 AND j.status IN ('done','closed') AND j.id != ?2) AS jobs_done,
      (SELECT COUNT(*) FROM leads l WHERE l.client_id = ?1 AND l.id != ?3) AS leads`).bind(clientId, except.job || '', except.lead || '').first<{ jobs: number; jobs_done: number; leads: number }>();
  return r || { jobs: 0, jobs_done: 0, leads: 0 };
}

export async function clientGet(env: Env, id: string) {
  const db = env.DB!;
  const c = await db.prepare(`SELECT c.id, c.name, c.phone, c.email, c.lang, c.note, c.nip, c.created_at, c.forgotten_at, ${STATS} FROM clients c WHERE c.id = ?`).bind(id).first<Row>();
  if (!c) fail(404, 'not_found');
  const [ld, jb] = await db.batch([
    db.prepare('SELECT id, status, source, estimate, wish_date, route, lost_reason, created_at FROM leads WHERE client_id = ? ORDER BY created_at DESC').bind(id),
    db.prepare(`SELECT j.id, j.status, j.level, j.date, j.window, j.price, j.extras_total, j.rating, a.address AS addr_from, b.address AS addr_to,
        (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0) FROM payments p WHERE p.job_id = j.id AND p.status = 'paid') AS paid
      FROM jobs j LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to' WHERE j.client_id = ? ORDER BY j.created_at DESC`).bind(id),
  ]);
  return { ...c, leads_list: ld.results, jobs_list: jb.results };
}

export async function clientPatch(env: Env, id: string, b: Row) {
  const sets: string[] = [], args: unknown[] = [];
  if (b.name !== undefined) { sets.push('name = ?'); args.push(str(b.name, 80) || null); }
  if (b.phone !== undefined) { sets.push('phone = ?'); args.push(str(b.phone, 40) ? phoneNorm(b.phone) || fail(400, 'phone') : null); }
  if (b.email !== undefined) { sets.push('email = ?'); args.push(str(b.email, 120) || null); }
  if (b.lang !== undefined) { sets.push('lang = ?'); args.push(lang(b.lang)); }
  if (b.note !== undefined) { sets.push('note = ?'); args.push(str(b.note, 2000) || null); }
  if (!sets.length) return;
  const st = [env.DB!.prepare(`UPDATE clients SET ${sets.join(', ')} WHERE id = ? AND forgotten_at IS NULL`).bind(...args, id)];
  // язык клиента — это и язык сообщений по его текущим заказам
  if (b.lang !== undefined) st.push(env.DB!.prepare("UPDATE jobs SET lang = ? WHERE client_id = ? AND status IN ('booked','confirmed','in_progress')").bind(lang(b.lang), id));
  const r = await env.DB!.batch(st);
  if (!r[0].meta.changes) fail(404, 'not_found');
}

/**
 * RODO «право быть забытым»: имя, телефон, e-mail, заметки и коды домофонов стираются, фото и видео удаляются из хранилища.
 * Заказы, суммы и оплаты остаются (бухгалтерский учёт), но уже без личных данных.
 */
export async function clientForget(env: Env, me: Staff, id: string) {
  const db = env.DB!;
  const cl = await db.prepare('SELECT phone FROM clients WHERE id = ?').bind(id).first<{ phone: string | null }>();
  if (!cl) fail(404, 'not_found');
  const phone = String(cl!.phone || '').length >= 9 ? String(cl!.phone) : '';
  const jobs = (await all<{ id: string }>(db.prepare('SELECT id FROM jobs WHERE client_id = ?').bind(id))).map((j) => j.id);
  const leads = await all<{ id: string; videos_json: string | null }>(db.prepare('SELECT id, videos_json FROM leads WHERE client_id = ?').bind(id));
  let photos = 0, videos = 0;
  for (const job of jobs) {
    const ph = await all<{ r2_key: string; has_thumb: number }>(db.prepare('SELECT r2_key, has_thumb FROM photos WHERE job_id = ?').bind(job));
    if (env.MEDIA && ph.length) {
      const keys = ph.flatMap((p) => [p.r2_key, ...(p.has_thumb ? [p.r2_key.replace(/\.(\w+)$/, '_s.$1')] : [])]);
      for (let i = 0; i < keys.length; i += 500) await env.MEDIA.delete(keys.slice(i, i + 500));
    }
    photos += ph.length;
  }
  for (const l of leads) {
    const keys = [...String(l.videos_json || '').matchAll(/\/api\/video\/(quotes\/[^?"\\]+)/g)].map((m) => decodeURIComponent(m[1]));
    if (env.VIDEOS && keys.length) await env.VIDEOS.delete(keys);
    if (env.VIDEOS) await env.VIDEOS.delete(`offers/${l.id}.json`).catch(() => {});
    videos += keys.length;
  }
  const J = '(SELECT id FROM jobs WHERE client_id = ?)', LD = '(SELECT id FROM leads WHERE client_id = ?)';
  // адреса: район из подсказок формы («Warszawa, Mokotów») оставляем для статистики, улицу и дом, вписанные вручную, стираем
  const place = (v: unknown) => (typeof v === 'string' && PLACE[v] ? v : '');
  const scrub = (raw: string | null, offer = false) => {
    if (!raw) return raw;
    try {
      const o = JSON.parse(raw) as Record<string, unknown>;
      const m = (offer ? o.move : o) as { from?: { place?: unknown }; to?: { place?: unknown } } | undefined;
      if (m?.from) m.from.place = place(m.from.place);
      if (m?.to) m.to.place = place(m.to.place);
      if (offer) Object.assign(o, { name: '', phone: '', note: '', from: place(o.from), to: place(o.to) });
      return JSON.stringify(o);
    } catch { return null; }
  };
  const moves: D1PreparedStatement[] = [];
  for (const r of await all<{ id: string; move_json: string | null }>(db.prepare('SELECT id, move_json FROM jobs WHERE client_id = ?').bind(id))) moves.push(db.prepare('UPDATE jobs SET move_json = ? WHERE id = ?').bind(scrub(r.move_json), r.id));
  for (const r of await all<{ id: string; move_json: string | null; route: string | null }>(db.prepare('SELECT id, move_json, route FROM leads WHERE client_id = ?').bind(id)))
    moves.push(db.prepare('UPDATE leads SET move_json = ?, route = ? WHERE id = ?').bind(scrub(r.move_json), String(r.route || '').split(' → ').map(place).filter(Boolean).join(' → ') || null, r.id));
  for (const r of await all<{ id: string; data_json: string }>(db.prepare(`SELECT id, data_json FROM offers WHERE lead_id IN ${LD}`).bind(id))) moves.push(db.prepare('UPDATE offers SET data_json = ? WHERE id = ?').bind(scrub(r.data_json, true) || '{}', r.id));
  for (const r of await all<{ job_id: string; kind: string; address: string }>(db.prepare(`SELECT job_id, kind, address FROM job_addresses WHERE job_id IN ${J}`).bind(id)))
    if (!place(r.address)) moves.push(db.prepare("UPDATE job_addresses SET address = '' WHERE job_id = ? AND kind = ?").bind(r.job_id, r.kind));
  await db.batch([
    ...moves,
    db.prepare(`DELETE FROM photos WHERE job_id IN ${J}`).bind(id),
    db.prepare(`UPDATE job_addresses SET access_notes = NULL, client_note = NULL WHERE job_id IN ${J}`).bind(id),
    db.prepare('UPDATE jobs SET client_comment = NULL, client_tg_chat = NULL, notes = NULL WHERE client_id = ?').bind(id),
    db.prepare(`UPDATE job_changes SET approved_name = NULL, signature_photo = NULL WHERE job_id IN ${J}`).bind(id),
    db.prepare(`UPDATE stages SET checklist_json = NULL WHERE stage = 9 AND job_id IN ${J}`).bind(id),
    db.prepare(`UPDATE incidents SET text = NULL, client_text = NULL WHERE source = 'client' AND job_id IN ${J}`).bind(id),
    db.prepare(`DELETE FROM client_msgs WHERE job_id IN ${J}`).bind(id),
    // журнал сообщений Telegram: всё про заказы клиента, его заявки (по номеру) и сообщения с его телефоном
    db.prepare(`DELETE FROM notif_log WHERE job_id IN (SELECT id FROM jobs WHERE client_id = ?1)
        OR EXISTS (SELECT 1 FROM leads l WHERE l.client_id = ?1 AND notif_log.text LIKE '%' || l.id || '%')
        OR (?2 != '' AND notif_log.text LIKE '%' || ?2 || '%')`).bind(id, phone),
    db.prepare(`UPDATE events SET payload = NULL WHERE (job_id IN ${J} AND type IN ('handover','change_sign','client_msg','client_claim','client_note','note','incident')) OR lead_id IN ${LD}`).bind(id, id),
    db.prepare('UPDATE leads SET note = NULL, videos_json = NULL, next_note = NULL WHERE client_id = ?').bind(id),
    db.prepare("UPDATE clients SET name = 'Клиент удалён', phone = NULL, email = NULL, nip = NULL, note = NULL, forgotten_at = ? WHERE id = ?").bind(nowIso(), id),
    logEvent(env, { type: 'client_forgotten', actor: me.id, payload: { client: id, jobs: jobs.length, photos, videos } }),
  ]);
  return { jobs: jobs.length, leads: leads.length, photos, videos };
}

/* ---------- готовые тексты клиенту ---------- */
/** GET crm/msg?job=|lead=&tpl=[&lang=] → { text, wa, tg, phone } */
export async function msg(env: Env, q: Q) {
  const db = env.DB!;
  const tpl = MSG.find((m) => m.id === q.get('tpl')) || fail(400, 'tpl');
  const jobId = q.get('job'), leadId = q.get('lead');
  let c: { name: string | null; phone: string | null; lang: string } | null = null;
  const v: Record<string, string> = {};
  let L: Lang = 'pl';
  const comp = await company(env);
  if (jobId && ID_RE.test(jobId)) {
    if (!tpl.for.includes('job')) fail(400, 'tpl');
    const j = await db.prepare(`SELECT j.date, j.window, j.price, j.extras_total, j.lang, j.track_token, j.lead_id, c.name, c.phone, c.lang AS clang FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.id = ?`).bind(jobId).first<Row>();
    if (!j) fail(404, 'not_found');
    L = lang(q.get('lang') || j!.lang || j!.clang);
    c = { name: j!.name as string | null, phone: j!.phone as string | null, lang: L };
    Object.assign(v, { date: dmy(j!.date as string), window: String(j!.window || ''), price: zl(Number(j!.price) + Number(j!.extras_total), L), link: trackLink(env, String(j!.track_token), L) });
    if (tpl.id === 'offer') v.link = String((await db.prepare('SELECT url FROM offers WHERE lead_id = ? ORDER BY created_at DESC LIMIT 1').bind(j!.lead_id || '').first<{ url: string }>())?.url || '');
    if (tpl.id === 'review') v.link = (await reviewUrl(env)) || v.link;
  } else if (leadId && ID_RE.test(leadId)) {
    if (!tpl.for.includes('lead')) fail(400, 'tpl');
    const l = await db.prepare('SELECT l.wish_date, l.estimate, c.name, c.phone, c.lang FROM leads l JOIN clients c ON c.id = l.client_id WHERE l.id = ?').bind(leadId).first<Row>();
    if (!l) fail(404, 'not_found');
    L = lang(q.get('lang') || l!.lang);
    c = { name: l!.name as string | null, phone: l!.phone as string | null, lang: L };
    const o = await db.prepare("SELECT url, total, date, window FROM offers WHERE lead_id = ? ORDER BY created_at DESC LIMIT 1").bind(leadId).first<{ url: string; total: number; date: string | null; window: string | null }>();
    Object.assign(v, { date: dmy(o?.date || (l!.wish_date as string)), window: o?.window || '', price: o ? zl(o.total, L) : '', link: o?.url || '' });
  } else fail(400, 'ref');
  const first = String(c!.name || '').trim().split(/\s+/)[0] || '';
  v.hello = first ? fill(MSG_HELLO.name[L], { name: first }) : MSG_HELLO.plain[L];
  v.phone = comp.phone ? phoneNice(comp.phone) : '';
  const text = fill(tpl.text[L], v);
  const digits = String(c!.phone || '').replace(/\D/g, '');
  return { tpl: tpl.id, lang: L, text, phone: c!.phone || null,
    wa: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null,
    tg: digits ? `https://t.me/+${digits}` : null,
    templates: MSG.filter((m) => m.for.includes(jobId ? 'job' : 'lead')).map((m) => ({ id: m.id, t: m.t.ru })) };
}
const reviewUrl = async (env: Env) => {
  const r = await env.DB!.prepare("SELECT value FROM settings WHERE key = 'review_url'").first<{ value: string }>();
  try { return r ? String(JSON.parse(r.value) || '') : ''; } catch { return ''; }
};

/* ---------- сообщения клиента из кабинета ---------- */
export async function clientMsgs(env: Env, q: Q) {
  const where: string[] = [], args: unknown[] = [];
  if (q.get('open') === '1') where.push('m.seen_at IS NULL');
  if (q.get('job')) { where.push('m.job_id = ?'); args.push(q.get('job')); }
  return all(env.DB!.prepare(`SELECT m.id, m.job_id, m.kind, m.text, m.date, m.at, m.seen_at, s.name AS seen_by_name, c.name AS client, c.phone, j.date AS job_date FROM client_msgs m
      JOIN jobs j ON j.id = m.job_id JOIN clients c ON c.id = j.client_id LEFT JOIN staff s ON s.id = m.seen_by ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.at DESC LIMIT 200`).bind(...args));
}
export async function clientMsgSeen(env: Env, me: Staff, id: string) {
  const r = await env.DB!.prepare('UPDATE client_msgs SET seen_at = COALESCE(seen_at, ?), seen_by = COALESCE(seen_by, ?) WHERE id = ?').bind(nowIso(), me.id, id).run();
  if (!r.meta.changes) fail(404, 'not_found');
}

/* ---------- рекламации и происшествия ---------- */
const KIND = INCIDENTS.map((i) => i.id), STATUS = ['new', 'work', 'done'], SOURCE = ['crew', 'client', 'office'];
export async function incidents(env: Env, q: Q) {
  const where: string[] = [], args: unknown[] = [];
  const st = q.get('status'), src = q.get('source');
  if (st === 'open') where.push("i.status != 'done'");
  else if (st && STATUS.includes(st)) { where.push('i.status = ?'); args.push(st); }
  if (src && SOURCE.includes(src)) { where.push('i.source = ?'); args.push(src); }
  if (q.get('job')) { where.push('i.job_id = ?'); args.push(q.get('job')); }
  const rows = await all(env.DB!.prepare(`SELECT i.id, i.job_id, i.kind, i.severity, i.text, i.source, i.status, i.amount, i.client_text, i.resolution, i.reported_at, i.resolved_at, i.item_id, i.box_code,
      s.name AS reported_by_name, c.name AS client, c.phone, j.date,
      (SELECT GROUP_CONCAT(p.id) FROM photos p WHERE p.incident_id = i.id) AS photos
    FROM incidents i JOIN jobs j ON j.id = i.job_id JOIN clients c ON c.id = j.client_id LEFT JOIN staff s ON s.id = i.reported_by
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.status = 'done', i.reported_at DESC LIMIT 300`).bind(...args));
  return rows.map((r) => ({ ...r, photos: r.photos ? String(r.photos).split(',') : [] }));
}

/** вручную из Пульта (клиент позвонил, менеджер заметил) */
export async function incidentCreate(env: Env, me: Staff, b: Row) {
  const job = str(b.job ?? b.job_id, 40);
  if (!ID_RE.test(job) || !(await env.DB!.prepare('SELECT 1 AS x FROM jobs WHERE id = ?').bind(job).first())) fail(404, 'job');
  const text = str(b.text, 1000) || fail(400, 'text');
  const id = crypto.randomUUID();
  await env.DB!.prepare('INSERT INTO incidents(id, job_id, kind, severity, text, source, status, amount, reported_by, reported_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(id, job, KIND.includes(String(b.kind)) ? b.kind : 'other', int(b.severity, 1, 3, 2), text, b.source === 'client' ? 'client' : 'office', 'new', int(b.amount, 0, 10_000_000, 0), me.id, nowIso()).run();
  return id;
}

export async function incidentPatch(env: Env, id: string, b: Row) {
  const sets: string[] = [], args: unknown[] = [];
  const set = (c: string, v: unknown) => { sets.push(`${c} = ?`); args.push(v); };
  if (b.resolution !== undefined) set('resolution', str(b.resolution, 1000) || null);
  if (b.client_text !== undefined) set('client_text', str(b.client_text, 1000) || null);
  if (b.amount !== undefined) set('amount', int(b.amount, 0, 10_000_000, -1) < 0 ? fail(400, 'amount') : int(b.amount, 0, 10_000_000, 0));
  if (b.severity !== undefined) set('severity', int(b.severity, 1, 3, 2));
  if (b.kind !== undefined) set('kind', KIND.includes(String(b.kind)) ? b.kind : fail(400, 'kind'));
  // старый вид { resolved: true } = статус «решена»
  const st = b.status !== undefined ? (STATUS.includes(String(b.status)) ? String(b.status) : fail(400, 'status')) : b.resolved !== undefined ? (bool(b.resolved) ? 'done' : 'work') : null;
  if (st) { set('status', st); sets.push(st === 'done' ? 'resolved_at = COALESCE(resolved_at, ?)' : 'resolved_at = NULL'); if (st === 'done') args.push(nowIso()); }
  if (!sets.length) return;
  const r = await env.DB!.prepare(`UPDATE incidents SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (!r.meta.changes) fail(404, 'not_found');
}

/** клиент: рекламация из кабинета (фото уже загружены через t/<token>/photo/<uuid>) */
export async function claimCreate(env: Env, job: string, b: Row) {
  const text = str(b.text, 2000);
  if (text.length < 5) fail(400, 'text');
  const ids = [...new Set((Array.isArray(b.photos) ? b.photos : []).filter((x) => typeof x === 'string' && UUID_RE.test(x)).map((x) => String(x).toLowerCase()))].slice(0, 5);
  const id = crypto.randomUUID();
  const kind = ['damage', 'delay', 'other'].includes(String(b.kind)) ? String(b.kind) : 'other';
  const db = env.DB!;
  await db.batch([
    db.prepare("INSERT INTO incidents(id, job_id, kind, severity, text, source, status, reported_by, reported_at) VALUES(?,?,?,2,?,'client','new','client',?)").bind(id, job, kind, text, nowIso()),
    ...ids.map((p) => db.prepare("UPDATE photos SET incident_id = ? WHERE id = ? AND job_id = ? AND kind2 = 'claim' AND incident_id IS NULL").bind(id, p, job)),
    logEvent(env, { job, type: 'client_claim', actor: 'client', payload: { iid: id, text: text.slice(0, 300), photos: ids.length } }),
  ]);
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM photos WHERE incident_id = ?').bind(id).first<{ n: number }>())?.n || 0;   // чужие фото не прикрепляются
  later(env, () => notify.claim(env, job, text.slice(0, 600), n));
  return id;
}

/** рекламации заказа для кабинета клиента */
export async function claimsOf(env: Env, job: string) {
  const rows = await all(env.DB!.prepare(`SELECT i.id, i.kind, i.text, i.status, i.client_text, i.amount, i.reported_at, i.resolved_at,
      (SELECT GROUP_CONCAT(p.id) FROM photos p WHERE p.incident_id = i.id AND p.visible_to_client = 1) AS photos FROM incidents i WHERE i.job_id = ? AND i.source = 'client' ORDER BY i.reported_at`).bind(job));
  return rows.map((r) => ({ ...r, photos: r.photos ? String(r.photos).split(',') : [] }));
}
