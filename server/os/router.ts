/**
 * MELBUS OS — все адреса API: /api/os/<…>. Описание для приложений — docs/crm/API.md.
 *   auth/*  — вход;  meta — справочники;  app/* — приложение бригады;  crm/* — Пульт;  t/*, b/* — клиент;  media/* — фото.
 * Защита: изменения (не GET) принимаются только с заголовком x-mos: 1 (чужой сайт не может его поставить) и только JSON/картинки.
 */
import type { Env } from '../env';
import { EXTRAS, LEVELS, money } from '../../src/data/move';
import {
  BOX_ROOMS, STAGES, ITEM_STEPS, INCIDENTS, PAY_METHODS, ROLES, JOB_STATUS, flow,
  LOST, VAN_KIT, STOCK_KINDS, STOCK_REASONS, EXPENSE_CATS, OFF_KINDS, OFF_STATUS, INC_STATUS, INC_SOURCE, MSG,
} from '../../src/data/os';
import { HttpError, ensureSchema, ok, body, fail, counted, ID_RE, lang, dateOr, warsawDate, warsawStart, type Budget } from './db';
import { whoami, need, login, logout, setupOwner, OFFICE, type Staff } from './auth';
import { loadJob, canSee } from './jobs';
import { sync, type Ev } from './sync';
import * as crm from './crm';
import * as cl from './client';
import * as set from './settings';
import * as tg from './tg';
import * as stock from './stock';
import * as fin from './finance';
import * as ppl from './people';
import * as cli from './clients';
import { tickIfDue, tickNow } from './tick';

type H = (x: { env: Env; req: Request; q: URLSearchParams; p: string[]; me: () => Promise<Staff> }) => Promise<Response>;
const routes: [string, RegExp, H][] = [];
const on = (method: string, path: string, h: H) =>
  routes.push([method, new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), h]);

/* ---------- вход ---------- */
on('GET', 'me', async ({ env, req }) => {
  const s = await whoami(env, req);
  const n = s ? 1 : ((await env.DB!.prepare('SELECT COUNT(*) AS n FROM staff').first<{ n: number }>())?.n || 0);
  // ставку (cost_hour) сотруднику не отдаём; tg — привязан ли его Telegram
  const me = s ? { id: s.id, name: s.name, phone: s.phone, role: s.role, lang: s.lang, active: s.active, monitoring_ok: s.monitoring_ok,
    tg: !!(await env.DB!.prepare('SELECT tg_chat FROM staff WHERE id = ?').bind(s.id).first<{ tg_chat: string | null }>())?.tg_chat } : null;
  return ok({ me, setup: n === 0, today: warsawDate(), storage: !!env.MEDIA });
});
on('POST', 'auth/login', async ({ env, req }) => ok({}, 200, { 'set-cookie': await login(env, req, await body(req)) }));
on('POST', 'auth/setup', async ({ env, req }) => ok({}, 200, { 'set-cookie': await setupOwner(env, req, await body(req)) }));
on('POST', 'auth/logout', async ({ env, req }) => ok({}, 200, { 'set-cookie': await logout(env, req) }));

/* ---------- справочники (все 4 языка — приложение выбирает само) ---------- */
on('GET', 'meta', async () => ok({
  rooms: BOX_ROOMS, stages: STAGES, flows: { 1: flow(1, false), 2: flow(2, false), '2asm': flow(2, true), 3: flow(3, true) },
  item_steps: ITEM_STEPS, incidents: INCIDENTS, pay_methods: PAY_METHODS, roles: ROLES, job_status: JOB_STATUS,
  levels: LEVELS.map((l) => ({ id: l.id, icon: l.icon, t: l.t })),
  extras: EXTRAS.map((e) => ({ id: e.id, icon: e.icon, name: e.name, d: e.d, unit: (e as { unit?: unknown }).unit || null, price: Math.round(money(e.min) / 10) * 1000 })),
  // этап 2
  lost: LOST, van_kit: VAN_KIT.map((t, i) => ({ i, t })), stock_kinds: STOCK_KINDS, stock_reasons: STOCK_REASONS, expense_cats: EXPENSE_CATS,
  off_kinds: OFF_KINDS, off_status: OFF_STATUS, inc_status: INC_STATUS, inc_source: INC_SOURCE, msg_tpl: MSG.map((m) => ({ id: m.id, for: m.for, t: m.t })),
}, 200, { 'cache-control': 'public, max-age=300' }));

