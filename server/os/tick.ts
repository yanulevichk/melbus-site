/**
 * MELBUS OS — ленивый планировщик. У Pages Functions нет расписания, поэтому раз в 10 минут (settings.last_tick) при любом
 * запросе с входом и при сообщении от Telegram выполняется tick() — уже ПОСЛЕ ответа пользователю (waitUntil):
 *   просроченные оферты → expired; после 8:00 — утренняя сводка «кому перезвонить»; после 18:00 — напоминания о завтрашних
 *   переездах (бригаде, клиенту) и сводка на завтра; после 22:00 — «день не закрыт»; сроки буса (за 14 дней); мало на складе.
 * Каждое сообщение уходит один раз: ключ в notif_log. Ошибка одного шага не мешает остальным и никогда не доходит до пользователя.
 */
import type { Env } from '../env';
import { esc } from '../telegram';
import { warsawDate, warsawHour, daysBetween, dmy, budgetLeft } from './db';
import { team, toStaff, toClient, staffVars, origin } from './notify';
import { todo } from './today';
import { openDays, vanDue, DUE_NAME } from './people';
import { lowItems } from './stock';

type Row = Record<string, unknown>;
const EVERY_MIN = 10;
const all = async <T = Row>(st: D1PreparedStatement) => (await st.all<T>()).results;
const plural = (n: number, a: string, b: string, c: string) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
/** ключ ещё не использован? (чтобы не собирать текст зря) */
const fresh = async (env: Env, key: string) => !(await env.DB!.prepare('SELECT 1 AS x FROM notif_log WHERE key = ? AND (ok = 1 OR n >= 3)').bind(key).first());
/** уже отправленные ключи одним запросом (у Cloudflare ограничено число обращений к базе за один запрос — бережём их) */
const sentKeys = async (env: Env, like: string) =>
  new Set((await all<{ key: string }>(env.DB!.prepare('SELECT key FROM notif_log WHERE key LIKE ? AND (ok = 1 OR n >= 3)').bind(like))).map((r) => r.key));

/** один день — одна уборка на сервер (без обращения к базе) */
let cleaned = '';
/**
 * Один запуск планировщика. Тратит не больше того, что осталось от бюджета запроса (LIMIT обращений к базе): шаг или сообщение,
 * на которые не хватает, пропускается, st.more = true — их сделает следующий запуск (отправленное помечено ключом и не повторится).
 */
