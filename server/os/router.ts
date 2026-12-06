/**
 * MELBUS OS — все адреса API: /api/os/<…>. Описание для приложений — docs/crm/API.md.
 *   auth/*  — вход;  meta — справочники;  app/* — приложение бригады;  crm/* — Пульт;  t/*, b/* — клиент;  media/* — фото.
 * Защита: изменения (не GET) принимаются только с заголовком x-mos: 1 (чужой сайт не может его поставить) и только JSON/картинки.
 */
import type { Env } from '../env';
import { EXTRAS, LEVELS, money } from '../../src/data/move';
import { BOX_ROOMS, STAGES, ITEM_STEPS, INCIDENTS, PAY_METHODS, ROLES, JOB_STATUS, flow } from '../../src/data/os';
import { HttpError, ensureSchema, ok, body, fail, ID_RE, lang, warsawDate } from './db';
import { whoami, need, login, logout, setupOwner, OFFICE, type Staff } from './auth';
import { loadJob, canSee } from './jobs';
import { sync, type Ev } from './sync';
import * as crm from './crm';
import * as cl from './client';
import { setOrigin } from './notify';

type H = (x: { env: Env; req: Request; q: URLSearchParams; p: string[]; me: () => Promise<Staff> }) => Promise<Response>;
const routes: [string, RegExp, H][] = [];
const on = (method: string, path: string, h: H) =>
  routes.push([method, new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), h]);

