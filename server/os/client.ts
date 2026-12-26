/**
 * MELBUS OS — клиент и фото.
 * Страница переезда /t/#<токен> (кабинет клиента), согласие на доп. работу по ссылке, оценка;
 * QR на коробке /b/<код>: свой (с токеном заказа) видит содержимое и фото, чужой — только «Коробка MELBUS».
 * Фото: телефон бригады сжимает (WebP ~1600 px + превью 400 px) и отправляет сюда; хранятся в R2 (MEDIA).
 */
import type { Env } from '../env';
import { BOX_ROOMS } from '../../src/data/os';
import { brand } from '../../src/config/brand';
import { fail, str, int, num, bool, isoOr, nowIso, lang, dateOr, json, BOX_RE, UUID_RE, ID_RE, logEvent, rateLimit, later, type Lang } from './db';
import { sha256, type Staff } from './auth';
import { clientView, canSee, changeTitle, loadJob } from './jobs';
import { notify } from './notify';
import { claimCreate, claimsOf } from './clients';
import { clientLink, clientUnlink } from './tg';

type Row = Record<string, unknown>;
const TOKEN_RE = /^[a-z0-9]{24}$/;
const CLAIM_DAYS = 14;
const jobByToken = async (env: Env, token: string) => {
  if (!TOKEN_RE.test(token)) fail(404, 'not_found');
  const j = await env.DB!.prepare('SELECT id FROM jobs WHERE track_token = ?').bind(token).first<{ id: string }>();
  return j ? j.id : fail(404, 'not_found');
};
/** рекламацию можно подать, когда переезд начался, и ещё 14 дней после завершения */
const claimWindow = (j: { status: unknown; done_at: unknown }) => {
  const until = j.done_at ? new Date(Date.parse(String(j.done_at)) + CLAIM_DAYS * 864e5).toISOString() : null;
  const started = ['in_progress', 'done', 'closed'].includes(String(j.status));
  return { can: started && (!until || until > nowIso()), until, started };
};

/** кабинет клиента: карточка + рекламации, сообщения, можно ли подать рекламацию и открыть протокол */
export async function track(env: Env, token: string, L: Lang) {
  const j = await clientView(env, token, L);
  const job = String(j.id);
  const msgs = (await env.DB!.prepare('SELECT id, kind, text, date, at, seen_at IS NOT NULL AS seen FROM client_msgs WHERE job_id = ? ORDER BY at DESC LIMIT 30').bind(job).all()).results;
  const w = claimWindow(j);
  return { ...j, claims: await claimsOf(env, job), messages: msgs, can_claim: w.can, claim_until: w.until,
    protocol: ['done', 'closed'].includes(String(j.status)) || j.stages.some((s) => s.key === 'accept' && s.status === 'done') };
}

/* ---------- этап 2: клиент пишет, просит перенос, оставляет заметку, рекламацию, распаковывает коробки ---------- */
/** POST t/<token>/message { text, kind:'msg'|'reschedule'|'cancel', date? } — не чаще 5 в час */
export async function clientMessage(env: Env, token: string, b: Row) {
  const job = await jobByToken(env, token);
  const kind = ['msg', 'reschedule', 'cancel'].includes(String(b.kind)) ? String(b.kind) : 'msg';
  const text = str(b.text, 1500), date = kind === 'reschedule' ? dateOr(b.date) : null;
  if (kind === 'msg' ? text.length < 2 : kind === 'reschedule' && !date && !text) fail(400, 'text');
  await rateLimit(env, `msg:${job}`, 5, 3600);
  const id = crypto.randomUUID();
  await env.DB!.batch([
    env.DB!.prepare('INSERT INTO client_msgs(id, job_id, kind, text, date) VALUES(?,?,?,?,?)').bind(id, job, kind, text || null, date),
    logEvent(env, { job, type: 'client_msg', actor: 'client', payload: { kind, text: text.slice(0, 500), date } }),
  ]);
  later(env, () => notify.clientMsg(env, job, kind, text.slice(0, 800), date));
  return id;
}

