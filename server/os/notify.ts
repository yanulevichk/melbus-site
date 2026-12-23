/**
 * MELBUS OS — сообщения в Telegram: группе команды (по-русски), сотруднику и клиенту лично (на их языке, тексты — TG в src/data/os.ts).
 * Ошибка отправки не ломает действие. С ключом сообщение уходит один раз (notif_log).
 */
import type { Env } from '../env';
import { STAGES, INCIDENTS, TG, ROLES, VAN_KIT, OFF_KINDS } from '../../src/data/os';
import { esc, sendTelegram, teamChat } from '../telegram';
import { dmy, lang, type Lang } from './db';

export const origin = (env: Env) => env.ORIGIN || '';
const link = (env: Env, id: string) => (origin(env) ? ` · <a href="${origin(env)}/team/#/job/${encodeURIComponent(id)}">Пульт</a>` : '');
export const zl = (gr: number, L: Lang = 'ru') => `${new Intl.NumberFormat(L === 'en' ? 'en-GB' : L).format(Math.round(gr) / 100).replace(/\u00a0|\u202f/g, ' ')} zł`;
export const trackLink = (env: Env, token: string, L: string) => (origin(env) ? `${origin(env)}/t/?lang=${lang(L)}#${token}` : '');

/** подставить {переменные}; строка, где подстановка пуста, выпадает */
export function fill(tpl: string, vars: Record<string, string | number | null | undefined>, html = false) {
  return tpl.split('\n').map((line) => {
    let empty = false;
    const out = line.replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = vars[k];
      if (v === undefined || v === null || v === '') { empty = true; return ''; }
      return html ? esc(v) : String(v);
    });
    return empty ? null : out;
  }).filter((x) => x !== null).join('\n');
}

async function short(env: Env, id: string) {
  return env.DB!.prepare(`SELECT j.id, j.date, j.window, j.lang, j.track_token, j.client_tg_chat, c.name, a.address AS addr, b.address AS addr_to FROM jobs j JOIN clients c ON c.id = j.client_id
    LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to' WHERE j.id = ?`).bind(id)
    .first<{ id: string; date: string | null; window: string | null; lang: string; track_token: string; client_tg_chat: string | null; name: string | null; addr: string | null; addr_to: string | null }>();
}

/** группе команды. Без токена или группы — молча ничего. */
export async function team(env: Env, html: string, opt: { key?: string; job?: string } = {}) {
  if (!env.TELEGRAM_BOT_TOKEN || !(await teamChat(env))) return false;
  try { return await sendTelegram(env, html, null, { ...opt, kind: 'team' }); } catch (e) { console.error('tg team', e instanceof Error ? e.message : e); return false; }
}

/** сотруднику лично (если привязал Telegram), на его языке */
export async function toStaff(env: Env, staffId: string, tpl: keyof typeof TG | string, vars: Record<string, string | number | null | undefined> = {}, opt: { key?: string; job?: string } = {}) {
  if (!env.TELEGRAM_BOT_TOKEN) return false;
  const s = await env.DB!.prepare('SELECT name, lang, tg_chat FROM staff WHERE id = ? AND active = 1').bind(staffId).first<{ name: string; lang: string; tg_chat: string | null }>();
  if (!s?.tg_chat || !TG[tpl]) return false;
  const L = lang(s.lang, 'ru');
  const v = { ...vars };
  if (typeof v.role === 'string') v.role = ROLES.find((r) => r.id === v.role)?.t[L] || v.role;
  try { return await sendTelegram(env, fill(TG[tpl][L], { name: s.name.split(' ')[0], ...v }, true), s.tg_chat, { ...opt, kind: 'staff', staff: staffId }); }
  catch (e) { console.error('tg staff', e instanceof Error ? e.message : e); return false; }
}

/** клиенту лично (если привязал Telegram в кабинете), на языке заказа */
export async function toClient(env: Env, jobId: string, tpl: string, vars: Record<string, string | number | null | undefined> = {}, key?: string) {
  if (!env.TELEGRAM_BOT_TOKEN) return false;
  const j = await short(env, jobId);
  if (!j?.client_tg_chat || !TG[tpl]) return false;
  const L = lang(j.lang);
  const text = fill(TG[tpl][L], { job: j.id, date: dmy(j.date), window: j.window, link: trackLink(env, j.track_token, L), ...vars }, true);
  try { return await sendTelegram(env, text, j.client_tg_chat, { key, kind: 'client', job: jobId }); }
  catch (e) { console.error('tg client', e instanceof Error ? e.message : e); return false; }
}

/** данные заказа для сообщений сотруднику */
export async function staffVars(env: Env, jobId: string) {
  const j = await short(env, jobId);
  const crew = (await env.DB!.prepare('SELECT s.name FROM assignments a JOIN staff s ON s.id = a.staff_id WHERE a.job_id = ? ORDER BY s.name').bind(jobId).all<{ name: string }>()).results;
  return { job: jobId, date: dmy(j?.date), window: j?.window || '', from: j?.addr || '', to: j?.addr_to || '', crew: crew.map((c) => c.name).join(', ') };
}

