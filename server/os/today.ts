/**
 * MELBUS OS — экран «Сегодня», этап 2: «Сделать сегодня» (кому перезвонить, оферты без ответа, завтрашние заказы без бригады
 * или задатка) и «Требует внимания» (сроки буса, склад, рекламации, незакрытые дни, просьбы о выходных, сообщения клиентов,
 * нехватка снаряжения, наличные у бригадиров). Те же списки идут в утреннюю сводку Telegram (tick.ts).
 */
import type { Env } from '../env';
import { warsawDate, addDays } from './db';
import { openDays, kitIssues, vanDue } from './people';
import { lowItems } from './stock';
import { cashBalances } from './finance';

type Row = Record<string, unknown>;
const NO_DEPOSIT = `j.deposit > 0 AND (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.job_id = j.id AND p.status = 'paid' AND p.kind = 'deposit') < j.deposit`;

export async function todo(env: Env, now = new Date()) {
  const db = env.DB!;
  const today = warsawDate(0, now), tomorrow = warsawDate(1, now);
  const iso = now.toISOString(), ago2 = new Date(now.getTime() - 2 * 864e5).toISOString(), ago3 = new Date(now.getTime() - 3 * 864e5).toISOString();
  const [ld, of, tm, stale] = await db.batch([
    // перезвонить: дата напоминания наступила
    db.prepare(`SELECT l.id, l.status, l.next_at, l.next_note, l.route, c.name, c.phone, c.lang FROM leads l JOIN clients c ON c.id = l.client_id
        WHERE l.next_at IS NOT NULL AND l.next_at <= ? AND l.status NOT IN ('won','lost') ORDER BY l.next_at LIMIT 50`).bind(today),
    // оферты без ответа больше 2 дней (ещё действуют)
    db.prepare(`SELECT o.id, o.lead_id, o.status, o.total, o.created_at, o.valid_until, o.viewed_at, json_extract(o.data_json, '$.name') AS name, json_extract(o.data_json, '$.phone') AS phone
        FROM offers o WHERE o.status IN ('sent','viewed') AND o.created_at < ? AND o.valid_until > ? ORDER BY o.created_at LIMIT 50`).bind(ago2, iso),
    // завтра: заказы без бригады или без задатка
    db.prepare(`SELECT j.id, j.window, j.status, c.name AS client, c.phone, NOT EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id) AS no_crew, (j.status = 'booked' AND ${NO_DEPOSIT}) AS no_deposit
        FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.date = ? AND j.status IN ('booked','confirmed') ORDER BY j.window`).bind(tomorrow),
    // заявки без движения 3 дня (и без назначенного напоминания)
    db.prepare(`SELECT l.id, l.status, l.created_at, l.updated_at, c.name, c.phone FROM leads l JOIN clients c ON c.id = l.client_id
        WHERE l.status IN ('new','contacted','video') AND COALESCE(l.updated_at, l.created_at) < ? AND l.next_at IS NULL ORDER BY l.created_at LIMIT 50`).bind(ago3),
  ]);
  const tomorrowBad = (tm.results as Row[]).filter((j) => j.no_crew || j.no_deposit).map((j) => ({ ...j, no_crew: !!j.no_crew, no_deposit: !!j.no_deposit }));
  return { today, leads: ld.results, offers: of.results, tomorrow: tomorrowBad, stale: stale.results,
    n: ld.results.length + of.results.length + tomorrowBad.length + stale.results.length };
}

export async function attention(env: Env, now = new Date()) {
  const db = env.DB!;
  const today = warsawDate(0, now);
  const [nd, vn, cl, off, msgs] = await db.batch([
    db.prepare(`SELECT j.id, j.date, j.window, j.deposit, c.name AS client, c.phone FROM jobs j JOIN clients c ON c.id = j.client_id
        WHERE j.status = 'booked' AND j.date BETWEEN ? AND ? AND ${NO_DEPOSIT} ORDER BY j.date`).bind(today, addDays(today, 7)),
    db.prepare('SELECT id, name, plate, insp_until, oc_until FROM vans WHERE active = 1'),
    db.prepare(`SELECT i.id, i.job_id, i.kind, i.text, i.reported_at, c.name AS client FROM incidents i JOIN jobs j ON j.id = i.job_id JOIN clients c ON c.id = j.client_id
        WHERE i.source = 'client' AND i.status = 'new' ORDER BY i.reported_at DESC LIMIT 30`),
    db.prepare("SELECT o.id, o.staff_id, s.name, o.from_date, o.to_date, o.kind, o.note FROM staff_off o JOIN staff s ON s.id = o.staff_id WHERE o.status = 'asked' AND o.to_date >= ? ORDER BY o.from_date").bind(today),
    db.prepare(`SELECT m.id, m.job_id, m.kind, m.text, m.date, m.at, c.name AS client FROM client_msgs m JOIN jobs j ON j.id = m.job_id JOIN clients c ON c.id = j.client_id
        WHERE m.seen_at IS NULL ORDER BY m.at DESC LIMIT 30`),
  ]);
  const vans = (vn.results as Row[]).flatMap((v) => vanDue(v, today).map((d) => ({ id: v.id, name: v.name, plate: v.plate, ...d })));
  const out = {
    no_deposit: nd.results, vans, stock_low: await lowItems(env), claims: cl.results, open_days: await openDays(env, now), off_asked: off.results,
    client_msgs: msgs.results, van_kit: await kitIssues(env, now), cash: (await cashBalances(env)).filter((c) => c.left > 0),
  };
  return { ...out, n: Object.values(out).reduce((s, x) => s + x.length, 0) };
}
