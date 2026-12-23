// MELBUS OS — проверка обновления базы: старая база (заведена seed.mjs на коде ПРОШЛОЙ версии) открыта новым кодом.
// Старые данные должны быть на месте, новые адреса — отвечать. Как получить старую базу — docs/crm/API.md → «Обновление старой базы».
// Запуск: node tools/os/upgrade-check.mjs [http://localhost:8788]   (владелец из seed.mjs: 500100200 / password123)
const B = process.argv[2] || process.env.BASE || 'http://localhost:8788';
let cookie = '', fails = 0, total = 0;
const ok = (cond, msg, extra) => { total++; console.log(cond ? '  ✓' : '  ✗', msg, cond ? '' : JSON.stringify(extra ?? '').slice(0, 300)); if (!cond) fails++; };
async function api(method, path, body) {
  const r = await fetch(`${B}/api/os/${path}`, { method, headers: { 'content-type': 'application/json', 'x-mos': '1', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.getSetCookie?.() || []; if (sc.length) cookie = sc[0].split(';')[0];
  const t = await r.text(); try { return { s: r.status, d: JSON.parse(t) }; } catch { return { s: r.status, d: t }; }
}
let r = await api('POST', 'auth/login', { phone: '500100200', secret: 'password123' });
ok(r.d.ok, 'старый владелец входит старым паролем', r);

console.log('Старые данные (seed.mjs этапа 1: 6 сотрудников, 2 буса, 6 заявок, 3 заказа)');
r = await api('GET', 'crm/staff'); ok(r.d.staff?.length === 6 && r.d.staff.every((s) => s.has_secret) && r.d.staff.every((s) => 'day_open' in s && 'tg' in s), 'сотрудники на месте, новые поля есть', r.d.staff?.length);
r = await api('GET', 'crm/vans'); ok(r.d.vans?.length === 2 && r.d.vans.every((v) => v.insp_until === null && Array.isArray(v.due)), 'бусы на месте, сроки пустые', r.d.vans);
r = await api('GET', 'crm/leads'); ok(r.d.leads?.length === 6 && r.d.leads.every((l) => l.next_at === null), 'заявки на месте', r.d.leads?.length);
r = await api('GET', 'crm/jobs'); const jobs = r.d.jobs || [];
ok(jobs.length === 3, 'заказы на месте', jobs.length);
const first = jobs.find((j) => j.status === 'in_progress') || jobs[0];
r = await api('GET', `crm/jobs/${first.id}`); const j = r.d.job;
ok(j && j.items.length === 5 && j.boxes.length === 12 && j.photos.length === 4 && j.paid === 78000 && j.stages.length === 10 && j.events.length > 20, 'карточка заказа: вещи, коробки, фото, оплата, шаги, журнал', { i: j?.items?.length, b: j?.boxes?.length, p: j?.photos?.length, paid: j?.paid });
ok(j.deposit_paid === 78000 && j.client_tg === false && j.from.client_note === null && j.boxes[0].unpacked_at === null && j.pf && 'profit' in j.pf, 'в карточке появились поля этапа 2', j?.pf);
r = await fetch(`${B}/api/os/media/${j.photos[0].id}?thumb=1`, { headers: { cookie } });
ok(r.status === 200, 'старые фото открываются', r.status);
r = await fetch(`${B}/api/os/t/${j.track_token}?lang=ru`).then((x) => x.json());
ok(r.ok && r.job.boxes.length === 12 && Array.isArray(r.job.claims) && r.job.tg === false, 'старая ссылка кабинета клиента работает', r.error);
r = await api('GET', 'crm/clients'); ok(r.d.clients?.length === 6, 'клиенты на месте', r.d.clients?.length);

console.log('Новые адреса на старой базе');
for (const p of ['crm/dash', 'crm/settings', 'crm/stock', 'crm/stock/moves', 'crm/finance', 'crm/expenses', 'crm/payroll', 'crm/reports', 'crm/reports/norms', 'crm/off', 'crm/incidents', 'crm/msgs', 'crm/tg', 'crm/schedule',
  `crm/jobs/${first.id}/materials`, 'app/cash', 'app/off', 'app/kit', 'app/hours', 'public', 'meta']) {
  r = await api('GET', p);
  ok(r.s === 200 && r.d.ok, `GET ${p}`, r);
}
r = await api('GET', 'crm/stock'); ok(r.d.items?.length === 18, 'склад: стандартный набор заведён', r.d.items?.length);
r = await api('PATCH', 'crm/settings', { capacity: { jobs_per_day: 2 } }); ok(r.d.ok, 'настройки сохраняются', r);
r = await api('PATCH', `crm/leads/${(await api('GET', 'crm/leads')).d.leads[0].id}`, { next_at: '2030-01-01', next_note: 'проверка' }); ok(r.d.ok, 'новые колонки заявок пишутся', r);
r = await api('PATCH', `crm/vans/${(await api('GET', 'crm/vans')).d.vans[0].id}`, { insp_until: '2030-01-01' }); ok(r.d.ok, 'новые колонки буса пишутся', r);
r = await api('POST', 'crm/tick', {}); ok(r.d.ok && Object.values(r.d.ran).every((n) => n >= 0), 'планировщик отрабатывает без ошибок', r.d);
console.log(fails ? `\nОШИБОК: ${fails} из ${total}` : `\nВСЁ ОК (${total})`);
process.exit(fails ? 1 : 0);