export const notify = {
  /** шаг начат / готов: группе — как раньше; клиенту — «выехала» (шаг 1 готов) и «на месте» (шаг 2 готов) */
  async stage(env: Env, job: string, n: number) {
    const j = await short(env, job);
    const t = n === 1 ? '🚚 Бригада выехала' : '🛣 Вещи в пути';
    await team(env, `<b>${t}</b> · ${esc(job)} · ${esc(j?.name || '—')}${link(env, job)}`, { job });
  },
  async stageDone(env: Env, job: string, n: number) {
    if (n === 1) await toClient(env, job, 'c_depart', {}, `c:${job}:depart`);
    if (n === 2) await toClient(env, job, 'c_arrive', {}, `c:${job}:arrive`);
  },
  /** доп. работа предложена → клиенту «нужно ваше согласие» */
  async changeAsk(env: Env, job: string, cid: string, title: (L: Lang) => string) {
    const c = await env.DB!.prepare('SELECT qty, price, status FROM job_changes WHERE id = ? AND job_id = ?').bind(cid, job).first<{ qty: number; price: number; status: string }>();
    if (!c || c.status !== 'proposed') return;
    const L = lang((await short(env, job))?.lang);
    await toClient(env, job, 'c_change', { title: `${title(L)}${c.qty > 1 ? ` ×${c.qty}` : ''}`, price: zl(c.price * c.qty, L) }, `c:${job}:chg:${cid}`);
  },
  async change(env: Env, job: string, cid: string) {
    const c = await env.DB!.prepare('SELECT title, qty, price FROM job_changes WHERE id = ?').bind(cid).first<{ title: string; qty: number; price: number }>();
    if (!c) return;
    await team(env, `<b>✍️ Доп. работа согласована</b> · ${esc(job)}\n${esc(c.title)} ×${c.qty} — <b>${zl(c.price * c.qty)}</b>${link(env, job)}`, { job });
  },
  async incident(env: Env, job: string, kind: string, text: string) {
    const k = INCIDENTS.find((i) => i.id === kind)?.t.ru || kind;
    await team(env, `<b>⚠️ ${esc(k)}</b> · ${esc(job)}${text ? `\n${esc(text)}` : ''}${link(env, job)}`, { job });
  },
  async done(env: Env, job: string) {
    const j = await env.DB!.prepare('SELECT price, extras_total, rating FROM jobs WHERE id = ?').bind(job).first<{ price: number; extras_total: number; rating: number | null }>();
    const paid = await env.DB!.prepare("SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END), 0) AS s FROM payments WHERE job_id = ? AND status = 'paid'").bind(job).first<{ s: number }>();
    const total = (j?.price || 0) + (j?.extras_total || 0);
    await team(env, `<b>✅ Переезд ${esc(job)} завершён</b>\nИтого ${zl(total)} · оплачено ${zl(paid?.s || 0)}${j?.rating ? ` · оценка ${'★'.repeat(j.rating)}` : ''}${link(env, job)}`, { job, key: `t:${job}:done` });
    await toClient(env, job, 'c_done', {}, `c:${job}:done`);
  },
  async clientChange(env: Env, job: string, title: string, yes: boolean) {
    await team(env, `<b>${yes ? '✅ Клиент согласовал' : '❌ Клиент отказался от'} доп. работы</b> · ${esc(job)}\n${esc(title)}${link(env, job)}`, { job });
  },
  /** заказ подтверждён (задаток получен или статус «подтверждён») → клиенту */
  confirmed: (env: Env, job: string) => toClient(env, job, 'c_confirmed', {}, `c:${job}:confirmed`),

  /* ----- этап 2: рекламации, сообщения клиента, склад, бусы, выходные ----- */
  async claim(env: Env, job: string, text: string, photos: number) {
    const j = await short(env, job);
    await team(env, `<b>🆘 Рекламация от клиента</b> · ${esc(job)} · ${esc(j?.name || '—')}\n${esc(text)}${photos ? `\nФото: ${photos}` : ''}${origin(env) ? `\n<a href="${origin(env)}/team/#/incidents">Открыть «Рекламации»</a>` : ''}`, { job });
  },
  async clientMsg(env: Env, job: string, kind: string, text: string, date: string | null) {
    const j = await short(env, job);
    const head = kind === 'reschedule' ? `📅 Клиент просит перенести переезд${date ? ` на ${dmy(date)}` : ''}` : kind === 'cancel' ? '🚫 Клиент просит отменить переезд' : '💬 Сообщение клиента';
    await team(env, `<b>${head}</b> · ${esc(job)} · ${esc(j?.name || '—')}${j?.date ? ` · сейчас ${dmy(j.date)}` : ''}${link(env, job)}${text ? `\n${esc(text)}` : ''}`, { job });
  },
  async vanCheck(env: Env, van: { name: string; plate: string }, by: string, missing: number[], note: string, key: string) {
    const list = missing.map((i) => VAN_KIT[i]?.ru).filter(Boolean);
    await team(env, `<b>🧰 ${esc(van.name)} (${esc(van.plate)}): не хватает снаряжения</b> · ${esc(by)}\n${list.map((x) => `— ${esc(x)}`).join('\n')}${note ? `\n${esc(note)}` : ''}`, { key });
  },
  async offAsk(env: Env, name: string, from: string, to: string, kind: string, note: string, key: string) {
    const k = OFF_KINDS.find((x) => x.id === kind)?.t.ru || 'Выходной';
    await team(env, `<b>🌴 ${esc(name)} просит: ${esc(k.toLowerCase())}</b> ${dmy(from)}${to !== from ? ` – ${dmy(to)}` : ''}${note ? `\n${esc(note)}` : ''}${origin(env) ? `\n<a href="${origin(env)}/team/#/staff">Согласовать в Пульте</a>` : ''}`, { key });
  },
  stageName: (n: number) => STAGES[n - 1]?.t.ru || String(n),
};