/* ---------- публичное: контакты фирмы, отзыв, бот, реквизиты задатка (только заполненное) ---------- */
on('GET', 'public', async ({ env }) => ok(await set.publicInfo(env), 200, { 'cache-control': 'public, max-age=300' }));

/* ---------- Telegram присылает сюда сообщения (проверка — секрет в заголовке, см. tg.ts) ---------- */
on('POST', 'tg/hook', async ({ env, req }) => { await tg.hook(env, req); return ok(); });

/* ---------- приложение бригады ---------- */
on('GET', 'app/jobs', async ({ env, me, q }) => {
  const s = await me();
  const from = warsawDate(-1), to = warsawDate(int7(q));
  const office = OFFICE.includes(s.role);
  const rows = (await env.DB!.prepare(`SELECT j.id, j.status, j.level, j.date, j.window, j.price, j.extras_total, c.name AS client,
      a.address AS addr_from, a.floor AS floor_from, a.lift AS lift_from, b.address AS addr_to, b.floor AS floor_to, b.lift AS lift_to,
      (SELECT COUNT(*) FROM stages x WHERE x.job_id = j.id) AS st_all,
      (SELECT COUNT(*) FROM stages x WHERE x.job_id = j.id AND x.status IN ('done','skipped')) AS st_done,
      (SELECT GROUP_CONCAT(s.name, ', ') FROM assignments x JOIN staff s ON s.id = x.staff_id WHERE x.job_id = j.id) AS crew,
      (SELECT x.role FROM assignments x WHERE x.job_id = j.id AND x.staff_id = ?1) AS my_role,
      (SELECT x.van_id FROM assignments x WHERE x.job_id = j.id AND x.staff_id = ?1) AS my_van_id,
      (SELECT v.plate FROM assignments x JOIN vans v ON v.id = x.van_id WHERE x.job_id = j.id AND x.staff_id = ?1) AS my_plate
    FROM jobs j JOIN clients c ON c.id = j.client_id
    LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
    WHERE j.date BETWEEN ?2 AND ?3 AND j.status != 'cancelled'
      AND (${office ? '1' : 'EXISTS (SELECT 1 FROM assignments x WHERE x.job_id = j.id AND x.staff_id = ?1)'})
    ORDER BY j.date, j.window`).bind(s.id, from, to).all()).results;
  const day = await env.DB!.prepare("SELECT kind, at FROM time_entries WHERE staff_id = ? AND at >= ? ORDER BY at").bind(s.id, warsawStart(warsawDate(-1))).all();
  return ok({ today: warsawDate(), jobs: rows, time: day.results });
});
const int7 = (q: URLSearchParams) => Math.min(31, Math.max(0, Number(q.get('days')) || 7));