/** POST t/<token>/note { from?, to? } — заметка клиента для бригады (домофон, где встать). Отдельно от заметок менеджера. */
export async function clientNote(env: Env, token: string, b: Row) {
  const job = await jobByToken(env, token);
  const st = await env.DB!.prepare('SELECT status FROM jobs WHERE id = ?').bind(job).first<{ status: string }>();
  if (['done', 'closed', 'cancelled'].includes(st!.status)) fail(409, 'closed');
  const sets = (['from', 'to'] as const).filter((k) => b[k] !== undefined);
  if (!sets.length) fail(400, 'text');
  await rateLimit(env, `note:${job}`, 10, 3600);
  await env.DB!.batch([
    ...sets.map((k) => env.DB!.prepare(`INSERT INTO job_addresses(job_id, kind, client_note) VALUES(?,?,?) ON CONFLICT(job_id, kind) DO UPDATE SET client_note = excluded.client_note`).bind(job, k, str(b[k], 500) || null)),
    logEvent(env, { job, type: 'client_note', actor: 'client', payload: Object.fromEntries(sets.map((k) => [k, str(b[k], 500)])) }),
  ]);
}

/** POST t/<token>/claim { text, photos:[uuid], kind? } — не чаще 3 в сутки */
export async function clientClaim(env: Env, token: string, b: Row) {
  const job = await jobByToken(env, token);
  const j = await env.DB!.prepare('SELECT status, done_at FROM jobs WHERE id = ?').bind(job).first<{ status: string; done_at: string | null }>();
  const w = claimWindow(j!);
  if (!w.started) fail(409, 'claim_early');
  if (!w.can) fail(409, 'claim_closed');
  if (str(b.text, 2000).length < 5) fail(400, 'text');
  await rateLimit(env, `claim:${job}`, 3, 86400);
  return claimCreate(env, job, b);
}

/** PUT t/<token>/photo/<uuid>[?thumb=1] — фото к рекламации (≤ 3 МБ; не больше 5 ещё не прикреплённых) */
export async function clientPhotoPut(env: Env, token: string, id: string, q: URLSearchParams, req: Request) {
  if (!env.MEDIA) fail(503, 'storage_off');
  const job = await jobByToken(env, token);
  if (!UUID_RE.test(id)) fail(400, 'id');
  id = id.toLowerCase();
  const type = (req.headers.get('content-type') || '').split(';')[0];
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(type)) fail(415, 'type');
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX) fail(413, 'size');
  const ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
  if (q.get('thumb') === '1') {
    const row = await env.DB!.prepare("SELECT r2_key FROM photos WHERE id = ? AND job_id = ? AND kind2 = 'claim'").bind(id, job).first<{ r2_key: string }>();
    if (!row) fail(409, 'main_first');
    await env.MEDIA!.put(row!.r2_key.replace(/\.(\w+)$/, '_s.$1'), buf, { httpMetadata: { contentType: type } });
    await env.DB!.prepare('UPDATE photos SET has_thumb = 1 WHERE id = ?').bind(id).run();
    return { thumb: true };
  }
  if (await env.DB!.prepare('SELECT id FROM photos WHERE id = ?').bind(id).first()) return { dup: true };
  const j = await env.DB!.prepare('SELECT status, done_at FROM jobs WHERE id = ?').bind(job).first<{ status: string; done_at: string | null }>();
  if (!claimWindow(j!).can) fail(409, 'claim_closed');
  const free = await env.DB!.prepare("SELECT COUNT(*) AS n FROM photos WHERE job_id = ? AND kind2 = 'claim' AND incident_id IS NULL").bind(job).first<{ n: number }>();
  if ((free?.n || 0) >= 5) fail(429, 'limit');
  await rateLimit(env, `cph:${job}`, 20, 86400);
  const key = `media/${job}/${id}.${ext}`, hash = await sha256(buf);
  await env.MEDIA!.put(key, buf, { httpMetadata: { contentType: type }, customMetadata: { sha256: hash, by: 'client' } });
  // в старой таблице kind ограничен списком — пишем 'other', а настоящий вид «claim» — в kind2
  await env.DB!.prepare("INSERT OR IGNORE INTO photos(id, job_id, kind, kind2, r2_key, bytes, sha256, taken_by, taken_at, visible_to_client) VALUES(?,?,'other','claim',?,?,?,'client',?,1)")
    .bind(id, job, key, buf.byteLength, hash, nowIso()).run();
  return { sha256: hash };
}