/* ---------- вход ---------- */
on('GET', 'me', async ({ env, req }) => {
  const me = await whoami(env, req);
  const n = me ? 1 : ((await env.DB!.prepare('SELECT COUNT(*) AS n FROM staff').first<{ n: number }>())?.n || 0);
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
}, 200, { 'cache-control': 'public, max-age=300' }));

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
      (SELECT v.plate FROM assignments x JOIN vans v ON v.id = x.van_id WHERE x.job_id = j.id AND x.staff_id = ?1) AS my_plate
    FROM jobs j JOIN clients c ON c.id = j.client_id
    LEFT JOIN job_addresses a ON a.job_id = j.id AND a.kind = 'from' LEFT JOIN job_addresses b ON b.job_id = j.id AND b.kind = 'to'
    WHERE j.date BETWEEN ?2 AND ?3 AND j.status != 'cancelled'
      AND (${office ? '1' : 'EXISTS (SELECT 1 FROM assignments x WHERE x.job_id = j.id AND x.staff_id = ?1)'})
    ORDER BY j.date, j.window`).bind(s.id, from, to).all()).results;
  const day = await env.DB!.prepare("SELECT kind, at FROM time_entries WHERE staff_id = ? AND at >= ? ORDER BY at").bind(s.id, `${warsawDate(-1)}T00:00:00`).all();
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
  return ok({ results: await sync(env, s, Array.isArray(b.events) ? b.events : []) });
});
on('PUT', 'app/photo/:id', async ({ env, req, me, p, q }) => ok(await cl.photoPut(env, await me(), p[0], q, req)));
on('GET', 'app/hours', async ({ env, me, q }) => {
  const s = await me();
  const from = q.get('from') || `${warsawDate().slice(0, 7)}-01`;
  const te = (await env.DB!.prepare('SELECT staff_id, kind, at FROM time_entries WHERE staff_id = ? AND at >= ? ORDER BY at').bind(s.id, `${from}T00:00:00`).all()).results;
  const byDay = new Map<string, typeof te>();
  for (const e of te as { at: string }[]) { const d = warsawDate(0, new Date(e.at)); byDay.set(d, [...(byDay.get(d) || []), e as never]); }
  const days = [...byDay].map(([d, list]) => ({ date: d, hours: Math.round(((crm.workedMs(list as never).get(s.id) || 0) / 3.6e6) * 100) / 100 }));
  return ok({ from, days, total: Math.round(days.reduce((a, d) => a + d.hours, 0) * 100) / 100 });
});

/* ---------- фото ---------- */
on('GET', 'media/:id', async ({ env, req, p, q }) => cl.photoGet(env, await whoami(env, req), p[0], q));

/* ---------- клиент (без входа, по токену) ---------- */
on('GET', 't/:token', async ({ env, p, q }) => ok({ job: await cl.track(env, p[0], cl.langOf(q)) }));
on('POST', 't/:token/change/:cid', async ({ env, req, p }) => { await cl.clientChange(env, p[0], p[1], await body(req)); return ok(); });
on('POST', 't/:token/rate', async ({ env, req, p }) => { await cl.clientRate(env, p[0], await body(req)); return ok(); });
on('GET', 'b/:code', async ({ env, p, q }) => ok({ box: await cl.box(env, p[0], cl.tokensOf(q), cl.langOf(q)) }));

/* ---------- Пульт ---------- */
const office = (h: (x: Parameters<H>[0] & { s: Staff }) => Promise<Response>): H => async (x) => h({ ...x, s: await need(x.env, x.req, OFFICE) });
on('GET', 'crm/dash', office(async ({ env }) => ok(await crm.dash(env))));
on('GET', 'crm/leads', office(async ({ env, q }) => ok({ leads: await crm.leads(env, q) })));
on('POST', 'crm/leads', office(async ({ env, req, s }) => ok({ id: await crm.leadCreate(env, s, await body(req)) })));
on('GET', 'crm/leads/:id', office(async ({ env, p }) => ok({ lead: await crm.leadGet(env, p[0]) })));
on('PATCH', 'crm/leads/:id', office(async ({ env, req, s, p }) => { await crm.leadPatch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/leads/:id/job', office(async ({ env, req, s, p }) => ok({ id: await crm.leadToJob(env, s, p[0], await body(req)) })));
on('GET', 'crm/offers', office(async ({ env, q }) => ok({ offers: await crm.offers(env, q) })));
on('GET', 'crm/jobs', office(async ({ env, q }) => ok({ jobs: await crm.jobs(env, q) })));
on('POST', 'crm/jobs', office(async ({ env, req, s }) => ok({ id: await crm.jobCreate(env, s, await body(req)) })));
on('GET', 'crm/jobs/:id', office(async ({ env, p }) => ok({ job: await crm.jobGet(env, p[0]) })));
on('PATCH', 'crm/jobs/:id', office(async ({ env, req, s, p }) => { await crm.jobPatch(env, s, p[0], await body(req)); return ok(); }));
on('PUT', 'crm/jobs/:id/crew', office(async ({ env, req, s, p }) => { await crm.jobCrew(env, s, p[0], await body(req)); return ok(); }));
on('PUT', 'crm/jobs/:id/addresses', office(async ({ env, req, p }) => { await crm.jobAddresses(env, p[0], await body(req)); return ok(); }));
on('POST', 'crm/jobs/:id/payments', office(async ({ env, req, s, p }) => ok({ id: await crm.jobPayment(env, s, p[0], await body(req)) })));
on('POST', 'crm/jobs/:id/changes', office(async ({ env, req, s, p }) => ok({ id: await crm.jobChange(env, s, p[0], await body(req)) })));
on('PATCH', 'crm/changes/:id', office(async ({ env, req, p }) => { await crm.changePatch(env, p[0], await body(req)); return ok(); }));
on('PATCH', 'crm/incidents/:id', office(async ({ env, req, p }) => { await crm.incidentPatch(env, p[0], await body(req)); return ok(); }));
on('PATCH', 'crm/photos/:id', office(async ({ env, req, p }) => { await crm.photoPatch(env, p[0], await body(req)); return ok(); }));
on('GET', 'crm/staff', office(async ({ env, q }) => ok({ staff: await crm.staffList(env, q) })));
on('POST', 'crm/staff', office(async ({ env, req, s }) => ok(await crm.staffCreate(env, s, await body(req)))));
on('PATCH', 'crm/staff/:id', office(async ({ env, req, s, p }) => { await crm.staffPatch(env, s, p[0], await body(req)); return ok(); }));
on('POST', 'crm/staff/:id/secret', office(async ({ env, req, s, p }) => ok({ pin: await crm.staffSecret(env, s, p[0], await body(req)) })));
on('GET', 'crm/vans', office(async ({ env }) => ok({ vans: await crm.vans(env) })));
on('POST', 'crm/vans', office(async ({ env, req }) => ok({ id: await crm.vanSave(env, null, await body(req)) })));
on('PATCH', 'crm/vans/:id', office(async ({ env, req, p }) => ok({ id: await crm.vanSave(env, p[0], await body(req)) })));
on('POST', 'crm/labels', office(async ({ env, req }) => ok({ codes: await crm.labels(env, await body(req)) })));
on('GET', 'crm/boxes', office(async ({ env, q }) => ok({ boxes: await crm.boxes(env, q) })));
on('GET', 'crm/schedule', office(async ({ env, q }) => ok(await crm.schedule(env, q))));
on('GET', 'crm/reports', office(async ({ env, q }) => ok(await crm.reports(env, q))));

export async function handle(req: Request, env: Env, path: string) {
  const url = new URL(req.url);
  setOrigin(url.origin);
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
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
      return await h({ env, req, q: url.searchParams, p: hit.slice(1).map(decodeURIComponent),
        me: async () => (cached ||= await need(env, req)) });
    }
    return fail(404, 'no_route');
  } catch (e) {
    if (e instanceof HttpError) return new Response(JSON.stringify({ ok: false, error: e.code }), { status: e.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    console.error('os', path, e);
    return new Response(JSON.stringify({ ok: false, error: 'server' }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }
}