export async function tick(env: Env, now = new Date(), st: { more?: boolean; report?: boolean } = {}) {
  const db = env.DB!;
  const out: Record<string, number> = {};
  const can = (need: number) => { if (budgetLeft(env) >= need) return true; st.more = true; return false; };
  const step = async (name: string, need: number, fn: () => Promise<number>) => {
    if (!can(need)) return;
    try { out[name] = await fn(); } catch (e) { console.error('tick', name, e instanceof Error ? e.message : e); out[name] = -1; }
  };
  const today = warsawDate(0, now), tomorrow = warsawDate(1, now), hour = warsawHour(now), iso = now.toISOString();
  const pult = origin(env) ? `\n<a href="${origin(env)}/team/">Открыть Пульт</a>` : '';

  // 1. оферты, срок которых вышел
  await step('offers_expired', 1, async () => (await db.prepare("UPDATE offers SET status = 'expired' WHERE status IN ('sent','viewed') AND valid_until < ?").bind(iso).run()).meta.changes || 0);

  // 2. утро (после 8:00): кому перезвонить, оферты без ответа, заявки без движения, завтрашние заказы без бригады / задатка
  if (hour >= 8) await step('morning', 10, async () => {
    const key = `morning:${today}`;
    if (!(await fresh(env, key))) return 0;
    const t = await todo(env, now);
    const jobs = await all<{ id: string; window: string | null; client: string | null }>(db.prepare("SELECT j.id, j.window, c.name AS client FROM jobs j JOIN clients c ON c.id = j.client_id WHERE j.date = ? AND j.status NOT IN ('cancelled','done','closed') ORDER BY j.window").bind(today));
    if (!t.n && !jobs.length) return 0;
    const L: string[] = [`<b>☀️ Сегодня, ${dmy(today)}</b>`];
    if (jobs.length) L.push(`🚚 Переездов: ${jobs.length} — ${jobs.map((j) => `${esc(j.window || '—')} ${esc(j.client || j.id)}`).join('; ')}`);
    if (t.leads.length) L.push(`<b>📞 Перезвонить (${t.leads.length}):</b>\n${(t.leads as Row[]).slice(0, 15).map((l) => `— ${esc(l.name || '—')} ${esc(l.phone || '')}${l.next_note ? ` · ${esc(l.next_note)}` : ''}`).join('\n')}`);
    if (t.offers.length) L.push(`<b>📝 Оферты без ответа больше 2 дней (${t.offers.length}):</b>\n${(t.offers as Row[]).slice(0, 15).map((o) => `— ${esc(o.name || '—')} ${esc(o.phone || '')} · ${esc(o.id)}`).join('\n')}`);
    if (t.stale.length) L.push(`<b>💤 Заявки без движения 3 дня (${t.stale.length}):</b>\n${(t.stale as Row[]).slice(0, 15).map((l) => `— ${esc(l.name || '—')} ${esc(l.phone || '')} · ${esc(l.id)}`).join('\n')}`);
    if (t.tomorrow.length) L.push(`<b>⚠️ Завтра:</b>\n${(t.tomorrow as Row[]).map((j) => `— ${esc(j.id)} ${esc(j.client || '')}: ${[j.no_crew ? 'нет бригады' : '', j.no_deposit ? 'нет задатка' : ''].filter(Boolean).join(', ')}`).join('\n')}`);
    return (await team(env, L.join('\n') + pult, { key })) ? 1 : 0;
  });

  // 3. напоминания о переезде: вечером (после 18:00) — о завтрашнем; если вечером никто не заходил — утром (после 7:00) о сегодняшнем
  const remind = async (date: string, isToday: boolean) => {
    let n = 0;
    const jobs = await all<{ id: string; client_tg_chat: string | null }>(db.prepare("SELECT id, client_tg_chat FROM jobs WHERE date = ? AND status IN ('booked','confirmed')").bind(date));
    if (!jobs.length) return 0;
    const done = await sentKeys(env, `rem:%:${date}`);
    const crewAll = await all<{ job_id: string; staff_id: string }>(db.prepare(`SELECT a.job_id, a.staff_id FROM assignments a JOIN staff s ON s.id = a.staff_id JOIN jobs j ON j.id = a.job_id
        WHERE j.date = ? AND j.status IN ('booked','confirmed') AND s.tg_chat IS NOT NULL AND s.active = 1`).bind(date));
    for (const j of jobs) {
      const crew = crewAll.filter((c) => c.job_id === j.id && !done.has(`rem:s:${j.id}:${c.staff_id}:${date}`));
      if (crew.length) {
        if (!can(6)) break;
        const v = await staffVars(env, j.id);
        for (const c of crew) { if (!can(4)) break; if (await toStaff(env, c.staff_id, isToday ? 's_remind_today' : 's_remind', v, { key: `rem:s:${j.id}:${c.staff_id}:${date}`, job: j.id })) n++; }
      }
      if (j.client_tg_chat && !done.has(`rem:c:${j.id}:${date}`) && can(4) && (await toClient(env, j.id, isToday ? 'c_remind_today' : 'c_remind', {}, `rem:c:${j.id}:${date}`))) n++;
    }
    return n;
  };

  // 4. сводка на завтра группе (после 18:00)
  if (hour >= 18) await step('summary', 6, async () => {
    const key = `sum:${tomorrow}`;
    if (!(await fresh(env, key))) return 0;
    const jobs = await all<Row>(db.prepare(`SELECT j.id, j.window, j.status, j.deposit, c.name AS client, a.address AS addr_from, b.address AS addr_to,
        (SELECT GROUP_CONCAT(s.name, ', ') FROM assignments x JOIN staff s ON s.id = x.staff_id WHERE x.job_id = j.id) AS crew,
        (SELECT GROUP_CONCAT(DISTINCT v.name) FROM assignments x JOIN vans v ON v.id = x.van_id WHERE x.job_id = j.id) AS vans,
        (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.job_id = j.id AND p.status = 'paid' AND p.kind = 'deposit') AS dep
      FROM jobs j JOIN clients c ON c.id = j.client_id LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
      WHERE j.date = ? AND j.status IN ('booked','confirmed') ORDER BY j.window`).bind(tomorrow));
    if (!jobs.length) return 0;
    const lines = jobs.map((j) => `• <b>${esc(j.window || '—')}</b> ${esc(j.id)} · ${esc(j.client || '—')}\n  ${esc(j.addr_from || '—')} → ${esc(j.addr_to || '—')}\n  ${j.crew ? `бригада: ${esc(j.crew)}${j.vans ? ` · ${esc(j.vans)}` : ''}` : '⚠️ бригада не назначена'}${Number(j.deposit) > 0 && Number(j.dep) < Number(j.deposit) ? ' · ⚠️ нет задатка' : ''}`);
    return (await team(env, `<b>🗓 Завтра, ${dmy(tomorrow)} — ${jobs.length} ${plural(jobs.length, 'переезд', 'переезда', 'переездов')}</b>\n${lines.join('\n')}${pult}`, { key })) ? 1 : 0;
  });

  // напоминания — после сводки: их может быть много, и они досылаются следующими запусками
  if (hour >= 18) await step('remind', 5, () => remind(tomorrow, false));
  if (hour >= 7 && hour < 18) await step('remind_today', 5, () => remind(today, true));

  // 5. день не закрыт (после 22:00) — сотруднику лично
  if (hour >= 22) await step('day_open', 2, async () => {
    let n = 0;
    const open = await all<{ staff_id: string; at: string }>(db.prepare(`SELECT t.staff_id, t.at FROM time_entries t WHERE t.kind = 'day_start' AND t.at >= ? AND t.at <= ?
        AND NOT EXISTS (SELECT 1 FROM time_entries x WHERE x.staff_id = t.staff_id AND x.kind IN ('day_end','day_start') AND x.at > t.at)`).bind(new Date(now.getTime() - 20 * 3.6e6).toISOString(), iso));
    for (const o of open) { if (!can(4)) break; if (await toStaff(env, o.staff_id, 's_day_open', {}, { key: `open:${o.staff_id}:${warsawDate(0, new Date(o.at))}` })) n++; }
    return n;
  });

  // днём (8–21): сроки буса и склад — группе
  if (hour >= 8 && hour < 21) {
    // 6. техосмотр и OC: за 14 дней (и если срок уже прошёл)
    await step('vans', 3, async () => {
      let n = 0;
      const vans = (await all<Row>(db.prepare('SELECT id, name, plate, insp_until, oc_until FROM vans WHERE active = 1'))).map((v) => ({ v, due: vanDue(v, today) })).filter((x) => x.due.length);
      const done = vans.length ? await sentKeys(env, 'van:%') : new Set<string>();
      for (const { v, due } of vans)
        for (const d of due) {
          if (done.has(`van:${v.id}:${d.kind}:${d.date}`) || !can(3)) continue;
          const left = daysBetween(today, d.date);
          const text = `<b>🚐 ${esc(v.name)} (${esc(v.plate)}): ${DUE_NAME[d.kind]} до ${dmy(d.date)}</b>\n${left < 0 ? `Срок прошёл ${-left} дн. назад` : left === 0 ? 'Срок — сегодня' : `Осталось ${left} дн.`}`;
          if (await team(env, text, { key: `van:${v.id}:${d.kind}:${d.date}` })) n++;
        }
      return n;
    });
    // 7. мало на складе: одно сообщение о позициях, про которые ещё не писали (ключ снимается, когда остаток пополнен)
    await step('stock', 5, async () => {
      const all0 = await lowItems(env);
      if (!all0.length) return 0;
      const done = await sentKeys(env, 'stock:%');
      const low = all0.filter((i) => !done.has(`stock:${i.id}`));
      if (!low.length) return 0;
      const text = `<b>📦 Мало на складе</b>\n${low.map((i) => `— ${esc(i.name)}: ${i.qty} ${esc(i.unit)} (минимум ${i.min_qty})`).join('\n')}${origin(env) ? `\n<a href="${origin(env)}/team/#/stock">Открыть «Склад»</a>` : ''}`;
      if (!(await team(env, text, { key: `stock:${low[0].id}` }))) return 0;
      // остальные позиции из этого же сообщения отмечаем отправленными
      if (low.length > 1) await db.batch(low.slice(1).map((i) => db.prepare("INSERT OR IGNORE INTO notif_log(key, kind, text, ok) VALUES(?, 'team', ?, 1)").bind(`stock:${i.id}`, `см. stock:${low[0].id}`)));
      return low.length;
    });
  }
  // 8. уборка: журнал сообщений старше 90 дней, отработавшие счётчики и коды (личные данные не храним дольше нужного)
  if (cleaned !== today) await step('cleanup', 4, async () => {
    cleaned = today;
    // по настоящим часам (а не по подставному времени проверки): записи журнала датированы временем сервера
    const old = new Date(Date.now() - 90 * 864e5).toISOString(), dayAgo = new Date(Date.now() - 864e5).toISOString();
    const r = await db.batch([
      db.prepare('DELETE FROM notif_log WHERE at < ?').bind(old),
      db.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(dayAgo),
      db.prepare('DELETE FROM tg_links WHERE expires_at < ?').bind(dayAgo),
      db.prepare('DELETE FROM login_fail WHERE until IS NOT NULL AND until < ?').bind(dayAgo),
    ]);
    return r.reduce((s, x) => s + (x.meta.changes || 0), 0);
  });
  if (st.report && can(1)) out.open_days = (await openDays(env, now).catch(() => [])).length;
  return out;
}