/** POST t/<token>/box/<code>/unpack { undo? } — клиент отметил «распаковал» (или снял отметку) */
export async function clientUnpack(env: Env, token: string, code: string, b: Row) {
  const job = await jobByToken(env, token);
  code = code.toUpperCase();
  if (!BOX_RE.test(code)) fail(404, 'not_found');
  const bx = await env.DB!.prepare('SELECT status, placed_at FROM boxes WHERE code = ? AND job_id = ?').bind(code, job).first<{ status: string; placed_at: string | null }>();
  if (!bx) fail(404, 'not_found');
  if (bool(b.undo)) {
    const back = bx!.placed_at ? 'placed' : 'unloaded';   // куда вернуть: бригада занесла в комнату — «в комнате», иначе «выгружена»
    if (bx!.status === 'unpacked') await env.DB!.prepare('UPDATE boxes SET status = ?, unpacked_at = NULL WHERE code = ?').bind(back, code).run();
    return { status: bx!.status === 'unpacked' ? back : bx!.status };
  }
  if (bx!.status === 'free' || bx!.status === 'packed' || bx!.status === 'returned') fail(409, 'box_not_delivered');
  await env.DB!.batch([
    env.DB!.prepare("UPDATE boxes SET status = 'unpacked', unpacked_at = COALESCE(unpacked_at, ?) WHERE code = ?").bind(nowIso(), code),
    ...(bx!.status === 'unpacked' ? [] : [logEvent(env, { job, type: 'box_unpack', actor: 'client', payload: { code } })]),
  ]);
  return { status: 'unpacked' };
}

/** POST / DELETE t/<token>/tg — ссылка привязки Telegram клиента / отвязать */
export async function clientTg(env: Env, token: string, off = false) {
  const job = await jobByToken(env, token);
  if (off) { await clientUnlink(env, job); return {}; }
  await rateLimit(env, `tgl:${job}`, 10, 3600);
  return clientLink(env, job);
}

/**
 * Протокол приёмки (GET t/<token>/protocol и GET crm/jobs/<id>/protocol): что сделано, коробки, доп. работы с согласием,
 * оплаты, замечания, подпись клиента. Подпись — фото: клиенту отдаётся по media/<uuid>?k=<token>&sig=1.
 */
export async function protocol(env: Env, ref: { token?: string; job?: string }, L: Lang, office = false) {
  const id = ref.job || (await jobByToken(env, ref.token || ''));
  const j = await loadJob(env, id, L);
  if (!j) fail(404, 'not_found');
  const acc = j!.stages.find((s) => s.key === 'accept');
  if (!['done', 'closed'].includes(String(j!.status)) && acc?.status !== 'done') fail(409, 'not_ready');
  const h = (acc?.checklist && !Array.isArray(acc.checklist) ? acc.checklist : {}) as { signature?: string | null; name?: string | null; note?: string | null };
  const boxes = j!.boxes as Row[];
  const delivered = boxes.filter((b) => ['unloaded', 'placed', 'unpacked'].includes(String(b.status))).length;
  return {
    id: j!.id, level: j!.level, pay: j!.pay, date: j!.date, done_at: j!.done_at, client: { name: j!.client.name },
    from: j!.from ? { address: (j!.from as Row).address, floor: (j!.from as Row).floor, lift: (j!.from as Row).lift } : null,
    to: j!.to ? { address: (j!.to as Row).address, floor: (j!.to as Row).floor, lift: (j!.to as Row).lift } : null,
    crew: (j!.crew as Row[]).map((c) => ({ name: String(c.name).split(' ')[0], role: c.role, plate: c.plate || null })),
    stages: j!.stages.map((s) => ({ stage: s.stage, key: s.key, status: s.status, started_at: s.started_at, ended_at: s.ended_at })),
    items: j!.items.map((i) => ({ name: i.name, spec: i.spec, qty: i.qty, done: Number(i.step) >= i.stepNames.length })),
    boxes: { total: boxes.length, delivered, unpacked: boxes.filter((b) => b.status === 'unpacked').length },
    included: j!.changes.filter((c) => c.included).map((c) => ({ title: c.title, qty: c.qty, done: c.status === 'done' })),
    changes: j!.changes.filter((c) => !c.included && c.status !== 'proposed').map((c) => ({ title: c.title, qty: c.qty, price: c.price, sum: c.price * c.qty, status: c.status,
      approved_at: c.approved_at, approved_via: c.approved_via, approved_name: (c as Row).approved_name || null })),
    payments: (j!.payments as Row[]).filter((p) => p.status === 'paid').map((p) => ({ kind: p.kind, method: p.method, amount: p.amount, paid_at: p.paid_at })),
    price: j!.price, extras_total: j!.extras_total, total: j!.total, paid: j!.paid, due: j!.due,
    // клиенту — только его собственные рекламации; происшествия бригады (внутренние заметки) — только в Пульте
    remarks: (j!.incidents as Row[]).filter((i) => office || i.source === 'client').map((i) => ({ kind: i.kind, text: i.text, status: i.status, at: i.reported_at, source: i.source })),
    handover: { at: acc?.ended_at || j!.done_at, name: h.name || null, note: h.note || null, signature: h.signature || null },
    rating: j!.rating, company: { name: brand.legal.company, address: brand.legal.address, nip: brand.legal.nip },
  };
}

