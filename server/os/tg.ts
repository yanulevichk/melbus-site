/**
 * MELBUS OS — Telegram-бот (один на всё): подключение в Пульте, группа команды, привязка личных чатов сотрудников и клиентов.
 *   crm/tg/connect — getMe + setWebhook (адрес <сайт>/api/os/tg/hook, секрет в заголовке);  crm/tg — статус;  crm/tg/group — выбрать группу;
 *   tg/hook — сообщения от Telegram: бот добавлен в группу, /start s_<код> (сотрудник), /start c_<код> (клиент), /stop.
 * Коды привязки одноразовые, живут 30 минут (таблица tg_links).
 */
import type { Env } from '../env';
import { TG } from '../../src/data/os';
import { esc, sendTelegram, tgCall, teamChat } from '../telegram';
import { fail, rid, nowIso, str, lang, setSetting, later, type Lang } from './db';
import { tgSet, tgOn, type Tg } from './settings';
import { fill, trackLink } from './notify';

type Row = Record<string, unknown>;
const LINK_MIN = 30;

/** секрет для заголовка X-Telegram-Bot-Api-Secret-Token: HMAC-SHA256 от секрета сервера (LINK_SECRET или TEAM_KEY), первые 32 hex */
export async function hookSecret(env: Env) {
  const te = new TextEncoder();
  // секрет сервера всегда есть: без LINK_SECRET и TEAM_KEY берём сам токен бота (он тоже известен только нам и Telegram)
  const key = await crypto.subtle.importKey('raw', te.encode(env.LINK_SECRET || env.TEAM_KEY || `tg:${env.TELEGRAM_BOT_TOKEN}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode('tg-hook'))), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

const safeEq = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/* ---------- Пульт: подключение ---------- */
export async function connect(env: Env) {
  if (!env.TELEGRAM_BOT_TOKEN) fail(501, 'tg_no_token');
  const me = await tgCall<{ username: string; first_name: string }>(env, 'getMe');
  if (!me.ok || !me.result?.username) fail(502, 'tg_fail', me.description || 'getMe');
  const url = `${env.ORIGIN}/api/os/tg/hook`;
  const wh = await tgCall(env, 'setWebhook', { url, secret_token: await hookSecret(env), allowed_updates: ['message', 'my_chat_member'], drop_pending_updates: false });
  const cur = await tgSet(env);
  const next: Tg = { ...cur, bot: me.result!.username, bot_name: me.result!.first_name, webhook: !!wh.ok };
  await setSetting(env, 'tg', next).run();
  if (!wh.ok) fail(502, 'tg_fail', wh.description || 'setWebhook');
  return { bot: next.bot, bot_name: next.bot_name, webhook: true, url };
}

export async function status(env: Env) {
  const t = await tgSet(env);
  const groups = (await env.DB!.prepare("SELECT id, title, seen_at FROM tg_chats WHERE kind = 'group' AND active = 1 ORDER BY seen_at DESC LIMIT 30").all()).results;
  const linked = await env.DB!.prepare('SELECT COUNT(*) AS n FROM staff WHERE tg_chat IS NOT NULL AND active = 1').first<{ n: number }>();
  let hook: Row | null = null;
  if (env.TELEGRAM_BOT_TOKEN && t.bot) {
    const r = await tgCall<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>(env, 'getWebhookInfo');
    if (r.ok && r.result) hook = { url: r.result.url, ok: !!r.result.url && r.result.url === `${env.ORIGIN}/api/os/tg/hook`, pending: r.result.pending_update_count || 0,
      last_error: r.result.last_error_message || null, last_error_at: r.result.last_error_date ? new Date(r.result.last_error_date * 1000).toISOString() : null };
  }
  return {
    token: !!env.TELEGRAM_BOT_TOKEN, bot: t.bot || null, bot_name: t.bot_name || null, connected: !!(await tgOn(env)), webhook: hook,
    groups, chat_id: env.TELEGRAM_CHAT_ID || t.chat_id || null, chat_title: env.TELEGRAM_CHAT_ID ? null : t.chat_title || null, env_chat: !!env.TELEGRAM_CHAT_ID,
    staff_linked: linked?.n || 0,
  };
}

export async function setGroup(env: Env, b: Row) {
  const id = str(b.chat_id, 30) || String(typeof b.chat_id === 'number' ? b.chat_id : '');
  const g = await env.DB!.prepare("SELECT id, title FROM tg_chats WHERE id = ? AND kind = 'group'").bind(id).first<{ id: string; title: string | null }>();
  if (!g) fail(404, 'not_found');
  try { await sendTelegram(env, '<b>MELBUS OS подключён</b>\nСюда будут приходить заявки, заказы и напоминания.', g!.id, { kind: 'team' }); }
  catch (e) { fail(502, 'tg_fail', e instanceof Error ? e.message : ''); }
  await setSetting(env, 'tg', { ...(await tgSet(env)), chat_id: g!.id, chat_title: g!.title || '' }).run();
  return { chat_id: g!.id, chat_title: g!.title };
}

export async function test(env: Env, by: string) {
  if (!env.TELEGRAM_BOT_TOKEN) fail(501, 'tg_no_token');
  if (!(await teamChat(env))) fail(409, 'tg_no_chat');
  try { await sendTelegram(env, `<b>Проверка MELBUS OS</b>\nСообщение из Пульта · ${esc(by)}`, null, { kind: 'team' }); }
  catch (e) { fail(502, 'tg_fail', e instanceof Error ? e.message : ''); }
}

/* ---------- ссылки привязки ---------- */
async function newLink(env: Env, kind: 'staff' | 'client', ref: string) {
  const bot = await tgOn(env);
  if (!bot) fail(409, 'tg_off');
  const code = rid(16);
  await env.DB!.batch([
    env.DB!.prepare('DELETE FROM tg_links WHERE expires_at < ? OR (kind = ? AND ref_id = ? AND used_at IS NULL)').bind(nowIso(), kind, ref),
    env.DB!.prepare('INSERT INTO tg_links(code, kind, ref_id, expires_at) VALUES(?,?,?,?)').bind(code, kind, ref, new Date(Date.now() + LINK_MIN * 60e3).toISOString()),
  ]);
  return { url: `https://t.me/${bot}?start=${kind === 'staff' ? 's' : 'c'}_${code}`, minutes: LINK_MIN };
}
export const staffLink = (env: Env, staffId: string) => newLink(env, 'staff', staffId);
export const clientLink = (env: Env, jobId: string) => newLink(env, 'client', jobId);
export const staffUnlink = (env: Env, staffId: string) => env.DB!.prepare('UPDATE staff SET tg_chat = NULL WHERE id = ?').bind(staffId).run();
export const clientUnlink = (env: Env, jobId: string) => env.DB!.prepare('UPDATE jobs SET client_tg_chat = NULL WHERE id = ?').bind(jobId).run();

/* ---------- входящие от Telegram ---------- */
interface Chat { id: number; type: string; title?: string }
interface Update {
  message?: { chat: Chat; text?: string; from?: { language_code?: string; first_name?: string }; migrate_to_chat_id?: number };
  my_chat_member?: { chat: Chat; new_chat_member?: { status?: string } };
}
const isGroup = (c: Chat) => c.type === 'group' || c.type === 'supergroup';
const seeGroup = (env: Env, c: Chat, active = 1) =>
  env.DB!.prepare("INSERT INTO tg_chats(id, title, kind, active, seen_at) VALUES(?,?,'group',?,?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, active = excluded.active, seen_at = excluded.seen_at")
    .bind(String(c.id), str(c.title, 120) || null, active, nowIso()).run();
const reply = (env: Env, chat: number, text: string) => sendTelegram(env, text, chat, { kind: 'bot' }).catch(() => false);

/** POST tg/hook — обновление от Telegram. Всегда 200 (кроме неверного секрета — 403). */
export async function hook(env: Env, req: Request) {
  const got = req.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!env.TELEGRAM_BOT_TOKEN || !safeEq(got, await hookSecret(env))) fail(403, 'forbidden');
  let u: Update;
  try { u = (await req.json()) as Update; } catch { return; }
  later(env, () => handleUpdate(env, u));   // Telegram получает 200 сразу, разбор и ответ — после
}

async function handleUpdate(env: Env, u: Update) {
  const db = env.DB!;
  if (u.my_chat_member && isGroup(u.my_chat_member.chat)) {
    const st = u.my_chat_member.new_chat_member?.status || '';
    await seeGroup(env, u.my_chat_member.chat, ['left', 'kicked'].includes(st) ? 0 : 1);
    return;
  }
  const m = u.message;
  if (!m?.chat) return;
  if (isGroup(m.chat)) {
    await seeGroup(env, m.chat);
    if (m.migrate_to_chat_id) {   // группа стала супергруппой: у неё новый id
      const to = String(m.migrate_to_chat_id), t = await tgSet(env);
      await db.batch([
        db.prepare('UPDATE tg_chats SET active = 0 WHERE id = ?').bind(String(m.chat.id)),
        db.prepare("INSERT INTO tg_chats(id, title, kind, active, seen_at) VALUES(?,?,'group',1,?) ON CONFLICT(id) DO UPDATE SET active = 1").bind(to, str(m.chat.title, 120) || null, nowIso()),
        ...(t.chat_id === String(m.chat.id) ? [setSetting(env, 'tg', { ...t, chat_id: to })] : []),
      ]);
    }
    return;
  }
  if (m.chat.type !== 'private') return;
  const chat = String(m.chat.id);
  const tgLang = lang(String(m.from?.language_code || '').slice(0, 2), 'pl');
  const text = str(m.text, 200);
  const start = /^\/start(?:@\w+)?\s+([sc])_([a-z0-9]{8,40})$/.exec(text);
  if (start) {
    const kind = start[1] === 's' ? 'staff' : 'client';
    // код одноразовый: отмечаем использованным одной командой (два одновременных /start не привяжут дважды)
    const l = await db.prepare('UPDATE tg_links SET used_at = ? WHERE code = ? AND kind = ? AND used_at IS NULL AND expires_at > ? RETURNING ref_id')
      .bind(nowIso(), start[2], kind, nowIso()).first<{ ref_id: string }>();
    if (!l) { await reply(env, m.chat.id, TG.bad_code[tgLang]); return; }
    if (kind === 'staff') {
      const s = await db.prepare('SELECT name, lang FROM staff WHERE id = ? AND active = 1').bind(l.ref_id).first<{ name: string; lang: string }>();
      if (!s) { await reply(env, m.chat.id, TG.bad_code[tgLang]); return; }
      await db.batch([
        db.prepare('UPDATE staff SET tg_chat = NULL WHERE tg_chat = ?').bind(chat),
        db.prepare('UPDATE staff SET tg_chat = ? WHERE id = ?').bind(chat, l.ref_id),
      ]);
      await reply(env, m.chat.id, fill(TG.s_linked[lang(s.lang, 'ru')], { name: s.name.split(' ')[0] }, true));
    } else {
      const j = await db.prepare('SELECT id, lang, track_token FROM jobs WHERE id = ?').bind(l.ref_id).first<{ id: string; lang: string; track_token: string }>();
      if (!j) { await reply(env, m.chat.id, TG.bad_code[tgLang]); return; }
      await db.prepare('UPDATE jobs SET client_tg_chat = ? WHERE id = ?').bind(chat, j.id).run();
      const L: Lang = lang(j.lang);
      await reply(env, m.chat.id, fill(TG.c_linked[L], { job: j.id, link: trackLink(env, j.track_token, L) }, true));
    }
    return;
  }
  if (/^\/stop\b/.test(text)) {
    const s = await db.prepare('SELECT lang FROM staff WHERE tg_chat = ?').bind(chat).first<{ lang: string }>();
    const j = s ? null : await db.prepare('SELECT lang FROM jobs WHERE client_tg_chat = ? ORDER BY created_at DESC').bind(chat).first<{ lang: string }>();
    await db.batch([
      db.prepare('UPDATE staff SET tg_chat = NULL WHERE tg_chat = ?').bind(chat),
      db.prepare('UPDATE jobs SET client_tg_chat = NULL WHERE client_tg_chat = ?').bind(chat),
    ]);
    await reply(env, m.chat.id, TG.stop[lang(s?.lang || j?.lang, tgLang)]);
    return;
  }
  // прочее в личке — короткая подсказка на языке Telegram пользователя (или на языке привязки)
  const known = await db.prepare('SELECT lang FROM staff WHERE tg_chat = ? UNION ALL SELECT lang FROM jobs WHERE client_tg_chat = ? LIMIT 1').bind(chat, chat).first<{ lang: string }>();
  await reply(env, m.chat.id, TG.hint[lang(known?.lang, tgLang)]);
}

/** для Пульта: привязан ли Telegram у сотрудников (без самих id чатов) */
export const linkedStaff = async (env: Env) => new Set((await env.DB!.prepare('SELECT id FROM staff WHERE tg_chat IS NOT NULL').all<{ id: string }>()).results.map((r) => r.id));