let checked = 0;
/** пора ли этому серверу проверить, не настало ли время планировщика (проверка в памяти — раз в минуту) */
export const tickWanted = () => Date.now() - checked >= 60_000;
/** запустить tick, если прошло 10 минут с прошлого (проверка в памяти — раз в минуту, затем «захват» в базе). Никогда не бросает. */
export function tickIfDue(env: Env, force = false): Promise<void> | null {
  const t = Date.now();
  if (!env.DB || (!force && t - checked < 60_000) || budgetLeft(env) < 12) return null;
  checked = t;
  return (async () => {
    try {
      const now = new Date(t);
      const got = force || await env.DB!.prepare(`INSERT INTO settings(key, value) VALUES('last_tick', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE settings.value < ?2 RETURNING value`)
        .bind(JSON.stringify(now.toISOString()), JSON.stringify(new Date(t - EVERY_MIN * 60e3).toISOString())).first();
      if (!got) return;
      const st = { more: false };
      await tick(env, now, st);
      // не всё поместилось в бюджет этого запроса → следующий подходящий запрос продолжит через минуту, а не через десять
      if (st.more) await env.DB!.prepare("UPDATE settings SET value = ? WHERE key = 'last_tick'").bind(JSON.stringify(new Date(t - (EVERY_MIN - 1) * 60e3).toISOString())).run();
    } catch (e) { console.error('tick', e instanceof Error ? e.message : e); }
  })();
}

/** POST crm/tick (владелец): выполнить сейчас. Подставное время { now } — только с привязкой OS_TEST=1 (проверка на своём компьютере). */
export async function tickNow(env: Env, b: Row) {
  let now = new Date();
  if (b.now !== undefined) {
    if (env.OS_TEST !== '1') return null;
    const t = Date.parse(String(b.now));
    if (Number.isNaN(t)) return null;
    now = new Date(t);
  }
  await env.DB!.prepare("INSERT INTO settings(key, value) VALUES('last_tick', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(new Date().toISOString())).run();
  return { now: now.toISOString(), ran: await tick(env, now, { report: true }) };
}