export async function clientChange(env: Env, token: string, cid: string, b: Record<string, unknown>) {
  const job = await jobByToken(env, token);
  const c = await env.DB!.prepare('SELECT * FROM job_changes WHERE id = ? AND job_id = ?').bind(cid, job).first<Record<string, unknown>>();
  if (!c) fail(404, 'not_found');
  if (c!.status !== 'proposed') return;
  const yes = bool(b.approve);
  if (yes && b.agree !== true) fail(400, 'agree');
  await env.DB!.batch([
    env.DB!.prepare("UPDATE job_changes SET status = ?, approved_at = ?, approved_via = 'link', approved_name = ? WHERE id = ?")
      .bind(yes ? 'approved' : 'rejected', nowIso(), str(b.name, 80) || null, cid),
    ...(yes ? [env.DB!.prepare('UPDATE jobs SET extras_total = extras_total + ? WHERE id = ?').bind(Number(c!.price) * Number(c!.qty), job)] : []),
    logEvent(env, { job, type: 'client_change', actor: 'client', payload: { cid, approve: yes } }),
  ]);
  await notify.clientChange(env, job, changeTitle(c!, 'ru'), yes).catch(() => {});
}

export async function clientRate(env: Env, token: string, b: Record<string, unknown>) {
  const job = await jobByToken(env, token);
  const rating = int(b.rating, 1, 5, 0) || fail(400, 'rating');
  await env.DB!.batch([
    env.DB!.prepare('UPDATE jobs SET rating = ?, client_comment = COALESCE(?, client_comment) WHERE id = ?').bind(rating, str(b.comment, 1000) || null, job),
    logEvent(env, { job, type: 'client_rating', actor: 'client', payload: { rating } }),
  ]);
}

/** QR коробки. tokens — токены заказов, сохранённые на телефоне клиента (кабинет). */
export async function box(env: Env, code: string, tokens: string[], L: Lang) {
  code = code.toUpperCase();
  if (!BOX_RE.test(code)) fail(404, 'not_found');
  const b = await env.DB!.prepare(`SELECT b.*, j.track_token, j.date FROM boxes b LEFT JOIN jobs j ON j.id = b.job_id WHERE b.code = ?`).bind(code).first<Record<string, unknown>>();
  if (!b) return { code, known: false };
  const room = BOX_ROOMS.find((r) => r.id === b.room);
  // чужому — только «коробка MELBUS, занята или нет»: комнату, номер и где она сейчас видит один владелец (26.12.2026)
  const pub = { code, known: true, used: !!b.job_id };
  if (!b.track_token || !tokens.includes(String(b.track_token))) return pub;
  const photos = (await env.DB!.prepare("SELECT id, has_thumb, taken_at FROM photos WHERE job_id = ? AND box_code = ? AND visible_to_client = 1 ORDER BY taken_at")
    .bind(b.job_id, code).all()).results;
  return { ...pub, mine: true, room: room ? { id: room.id, c: room.c, n: room.n[L] } : null, num: b.num, status: b.status,
    job: b.job_id, token: b.track_token, contents: b.contents, fragile: !!b.fragile, first_night: !!b.first_night,
    packed_at: b.packed_at, loaded_at: b.loaded_at, unloaded_at: b.unloaded_at, placed_at: b.placed_at, unpacked_at: b.unpacked_at, photos };
}

/* ---------- фото ---------- */
const KINDS = ['before', 'after', 'parking', 'box', 'item', 'damage', 'signature', 'receipt', 'odometer', 'other'];
const MAX = 3 * 1024 * 1024;