on('GET', 'app/job/:id', async ({ env, me, p, q }) => {
  const s = await me();
  if (!ID_RE.test(p[0]) || !(await canSee(env, s, p[0]))) fail(404, 'not_found');
  return ok({ job: await loadJob(env, p[0], lang(q.get('lang'), s.lang)) });
});
on('POST', 'app/sync', async ({ env, req, me }) => {
  const s = await me();
  const b = await body<{ events?: Ev[] }>(req);
  return ok(await sync(env, s, Array.isArray(b.events) ? b.events : []));
});
on('PUT', 'app/photo/:id', async ({ env, req, me, p, q }) => ok(await cl.photoPut(env, await me(), p[0], q, req)));
on('GET', 'app/hours', async ({ env, me, q }) => {
  const s = await me();
  const from = dateOr(q.get('from')) || `${warsawDate().slice(0, 7)}-01`;
  const te = (await env.DB!.prepare('SELECT staff_id, kind, at FROM time_entries WHERE staff_id = ? AND at >= ? ORDER BY at').bind(s.id, warsawStart(from)).all()).results;
  // день относится к дате его начала (по Варшаве); незакрытый считается до «сейчас» (не дольше 16 ч) и помечен open
  const byDay = new Map<string, { ms: number; open: boolean }>();
  let openSince: string | null = null;
  for (const x of ppl.sessions(te as never)) {
    const d = byDay.get(x.date) || { ms: 0, open: false };
    d.ms += x.ms; d.open = d.open || x.open;
    byDay.set(x.date, d);
    if (x.open) openSince = x.start;
  }
  const h = (ms: number) => Math.round((ms / 3.6e6) * 100) / 100;
  const days = [...byDay].map(([date, d]) => ({ date, hours: h(d.ms), ...(d.open ? { open: true } : {}) }));
  return ok({ from, days, total: Math.round(days.reduce((a, d) => a + d.hours, 0) * 100) / 100, open_since: openSince });
});
/* этап 2: наличные на руках, выходные, снаряжение и материалы, привязка Telegram */
on('GET', 'app/cash', async ({ env, me }) => ok(await fin.appCash(env, await me())));
on('GET', 'app/off', async ({ env, me, q }) => ok({ off: await ppl.offList(env, q, (await me()).id) }));
on('GET', 'app/kit', async ({ env, me }) => ok(await ppl.appKit(env, await me())));
on('POST', 'app/tg/link', async ({ env, me }) => ok(await tg.staffLink(env, (await me()).id)));
on('DELETE', 'app/tg/link', async ({ env, me }) => { await tg.staffUnlink(env, (await me()).id); return ok(); });

/* ---------- фото ---------- */
on('GET', 'media/:id', async ({ env, req, p, q }) => cl.photoGet(env, await whoami(env, req), p[0], q));

/* ---------- клиент (без входа, по токену) ---------- */
on('GET', 't/:token', async ({ env, p, q }) => ok({ job: await cl.track(env, p[0], cl.langOf(q)) }));
on('POST', 't/:token/change/:cid', async ({ env, req, p }) => { await cl.clientChange(env, p[0], p[1], await body(req)); return ok(); });
on('POST', 't/:token/rate', async ({ env, req, p }) => { await cl.clientRate(env, p[0], await body(req)); return ok(); });
on('GET', 'b/:code', async ({ env, p, q }) => ok({ box: await cl.box(env, p[0], cl.tokensOf(q), cl.langOf(q)) }));
/* этап 2: сообщение менеджеру, заметка для бригады, рекламация с фото, протокол, «распаковал», Telegram */
on('POST', 't/:token/message', async ({ env, req, p }) => ok({ id: await cl.clientMessage(env, p[0], await body(req)) }));
on('POST', 't/:token/note', async ({ env, req, p }) => { await cl.clientNote(env, p[0], await body(req)); return ok(); });
on('POST', 't/:token/claim', async ({ env, req, p }) => ok({ id: await cl.clientClaim(env, p[0], await body(req)) }));
on('PUT', 't/:token/photo/:id', async ({ env, req, p, q }) => ok(await cl.clientPhotoPut(env, p[0], p[1], q, req)));
on('GET', 't/:token/protocol', async ({ env, p, q }) => ok({ protocol: await cl.protocol(env, { token: p[0] }, cl.langOf(q)) }));
on('POST', 't/:token/box/:code/unpack', async ({ env, req, p }) => ok(await cl.clientUnpack(env, p[0], p[1], await body(req).catch(() => ({})))));
on('POST', 't/:token/tg', async ({ env, p }) => ok(await cl.clientTg(env, p[0])));
on('DELETE', 't/:token/tg', async ({ env, p }) => ok(await cl.clientTg(env, p[0], true)));

