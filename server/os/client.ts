/**
 * MELBUS OS — клиент и фото.
 * Страница переезда /t/#<токен> (кабинет клиента), согласие на доп. работу по ссылке, оценка;
 * QR на коробке /b/<код>: свой (с токеном заказа) видит содержимое и фото, чужой — только «Коробка MELBUS».
 * Фото: телефон бригады сжимает (WebP ~1600 px + превью 400 px) и отправляет сюда; хранятся в R2 (MEDIA).
 */
import type { Env } from '../env';
import { BOX_ROOMS } from '../../src/data/os';
import { fail, str, int, num, bool, isoOr, nowIso, lang, BOX_RE, UUID_RE, ID_RE, logEvent, type Lang } from './db';
import { sha256, type Staff } from './auth';
import { clientView, canSee, changeTitle } from './jobs';
import { notify } from './notify';

const TOKEN_RE = /^[a-z0-9]{24}$/;
const jobByToken = async (env: Env, token: string) => {
  if (!TOKEN_RE.test(token)) fail(404, 'not_found');
  const j = await env.DB!.prepare('SELECT id FROM jobs WHERE track_token = ?').bind(token).first<{ id: string }>();
  return j ? j.id : fail(404, 'not_found');
};

export const track = (env: Env, token: string, L: Lang) => clientView(env, token, L);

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
  const pub = { code, known: true, used: !!b.job_id, room: room ? { id: room.id, c: room.c, n: room.n[L] } : null, num: b.num, status: b.status };
  if (!b.track_token || !tokens.includes(String(b.track_token))) return pub;
  const photos = (await env.DB!.prepare("SELECT id, has_thumb, taken_at FROM photos WHERE job_id = ? AND box_code = ? AND visible_to_client = 1 ORDER BY taken_at")
    .bind(b.job_id, code).all()).results;
  return { ...pub, mine: true, job: b.job_id, token: b.track_token, contents: b.contents, fragile: !!b.fragile, first_night: !!b.first_night,
    packed_at: b.packed_at, loaded_at: b.loaded_at, unloaded_at: b.unloaded_at, placed_at: b.placed_at, photos };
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
  const p = await env.DB!.prepare('SELECT p.job_id, p.r2_key, p.has_thumb, p.visible_to_client, j.track_token FROM photos p JOIN jobs j ON j.id = p.job_id WHERE p.id = ?')
    .bind(id.toLowerCase()).first<{ job_id: string; r2_key: string; has_thumb: number; visible_to_client: number; track_token: string }>();
  if (!p) fail(404, 'not_found');
  const k = q.get('k') || '';
  const allowed = me ? await canSee(env, me, p!.job_id) : !!(p!.visible_to_client && k && k === p!.track_token);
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
