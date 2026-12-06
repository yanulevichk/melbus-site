/** MELBUS OS — сообщения команде в Telegram (группа «Melbus заявки»). Ошибка отправки не ломает действие. */
import type { Env } from '../env';
import { STAGES, INCIDENTS } from '../../src/data/os';
import { esc, sendTelegram } from '../telegram';

let origin = '';
export const setOrigin = (o: string) => { origin = o; };
const link = (id: string) => (origin ? ` · <a href="${origin}/team/#/job/${encodeURIComponent(id)}">Пульт</a>` : '');
const zl = (gr: number) => `${new Intl.NumberFormat('ru').format(Math.round(gr / 100))} zł`;

async function short(env: Env, id: string) {
  return env.DB!.prepare(`SELECT j.id, j.date, c.name, a.address AS addr FROM jobs j JOIN clients c ON c.id = j.client_id
    LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' WHERE j.id = ?`).bind(id).first<{ id: string; name: string | null; addr: string | null }>();
}
const send = (env: Env, text: string) => (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? sendTelegram(env, text) : Promise.resolve());

export const notify = {
  async stage(env: Env, job: string, n: number) {
    const j = await short(env, job);
    const t = n === 1 ? '🚚 Бригада выехала' : '🛣 Вещи в пути';
    await send(env, `<b>${t}</b> · ${esc(job)} · ${esc(j?.name || '—')}${link(job)}`);
  },
  async change(env: Env, job: string, cid: string) {
    const c = await env.DB!.prepare('SELECT title, qty, price FROM job_changes WHERE id = ?').bind(cid).first<{ title: string; qty: number; price: number }>();
    if (!c) return;
    await send(env, `<b>✍️ Доп. работа согласована</b> · ${esc(job)}\n${esc(c.title)} ×${c.qty} — <b>${zl(c.price * c.qty)}</b>${link(job)}`);
  },
  async incident(env: Env, job: string, kind: string, text: string) {
    const k = INCIDENTS.find((i) => i.id === kind)?.t.ru || kind;
    await send(env, `<b>⚠️ ${esc(k)}</b> · ${esc(job)}${text ? `\n${esc(text)}` : ''}${link(job)}`);
  },
  async done(env: Env, job: string) {
    const j = await env.DB!.prepare('SELECT price, extras_total, rating FROM jobs WHERE id = ?').bind(job).first<{ price: number; extras_total: number; rating: number | null }>();
    const paid = await env.DB!.prepare("SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END), 0) AS s FROM payments WHERE job_id = ? AND status = 'paid'").bind(job).first<{ s: number }>();
    const total = (j?.price || 0) + (j?.extras_total || 0);
    await send(env, `<b>✅ Переезд ${esc(job)} завершён</b>\nИтого ${zl(total)} · оплачено ${zl(paid?.s || 0)}${j?.rating ? ` · оценка ${'★'.repeat(j.rating)}` : ''}${link(job)}`);
  },
  async clientChange(env: Env, job: string, title: string, yes: boolean) {
    await send(env, `<b>${yes ? '✅ Клиент согласовал' : '❌ Клиент отказался от'} доп. работы</b> · ${esc(job)}\n${esc(title)}${link(job)}`);
  },
  stageName: (n: number) => STAGES[n - 1]?.t.ru || String(n),
};
