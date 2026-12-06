/**
 * MELBUS OS — связь сайта с системой:
 *  • заявка с формы (/api/quote) → клиент + заявка в Пульте (лента «Заявки»);
 *  • оферта (/api/offer/*) → хранится в базе, «Принять» → сразу заказ в Пульте (бригаду и дату назначает менеджер).
 * Если база ещё не подключена (нет привязки DB), сайт работает как раньше: Telegram + R2.
 */
import type { Env } from '../env';
import type { QuotePayload } from '../message';
import type { Offer } from '../offer';
import { cleanMove, moveLines } from '../move';
import { ensureSchema, str, dateOr, lang, phoneNorm, nowIso, logEvent } from './db';
import { clientFor, createJob } from './jobs';

const COMM = ['phone', 'whatsapp', 'telegram', 'email'];

export async function leadFromSite(env: Env, id: string, p: QuotePayload, videoLinks: string[]) {
  if (!env.DB) return;
  await ensureSchema(env);
  const cid = await clientFor(env, { name: p.name, phone: p.phone, lang: p.lang });
  const S = cleanMove(p.move && typeof p.move === 'object' ? p.move : {});
  let est: number | null = null;
  try { const m = moveLines(S); est = m.total === null ? null : Math.round(m.total) * 100; } catch { est = null; }
  const route = [S.from.place, S.to.place].filter(Boolean).join(' → ') || null;
  const note = [str(p.comment, 1000), typeof p.channel === 'number' && COMM[p.channel] ? `Связь: ${COMM[p.channel]}` : ''].filter(Boolean).join('\n') || null;
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO leads(id, client_id, source, move_json, estimate, wish_date, route, note, videos_json) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(id, cid, 'site', p.move ? JSON.stringify(p.move) : null, est, dateOr(p.date), route, note, videoLinks.length ? JSON.stringify(videoLinks) : null),
    logEvent(env, { lead: id, type: 'lead_created', actor: 'client', payload: { source: 'site', lang: lang(p.lang) } }),
  ]);
}

export async function offerSave(env: Env, o: Offer, url: string, actor: string | null) {
  await ensureSchema(env);
  const lead = await env.DB!.prepare('SELECT id FROM leads WHERE id = ?').bind(o.id).first<{ id: string }>();
  if (!lead) {
    // оферта без заявки (клиент позвонил) — заводим заявку, чтобы всё было в одной ленте
    const cid = await clientFor(env, { name: o.name, phone: o.phone, lang: o.lang });
    await env.DB!.prepare("INSERT INTO leads(id, client_id, source, move_json, estimate, status) VALUES(?,?,'phone',?,?,'offer_sent')")
      .bind(o.id, cid, JSON.stringify(o.move || {}), o.price.total * 100).run();
  }
  await env.DB!.batch([
    env.DB!.prepare(`INSERT INTO offers(id, lead_id, status, level, pay, total, deposit, date, window, valid_until, data_json, url, created_by)
        VALUES(?,?,'sent',?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status = 'sent', level = excluded.level, pay = excluded.pay, total = excluded.total,
        deposit = excluded.deposit, date = excluded.date, window = excluded.window, valid_until = excluded.valid_until, data_json = excluded.data_json, url = excluded.url,
        viewed_at = NULL, created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
      .bind(o.id, o.id, o.lvl, o.pay, o.price.total * 100, o.price.deposit * 100, o.date || null, o.window || null, o.validUntil, JSON.stringify(o), url, actor),
    env.DB!.prepare("UPDATE leads SET status = CASE WHEN status IN ('won','lost') THEN status ELSE 'offer_sent' END, move_json = COALESCE(?, move_json), updated_at = ? WHERE id = ?")
      .bind(o.move ? JSON.stringify(o.move) : null, nowIso(), o.id),
    logEvent(env, { lead: o.id, type: 'offer_sent', actor: actor || 'team', payload: { total: o.price.total } }),
  ]);
}

export async function offerLoad(env: Env, id: string): Promise<(Offer & { jobId?: string | null }) | null> {
  await ensureSchema(env);
  const r = await env.DB!.prepare('SELECT data_json, status, job_id, viewed_at FROM offers WHERE id = ?').bind(id).first<{ data_json: string; status: string; job_id: string | null; viewed_at: string | null }>();
  if (!r) return null;
  const o = JSON.parse(r.data_json) as Offer;
  return { ...o, status: r.status === 'accepted' ? 'accepted' : 'sent', jobId: r.job_id };
}

export async function offerViewed(env: Env, id: string) {
  await env.DB!.prepare("UPDATE offers SET status = CASE WHEN status = 'sent' THEN 'viewed' ELSE status END, viewed_at = COALESCE(viewed_at, ?) WHERE id = ?").bind(nowIso(), id).run();
}

/** клиент принял оферту → отметка + заказ (дата и окно из оферты; бригаду назначает менеджер) */
export async function offerAccept(env: Env, o: Offer, ip: string | null) {
  const db = env.DB!;
  const cur = await db.prepare('SELECT status, job_id FROM offers WHERE id = ?').bind(o.id).first<{ status: string; job_id: string | null }>();
  if (cur?.status === 'accepted') return cur.job_id;
  const jobId = await createJob(env, {
    client: { name: o.name, phone: phoneNorm(o.phone) || o.phone, lang: o.lang }, lang: o.lang, lead_id: o.id, offer_id: o.id,
    move: o.move, level: o.lvl, pay: o.pay, date: o.date || null, window: o.window, price: o.price.total * 100, deposit: o.price.deposit * 100,
    notes: o.note || null,
  }, 'client');
  o.status = 'accepted';
  o.acceptedAt = nowIso();
  await db.batch([
    db.prepare("UPDATE offers SET status = 'accepted', accepted_at = ?, job_id = ?, data_json = ? WHERE id = ?").bind(o.acceptedAt, jobId, JSON.stringify(o), o.id),
    logEvent(env, { lead: o.id, job: jobId, type: 'offer_accepted', actor: 'client', payload: { ip } }),
  ]);
  return jobId;
}

export const trackUrl = async (env: Env, origin: string, jobId: string, L: string) => {
  const t = await env.DB!.prepare('SELECT track_token FROM jobs WHERE id = ?').bind(jobId).first<{ track_token: string }>();
  return t ? `${origin}/t/?lang=${lang(L)}#${t.track_token}` : '';
};