/* ---------- Пульт ---------- */
const office = (h: (x: Parameters<H>[0] & { s: Staff }) => Promise<Response>): H => async (x) => h({ ...x, s: await need(x.env, x.req, OFFICE) });
/** только владелец: настройки, Telegram, расходы, ведомость, «забыть клиента» */
const owner = (h: (x: Parameters<H>[0] & { s: Staff }) => Promise<Response>): H => async (x) => h({ ...x, s: await need(x.env, x.req, ['owner']) });
on('GET', 'crm/dash', office(async ({ env, s }) => ok(await crm.dash(env, s))));
on('GET', 'crm/leads', office(async ({ env, q }) => ok({ leads: await crm.leads(env, q) })));
on('POST', 'crm/leads', office(async ({ env, req, s }) => ok({ id: await crm.leadCreate(env, s, await body(req)) })));
on('GET', 'crm/leads/:id', office(async ({ env, p }) => ok({ lead: await crm.leadGet(env, p[0]) })));
on('PATCH', 'crm/leads/:id', office(async ({ env, req, s, p }) => { await crm.leadPatch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/leads/:id/job', office(async ({ env, req, s, p }) => ok({ id: await crm.leadToJob(env, s, p[0], await body(req)) })));
on('GET', 'crm/offers', office(async ({ env, q }) => ok({ offers: await crm.offers(env, q) })));
on('GET', 'crm/jobs', office(async ({ env, q }) => ok({ jobs: await crm.jobs(env, q) })));
on('POST', 'crm/jobs', office(async ({ env, req, s }) => ok({ id: await crm.jobCreate(env, s, await body(req)) })));
on('GET', 'crm/jobs/:id', office(async ({ env, s, p }) => ok({ job: await crm.jobGet(env, s, p[0]) })));
on('PATCH', 'crm/jobs/:id', office(async ({ env, req, s, p }) => { await crm.jobPatch(env, s, p[0], await body(req)); return ok(); }));
on('PUT', 'crm/jobs/:id/crew', office(async ({ env, req, s, p }) => ok({ warnings: await crm.jobCrew(env, s, p[0], await body(req)) })));
on('PUT', 'crm/jobs/:id/addresses', office(async ({ env, req, p }) => { await crm.jobAddresses(env, p[0], await body(req)); return ok(); }));
on('POST', 'crm/jobs/:id/payments', office(async ({ env, req, s, p }) => ok({ id: await crm.jobPayment(env, s, p[0], await body(req)) })));
on('POST', 'crm/jobs/:id/changes', office(async ({ env, req, s, p }) => ok({ id: await crm.jobChange(env, s, p[0], await body(req)) })));
on('PATCH', 'crm/changes/:id', office(async ({ env, req, p }) => { await crm.changePatch(env, p[0], await body(req)); return ok(); }));
on('PATCH', 'crm/incidents/:id', office(async ({ env, req, p }) => { await cli.incidentPatch(env, p[0], await body(req)); return ok(); }));
on('PATCH', 'crm/photos/:id', office(async ({ env, req, p }) => { await crm.photoPatch(env, p[0], await body(req)); return ok(); }));
on('GET', 'crm/staff', office(async ({ env, s, q }) => ok({ staff: await crm.staffList(env, s, q) })));
on('POST', 'crm/staff', office(async ({ env, req, s }) => ok(await crm.staffCreate(env, s, await body(req)))));
on('PATCH', 'crm/staff/:id', office(async ({ env, req, s, p }) => { await crm.staffPatch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/staff/:id/secret', office(async ({ env, req, s, p }) => ok({ pin: await crm.staffSecret(env, s, p[0], await body(req)) })));
on('GET', 'crm/vans', office(async ({ env }) => ok({ vans: await crm.vans(env) })));
on('POST', 'crm/vans', office(async ({ env, req }) => ok({ id: await crm.vanSave(env, null, await body(req)) })));
on('PATCH', 'crm/vans/:id', office(async ({ env, req, p }) => ok({ id: await crm.vanSave(env, p[0], await body(req)) })));
on('POST', 'crm/labels', office(async ({ env, req }) => ok({ codes: await crm.labels(env, await body(req)) })));
on('GET', 'crm/boxes', office(async ({ env, q }) => ok({ boxes: await crm.boxes(env, q) })));
on('GET', 'crm/schedule', office(async ({ env, q }) => ok(await crm.schedule(env, q))));
on('GET', 'crm/reports', office(async ({ env, s, q }) => ok(await fin.reports(env, s, q))));

/* ---------- Пульт, этап 2 ---------- */
// настройки фирмы и Telegram (владелец; читать настройки может и менеджер — без финансовых ключей)
on('GET', 'crm/settings', office(async ({ env, s }) => ok(await set.settingsGet(env, s))));
on('PATCH', 'crm/settings', owner(async ({ env, req }) => { await set.settingsPatch(env, await body(req)); return ok(); }));
on('GET', 'crm/tg', owner(async ({ env }) => ok(await tg.status(env))));
on('POST', 'crm/tg/connect', owner(async ({ env }) => ok(await tg.connect(env))));
on('POST', 'crm/tg/group', owner(async ({ env, req }) => ok(await tg.setGroup(env, await body(req)))));
on('POST', 'crm/tg/test', owner(async ({ env, s }) => { await tg.test(env, s.name); return ok(); }));
on('POST', 'crm/tick', owner(async ({ env, req }) => ok((await tickNow(env, await body(req).catch(() => ({})))) || fail(403, 'test_only'))));
// склад
on('GET', 'crm/stock', office(async ({ env, s, q }) => ok(await stock.list(env, s, q))));
on('POST', 'crm/stock', office(async ({ env, req, s }) => ok({ id: await stock.create(env, s, await body(req)) })));
on('GET', 'crm/stock/moves', office(async ({ env, s, q }) => ok({ moves: await stock.moves(env, s, q) })));
on('PATCH', 'crm/stock/:id', office(async ({ env, req, s, p }) => { await stock.patch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/stock/:id/move', office(async ({ env, req, s, p }) => ok(await stock.move(env, s, p[0], await body(req)))));
on('GET', 'crm/jobs/:id/materials', office(async ({ env, s, p }) => ok(await stock.jobMaterials(env, s, p[0]))));
on('POST', 'crm/jobs/:id/materials', office(async ({ env, req, s, p }) => ok(await stock.jobWriteOff(env, s, p[0], await body(req)))));
on('GET', 'crm/jobs/:id/protocol', office(async ({ env, p, q }) => ok({ protocol: await cl.protocol(env, { job: p[0] }, lang(q.get('lang'), 'ru'), true) })));
// деньги
on('GET', 'crm/finance', office(async ({ env, s, q }) => ok(await fin.finance(env, s, q))));
on('POST', 'crm/cash/handover', office(async ({ env, req, s }) => ok(await fin.cashHandover(env, s, await body(req)))));
on('GET', 'crm/expenses', owner(async ({ env, q }) => ok(await fin.expenses(env, q))));
on('POST', 'crm/expenses', owner(async ({ env, req, s }) => ok({ id: await fin.expenseCreate(env, s, await body(req)) })));
on('PATCH', 'crm/expenses/:id', owner(async ({ env, req, p }) => { await fin.expensePatch(env, p[0], await body(req)); return ok(); }));
on('DELETE', 'crm/expenses/:id', owner(async ({ env, p }) => { await fin.expenseDelete(env, p[0]); return ok(); }));
on('GET', 'crm/payroll', owner(async ({ env, q }) => ok(await fin.payroll(env, q))));
on('GET', 'crm/export/:file', office(async ({ env, s, p, q }) => fin.exportCsv(env, s, p[0], q)));
on('GET', 'crm/reports/norms', office(async ({ env, q }) => ok(await fin.norms(env, q))));
// клиенты, готовые тексты, сообщения клиентов
on('GET', 'crm/msg', office(async ({ env, q }) => ok(await cli.msg(env, q))));
on('GET', 'crm/clients', office(async ({ env, q }) => ok({ clients: await cli.clients(env, q) })));
on('GET', 'crm/clients/:id', office(async ({ env, p }) => ok({ client: await cli.clientGet(env, p[0]) })));
on('PATCH', 'crm/clients/:id', office(async ({ env, req, p }) => { await cli.clientPatch(env, p[0], await body(req)); return ok(); }));
on('POST', 'crm/clients/:id/forget', owner(async ({ env, s, p }) => ok(await cli.clientForget(env, s, p[0]))));
on('GET', 'crm/msgs', office(async ({ env, q }) => ok({ msgs: await cli.clientMsgs(env, q) })));
on('POST', 'crm/msgs/:id/seen', office(async ({ env, s, p }) => { await cli.clientMsgSeen(env, s, p[0]); return ok(); }));
// рекламации и происшествия
on('GET', 'crm/incidents', office(async ({ env, q }) => ok({ incidents: await cli.incidents(env, q) })));
on('POST', 'crm/incidents', office(async ({ env, req, s }) => ok({ id: await cli.incidentCreate(env, s, await body(req)) })));
// выходные и отпуска, забытый день
on('GET', 'crm/off', office(async ({ env, q }) => ok({ off: await ppl.offList(env, q) })));
on('GET', 'crm/staff/:id/off', office(async ({ env, p, q }) => ok({ off: await ppl.offList(env, q, p[0]) })));
on('POST', 'crm/staff/:id/off', office(async ({ env, req, s, p }) => ok({ id: await ppl.offCreate(env, s, p[0], await body(req)) })));
on('PATCH', 'crm/off/:id', office(async ({ env, req, s, p }) => { await ppl.offPatch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/staff/:id/day_end', office(async ({ env, req, s, p }) => { await ppl.closeDay(env, s, p[0], await body(req)); return ok(); }));

/** адреса, куда пишут не наши страницы (Telegram): заголовка x-mos у них нет, проверка своя */
const NO_CSRF = ['tg/hook'];
export async function handle(req: Request, base: Env, path: string, ctx?: { waitUntil(p: Promise<unknown>): void }) {
  const url = new URL(req.url);
  const test = base.OS_TEST === '1';
  // планировщик едет на чтении с входом и на сообщении от Telegram; тяжёлые отчёты и выгрузки его не несут
  const mayTick = path === 'tg/hook' || (req.method === 'GET' && !/^crm\/(reports|export)/.test(path) && /(?:^|;\s*)mos=/.test(req.headers.get('cookie') || ''));
  const forceTick = test && req.headers.get('x-test-tick') === '1';   // только проверка: выполнить планировщик на этом запросе
  const Q: Budget | undefined = base.DB ? { n: 0, pending: 0, tasks: test ? [] : null } : undefined;   // счётчик обращений к базе — всегда (он дешёвый); заголовок x-db-q — только в проверке
  // на время запроса: адрес сайта (ссылки в сообщениях), «доделать после ответа» (Telegram, планировщик), счётчик обращений к базе
  const env: Env = Object.assign(Object.create(base), { ORIGIN: url.origin, CTX: ctx }, Q ? { DB: counted(base.DB!, Q), Q } : {});
  /** в проверке (OS_TEST=1): дождаться отложенной работы и отдать число обращений к базе в заголовке x-db-q */
  const done = async (res: Response) => {
    if (!test || !Q) return res;
    for (let i = 0; i < 20 && Q.tasks!.length; i++) await Promise.all(Q.tasks!.splice(0));
    try { res.headers.set('x-db-q', String(Q.n)); return res; }
    catch { const h = new Headers(res.headers); h.set('x-db-q', String(Q.n)); return new Response(res.body, { status: res.status, headers: h }); }
  };
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && !NO_CSRF.includes(path)) {
      if (req.headers.get('x-mos') !== '1') fail(403, 'csrf');
      const origin = req.headers.get('origin');
      if (origin && origin !== url.origin) fail(403, 'origin');
    }
    await ensureSchema(env);
    for (const [m, re, h] of routes) {
      if (m !== (req.method === 'HEAD' ? 'GET' : req.method)) continue;
      const hit = re.exec(path);
      if (!hit) continue;
      let cached: Staff | null = null;
      const res = await h({ env, req, q: url.searchParams, p: hit.slice(1).map(decodeURIComponent),
        me: async () => (cached ||= await need(env, req)) });
      // ленивый планировщик: не чаще раза в 10 минут, после ответа, и только на то, что осталось от бюджета этого запроса
      if (mayTick || forceTick) {
        const t = tickIfDue(env, forceTick);
        if (t) { if (test) Q?.tasks?.push(t); if (ctx) ctx.waitUntil(t); }
      }
      return await done(res);
    }
    return fail(404, 'no_route');
  } catch (e) {
    if (e instanceof HttpError) return done(new Response(JSON.stringify({ ok: false, error: e.code, ...(e.detail ? { detail: e.detail } : {}) }), { status: e.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }));
    console.error('os', path, e instanceof Error ? e.message : e);
    return done(new Response(JSON.stringify({ ok: false, error: 'server' }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } }));
  }
}
