/**
 * Telegram Bot API: вызов метода и отправка сообщения.
 * Куда: chatId (личный чат сотрудника или клиента) или чат команды — секрет TELEGRAM_CHAT_ID, а без него группа из настроек
 * Пульта (settings.tg.chat_id). С базой MELBUS OS каждая отправка пишется в notif_log; ключ (opt.key) не даёт отправить дважды.
 * Токен бота нигде не пишется: ни в журнал, ни в ответы, ни в тексты ошибок.
 */
import type { Env } from './env';

export const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface TgRes<T = unknown> { ok: boolean; result?: T; description?: string; error_code?: number }

/** вызвать метод бота. Не бросает: при любой беде — { ok:false, description } (без адреса запроса — в нём токен) */
export async function tgCall<T = unknown>(env: Env, method: string, payload: unknown = {}): Promise<TgRes<T>> {
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false, error_code: 0, description: 'no_token' };
  const api = (env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/$/, '');
  try {
    const r = await fetch(`${api}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    });
    const d = (await r.json().catch(() => null)) as TgRes<T> | null;
    return d && typeof d === 'object' ? d : { ok: false, error_code: r.status, description: `http_${r.status}` };
  } catch { return { ok: false, error_code: 0, description: 'network' }; }
}

const chatMemo = new WeakMap<object, string>();
/** чат команды: секрет TELEGRAM_CHAT_ID или группа, выбранная в Пульте → «Настройки» */
export async function teamChat(env: Env): Promise<string> {
  if (env.TELEGRAM_CHAT_ID) return env.TELEGRAM_CHAT_ID;
  if (!env.DB) return '';
  // в пределах одного запроса MELBUS OS (у него свой env с ORIGIN) настройку читаем один раз
  if (env.ORIGIN && chatMemo.has(env)) return chatMemo.get(env)!;
  let chat = '';
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'tg'").first<{ value: string }>();
    chat = r ? String((JSON.parse(r.value) as { chat_id?: string | number }).chat_id || '') : '';
  } catch { chat = ''; }
  if (env.ORIGIN) chatMemo.set(env, chat);
  return chat;
}

export interface SendOpt { key?: string; kind?: string; job?: string | null; staff?: string | null }

/** бот заблокирован или чат удалён → отвязать личный чат, чтобы не слать впустую */
async function unlink(env: Env, chat: string) {
  if (!env.DB) return;
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE staff SET tg_chat = NULL WHERE tg_chat = ?').bind(chat),
      env.DB.prepare('UPDATE jobs SET client_tg_chat = NULL WHERE client_tg_chat = ?').bind(chat),
      env.DB.prepare('UPDATE tg_chats SET active = 0 WHERE id = ?').bind(chat),
    ]);
  } catch { /* базы этапа 2 ещё нет */ }
}

/**
 * Отправить сообщение (HTML). Возвращает true — ушло, false — уже отправляли с этим ключом.
 * Бросает ошибку, если Telegram не настроен или отказал (текст ошибки — без токена).
 */
export async function sendTelegram(env: Env, html: string, chatId?: string | number | null, opt: SendOpt = {}): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('telegram_not_configured');
  const chat = String(chatId || (await teamChat(env)) || '');
  if (!chat) throw new Error('telegram_not_configured');
  const kind = opt.kind || (chatId ? 'direct' : 'team');
  let claimed = false;
  if (env.DB && opt.key) {
    try {
      // с ключом: сначала «занимаем» ключ — вторая отправка пропускается; неудачную пробуем ещё (до 3 раз)
      const r = await env.DB.prepare(`INSERT INTO notif_log(key, kind, chat, job_id, staff_id, text) VALUES(?,?,?,?,?,?)
          ON CONFLICT(key) DO UPDATE SET n = n + 1, at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE notif_log.ok = 0 AND notif_log.n < 3 RETURNING n`)
        .bind(opt.key, kind, chat, opt.job || null, opt.staff || null, html.slice(0, 1500)).first<{ n: number }>();
      if (!r) return false;
      claimed = true;
    } catch { claimed = false; }   // журнала ещё нет (сайт без базы этапа 2) — просто отправляем
  }
  // лимит Telegram — 4096 знаков: длинную заявку режем по строкам, чтобы не разорвать HTML-теги
  const parts: string[] = [];
  for (const line of html.split('\n')) {
    const cur = parts[parts.length - 1];
    if (cur !== undefined && cur.length + line.length + 1 <= 3900) parts[parts.length - 1] = cur + '\n' + line;
    else parts.push(line.slice(0, 3900));
  }
  let err = '';
  for (const text of parts) {
    const r = await tgCall(env, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
    if (!r.ok) {
      err = `telegram_${r.error_code || 0}: ${String(r.description || '').slice(0, 200)}`;
      if (r.error_code === 403 && chatId) await unlink(env, chat);
      break;
    }
  }
  if (claimed) await env.DB!.prepare('UPDATE notif_log SET ok = ?, error = ? WHERE key = ?').bind(err ? 0 : 1, err || null, opt.key).run().catch(() => {});
  // без ключа — одна запись в журнал уже с результатом (одно обращение к базе вместо двух)
  else if (env.DB && !opt.key) await env.DB.prepare('INSERT INTO notif_log(key, kind, chat, job_id, staff_id, text, ok, error) VALUES(?,?,?,?,?,?,?,?)')
    .bind(`m:${crypto.randomUUID()}`, kind, chat, opt.job || null, opt.staff || null, html.slice(0, 1500), err ? 0 : 1, err || null).run().catch(() => {});
  if (err) throw new Error(err);
  return true;
}