/** PUT /api/os/app/photo/<uuid>?job=…&stage=…&kind=…&box=…&item=…&at=…&lat=…&lng=…&acc=…[&thumb=1] — тело = картинка (webp/jpeg) */
export async function photoPut(env: Env, me: Staff, id: string, q: URLSearchParams, req: Request) {
  if (!env.MEDIA) fail(503, 'storage_off');
  if (!UUID_RE.test(id)) fail(400, 'id');
  id = id.toLowerCase();
  const job = q.get('job') || '';
  if (!ID_RE.test(job) || !(await canSee(env, me, job))) fail(403, 'job');
  const type = (req.headers.get('content-type') || '').split(';')[0];
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(type)) fail(415, 'type');
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX) fail(413, 'size');
  const ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
  const thumb = q.get('thumb') === '1';
  const key = `media/${job}/${id}${thumb ? '_s' : ''}.${ext}`;
  if (thumb) {
    const row = await env.DB!.prepare('SELECT r2_key FROM photos WHERE id = ? AND job_id = ?').bind(id, job).first<{ r2_key: string }>();
    if (!row) fail(409, 'main_first'); // сначала само фото, потом превью
    await env.MEDIA!.put(row!.r2_key.replace(/\.(\w+)$/, '_s.$1'), buf, { httpMetadata: { contentType: type } });
    await env.DB!.prepare('UPDATE photos SET has_thumb = 1 WHERE id = ?').bind(id).run();
    return { thumb: true };
  }
  const exists = await env.DB!.prepare('SELECT id FROM photos WHERE id = ?').bind(id).first();
  if (exists) return { dup: true };
  const hash = await sha256(buf);
  await env.MEDIA!.put(key, buf, { httpMetadata: { contentType: type }, customMetadata: { sha256: hash, by: me.id } });
  const kind = KINDS.includes(String(q.get('kind'))) ? String(q.get('kind')) : 'other';
  const boxCode = (q.get('box') || '').toUpperCase();
  const inc = (q.get('incident') || '').toLowerCase();
  await env.DB!.prepare(`INSERT OR IGNORE INTO photos(id, job_id, stage, kind, box_code, item_id, incident_id, r2_key, bytes, sha256, taken_by, taken_at, lat, lng, acc, visible_to_client)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, job, int(q.get('stage'), 1, 10, 0) || null, kind, BOX_RE.test(boxCode) ? boxCode : null, str(q.get('item'), 40) || null, UUID_RE.test(inc) ? inc : null, key, buf.byteLength, hash, me.id,
      isoOr(q.get('at'), nowIso()), num(q.get('lat'), -90, 90), num(q.get('lng'), -180, 180), num(q.get('acc'), 0, 100000),
      kind === 'signature' || kind === 'receipt' || kind === 'odometer' || kind === 'damage' ? 0 : 1).run();
  return { sha256: hash };
}

/** GET /api/os/media/<uuid>[?thumb=1][&k=<токен клиента>] — сотрудникам всё, клиенту — только фото своего заказа, видимые ему */
export async function photoGet(env: Env, me: Staff | null, id: string, q: URLSearchParams) {
  if (!env.MEDIA) fail(503, 'storage_off');
  if (!UUID_RE.test(id)) fail(404, 'not_found');
  const p = await env.DB!.prepare(`SELECT p.job_id, p.r2_key, p.has_thumb, p.visible_to_client, j.track_token,
      (SELECT s.checklist_json FROM stages s WHERE s.job_id = p.job_id AND s.stage = 9) AS accept FROM photos p JOIN jobs j ON j.id = p.job_id WHERE p.id = ?`)
    .bind(id.toLowerCase()).first<{ job_id: string; r2_key: string; has_thumb: number; visible_to_client: number; track_token: string; accept: string | null }>();
  if (!p) fail(404, 'not_found');
  const k = q.get('k') || '';
  // клиенту: видимые ему фото; своя подпись под приёмкой — только для протокола (&sig=1)
  const ownSig = q.get('sig') === '1' && json<{ signature?: string }>(p!.accept, {}).signature === id.toLowerCase();
  const allowed = me ? await canSee(env, me, p!.job_id) : !!(k && k === p!.track_token && (p!.visible_to_client || ownSig));
  if (!allowed) fail(404, 'not_found');
  const key = q.get('thumb') === '1' && p!.has_thumb ? p!.r2_key.replace(/\.(\w+)$/, '_s.$1') : p!.r2_key;
  const obj = await env.MEDIA!.get(key);
  if (!obj) fail(404, 'not_found');
  return new Response(obj!.body, { headers: {
    'content-type': obj!.httpMetadata?.contentType || 'image/webp', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff',
  } });
}

export const langOf = (q: URLSearchParams) => lang(q.get('lang'), 'pl');
export const tokensOf = (q: URLSearchParams) => (q.get('k') || '').split(',').map((s) => s.trim()).filter((s) => TOKEN_RE.test(s)).slice(0, 20);
