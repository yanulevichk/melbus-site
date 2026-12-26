// Сквозная проверка MELBUS OS (docs/crm/API.md). Запуск: сервер на :8788 с ПУСТОЙ базой и TEAM_KEY=test-team-key-123 → node tools/os/e2e.mjs
const B = process.env.BASE || 'http://localhost:8788';
const jar = () => { const c = {}; return {
  h() { return Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '); },
  set(r) { for (const s of r.headers.getSetCookie?.() || []) { const [kv] = s.split(';'); const [k, v] = kv.split('='); c[k] = v; } },
}; };
const owner = jar(), crew = jar(), mover = jar();
let fails = 0;
const ok = (cond, msg, extra) => { console.log(cond ? '  ✓' : '  ✗', msg, cond ? '' : JSON.stringify(extra ?? '').slice(0, 400)); if (!cond) fails++; };
async function api(j, method, path, body, extraH = {}) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', 'x-mos': '1', ...(j ? { cookie: j.h() } : {}), ...extraH }, body: body === undefined ? undefined : (body instanceof Uint8Array ? body : JSON.stringify(body)) });
  j?.set(r);
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d };
}
const uuid = () => crypto.randomUUID();
/** события уходят пачками по 8; что сервер не успел обработать (в ответе more: true) — досылается следующим запросом, как это делает приложение */
async function syncAll(j, events) {
  const res = new Map(); let rest = [...events];
  for (let i = 0; i < 60 && rest.length; i++) {
    const r = await api(j, 'POST', '/api/os/app/sync', { events: rest.slice(0, 8) });
    const got = (r.d || r).results || [];
    if (!got.length) break;
    for (const x of got) res.set(x.id, x);
    rest = rest.filter((e) => !res.has(e.id));
  }
  return events.map((e) => res.get(e.id)).filter(Boolean);
}
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());

console.log('1. Первый вход владельца');
let r = await api(owner, 'POST', '/api/os/auth/setup', { key: 'wrong', name: 'X', phone: '500100200', password: 'password123' });
ok(r.s === 401, 'неверный ключ команды — отказ', r);
r = await api(owner, 'POST', '/api/os/auth/setup', { key: 'test-team-key-123', name: 'Эдгар', phone: '500100200', password: 'password123' });
ok(r.d.ok, 'владелец создан', r);
r = await api(owner, 'GET', '/api/os/me');
ok(r.d.me?.role === 'owner', 'вошёл владелец', r);
r = await api(null, 'POST', '/api/os/auth/setup', { key: 'test-team-key-123', name: 'Y', phone: '500100201', password: 'password123' });
ok(r.s === 409, 'повторная настройка запрещена', r);

console.log('2. Сотрудники и бус');
r = await api(owner, 'POST', '/api/os/crm/staff', { name: 'Андрей Бригадир', phone: '+48 600 111 222', role: 'lead', lang: 'ru' });
ok(r.d.ok && /^\d{4}$/.test(r.d.pin), 'бригадир + PIN', r); const leadId = r.d.id, leadPin = r.d.pin;
r = await api(owner, 'POST', '/api/os/crm/staff', { name: 'Максим', phone: '600111333', role: 'mover', lang: 'uk' });
ok(r.d.ok, 'грузчик', r); const moverId = r.d.id, moverPin = r.d.pin;
r = await api(owner, 'POST', '/api/os/crm/staff', { name: 'Дубль', phone: '600111333', role: 'mover' });
ok(r.s === 409, 'тот же телефон — отказ', r);
r = await api(owner, 'POST', '/api/os/crm/vans', { name: 'Бус 1', plate: 'wx 1234a' });
ok(r.d.ok, 'бус', r); const van = r.d.id;

console.log('3. Заявка с сайта → Пульт');
const move = { level: 3, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 4, lift: false },
  list: [{ id: 'bed', n: 1, sel: { bedS: 2, bedT: 0 } }, { id: 'ward', n: 1, sel: { wardW: 1, wardH: 0 } }, { id: 'sofa', n: 1 }], extras: { tvOn: 1 }, boxes: 20, unpack: true };
r = await api(null, 'POST', '/api/quote', { lang: 'ru', name: 'Анна Ковальская', phone: '512 345 678', date: today, comment: 'Кот в переноске', move, t: Date.now() - 60000 });
ok(r.d.ok && r.d.id, 'заявка принята (Telegram не настроен — всё равно ok, т.к. сохранена в базе)', r); const leadNo = r.d.id;
r = await api(owner, 'GET', '/api/os/crm/leads');
ok(r.d.leads?.some((l) => l.id === leadNo && l.estimate > 0), 'заявка в ленте с ценой', r);
r = await api(owner, 'GET', `/api/os/crm/leads/${leadNo}`);
ok(r.d.lead?.lines?.length > 3, 'карточка заявки со строками расчёта', r);

console.log('4. Оферта → клиент принимает → заказ');
r = await api(owner, 'POST', '/api/offer/create', { quoteId: leadNo, lang: 'ru', name: 'Анна Ковальская', phone: '512345678', date: today, window: '8:00–9:00', move });
ok(r.d.ok && r.d.url, 'оферта создана (вход по сессии Пульта)', r);
const u = new URL(r.d.url); const oid = u.searchParams.get('id'), sig = u.searchParams.get('s');
r = await api(null, 'GET', `/api/offer/get?id=${oid}&s=${sig}`);
ok(r.d.ok && r.d.offer.status === 'sent', 'клиент открыл оферту', r);
r = await api(null, 'POST', '/api/offer/accept', { id: oid, s: sig, agree: true });
ok(r.d.ok && r.d.track?.includes('/t/'), 'принята, есть ссылка на кабинет', r);
const token = r.d.track.split('#')[1];
r = await api(null, 'POST', '/api/offer/accept', { id: oid, s: sig, agree: true });
ok(r.d.ok, 'повторное «Принять» без дубля', r);
r = await api(owner, 'GET', `/api/os/crm/jobs?from=${today}&to=${today}`);
ok(r.d.jobs?.length === 1, 'один заказ на сегодня', r); const job = r.d.jobs[0].id;
r = await api(owner, 'GET', `/api/os/crm/leads/${leadNo}`);
ok(r.d.lead.status === 'won', 'заявка → «выиграна»', r.d.lead?.status);

console.log('5. Пульт: бригада, задаток');
r = await api(owner, 'PUT', `/api/os/crm/jobs/${job}/crew`, { crew: [{ staff_id: leadId, role: 'lead', van_id: van }, { staff_id: moverId, role: 'mover', van_id: van }] });
ok(r.d.ok, 'бригада назначена', r);
r = await api(owner, 'POST', `/api/os/crm/jobs/${job}/payments`, { kind: 'deposit', method: 'blik', amount: 78000 });
ok(r.d.ok, 'задаток 780 zł', r);
r = await api(owner, 'GET', `/api/os/crm/jobs/${job}`);
ok(r.d.job.status === 'confirmed' && r.d.job.items.length === 3 && r.d.job.stages.length === 10, 'заказ подтверждён, 3 вещи, 10 шагов', { st: r.d.job?.status, i: r.d.job?.items?.length, s: r.d.job?.stages?.length });
ok(r.d.job.changes.some((c) => c.included && c.extra_key === 'tvOn'), 'доп «повесить ТВ» из оферты — включён в цену', r.d.job.changes);

console.log('6. Приложение бригады');
r = await api(crew, 'POST', '/api/os/auth/login', { phone: '600111222', secret: '0000' });
ok(r.s === 401, 'неверный PIN — отказ', r);
r = await api(crew, 'POST', '/api/os/auth/login', { phone: '+48600111222', secret: leadPin });
ok(r.d.ok, 'бригадир вошёл по PIN', r);
r = await api(crew, 'GET', '/api/os/app/jobs');
ok(r.d.jobs?.length === 1 && r.d.jobs[0].my_role === 'lead', 'видит свой заказ', r);
r = await api(crew, 'GET', `/api/os/app/job/${job}?lang=pl`);
ok(r.d.job?.items?.[0]?.name === 'Łóżko', 'карточка на польском', r.d.job?.items?.[0]);
r = await api(crew, 'GET', '/api/os/crm/dash');
ok(r.s === 403, 'бригадиру Пульт закрыт', r);

// фото (минимальный webp 1×1)
const webp = Uint8Array.from(atob('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='), (c) => c.charCodeAt(0));
const sigPhoto = uuid(), boxPhoto = uuid();
r = await api(crew, 'PUT', `/api/os/app/photo/${boxPhoto}?job=${job}&stage=4&kind=box&box=MB-ABCDE&at=${new Date().toISOString()}`, webp, { 'content-type': 'image/webp' });
ok(r.d.ok && r.d.sha256, 'фото коробки загружено', r);
r = await api(crew, 'PUT', `/api/os/app/photo/${boxPhoto}?job=${job}&thumb=1`, webp, { 'content-type': 'image/webp' });
ok(r.d.ok && r.d.thumb, 'превью загружено', r);
r = await api(crew, 'PUT', `/api/os/app/photo/${sigPhoto}?job=${job}&stage=9&kind=signature`, webp, { 'content-type': 'image/webp' });
ok(r.d.ok, 'подпись загружена', r);

const cid = uuid();
const E = (type, p = {}, jobId = job) => ({ id: uuid(), type, job: jobId, at: new Date().toISOString(), lat: 52.2, lng: 21.0, acc: 15, p });
const events = [
  E('day_start', { consent: true }, null), E('stage_start', { stage: 1 }), E('stage_done', { stage: 1, checklist: [0, 1, 2] }),
  E('stage_start', { stage: 4 }),
  E('box_pack', { code: 'MB-ABCDE', room: 'kitchen', contents: 'Тарелки', fragile: true }),
  E('box_pack', { code: 'MB-FGHJK', room: 'kitchen', contents: 'Кастрюли' }),
  E('box_pack', { code: 'MB-LMNPQ', room: 'bed', first_night: true }),
  E('item_step', { item: 'nope', step: 1 }),
  E('stage_done', { stage: 4 }), E('stage_start', { stage: 5 }),
  E('box_load', { code: 'MB-ABCDE', van }), E('box_load', { code: 'MB-FGHJK', van }),
  E('box_load', { code: 'MB-ZZZZZ' }),
  E('change_propose', { cid, extra: 'holes', qty: 3 }),
  E('change_sign', { cid, approve: true, signature: sigPhoto, name: 'Анна' }),
  E('payment', { method: 'card', amount: 100000 }),
  E('handover', { rating: 5, signature: sigPhoto, name: 'Анна', note: 'Спасибо!' }),
  E('day_end', {}, null),
];
const res = await syncAll(crew, events);
ok(res.length === events.length, 'все события обработаны', res);
ok(res.filter((x) => !x.ok).map((x) => x.error).join(',') === 'item,box_not_packed', 'ошибки только у плохих событий (вещь, чужая коробка)', res.filter((x) => !x.ok));
r = await api(crew, 'POST', '/api/os/app/sync', { events: events.slice(0, 3) });
ok(r.d.results.every((x) => x.dup), 'повтор той же очереди — пропущен', r);

r = await api(mover, 'POST', '/api/os/auth/login', { phone: '600111333', secret: moverPin });
ok(r.d.ok, 'грузчик вошёл', r);
r = await api(mover, 'POST', '/api/os/app/sync', { events: [E('payment', { method: 'cash', amount: 100 })] });
ok(r.d.results[0].error === 'role', 'грузчик не принимает оплату', r);

console.log('7. Клиент: кабинет и QR');
r = await api(null, 'GET', `/api/os/t/${token}?lang=en`);
const t = r.d.job;
ok(t && t.status === 'done' && t.boxes.length === 3, 'кабинет: готово, 3 коробки', { st: t?.status, b: t?.boxes?.length });
ok(t.changes.length === 1 && t.changes[0].status === 'approved' && t.extras_total === 18000, 'доп. работа 3×60 zł подписана', t.changes);
ok(t.photos.length === 1 && !JSON.stringify(t).includes('600111222'), 'клиент видит фото коробки, не видит телефоны бригады', t.photos);
r = await fetch(`${B}/api/os/media/${boxPhoto}?thumb=1&k=${token}`);
ok(r.status === 200 && r.headers.get('content-type') === 'image/webp', 'фото по токену клиента', r.status);
r = await fetch(`${B}/api/os/media/${sigPhoto}?k=${token}`);
ok(r.status === 404, 'подпись клиенту не отдаём', r.status);
r = await fetch(`${B}/api/os/media/${boxPhoto}`);
ok(r.status === 404, 'без токена фото не отдаём', r.status);
r = await api(null, 'GET', `/api/os/b/MB-ABCDE?k=${token}&lang=ru`);
ok(r.d.box?.mine && r.d.box.contents === 'Тарелки' && r.d.box.photos.length === 1, 'свой QR: содержимое и фото', r);
r = await api(null, 'GET', `/api/os/b/MB-ABCDE`);
ok(r.d.box?.known && !r.d.box.contents && !('room' in r.d.box) && !('num' in r.d.box) && !('status' in r.d.box), 'чужой QR: только «Коробка MELBUS» (без комнаты, номера и статуса)', r);

console.log('8. Пульт: заказ, отчёты, часы');
r = await api(owner, 'GET', `/api/os/crm/jobs/${job}`);
ok(r.d.job.paid === 178000 && r.d.job.events.length > 10 && r.d.job.pf, 'оплачено 780+1000, журнал, план/факт', { paid: r.d.job?.paid, ev: r.d.job?.events?.length, pf: r.d.job?.pf });
r = await api(owner, 'GET', '/api/os/crm/dash');
ok(r.d.ok && r.d.jobs.length === 1, 'экран «Сегодня»', r);
r = await api(owner, 'GET', '/api/os/crm/reports');
ok(r.d.ok && r.d.totals.n === 1, 'отчёт за месяц', r.d.totals);
r = await api(owner, 'GET', '/api/os/crm/staff');
ok(r.d.staff.length === 3, 'сотрудники', r);
r = await api(owner, 'POST', '/api/os/crm/labels', { count: 12 });
ok(r.d.codes?.length === 12 && r.d.codes.every((c) => /^MB-[A-HJ-NP-Z2-9]{5}$/.test(c)), '12 кодов для наклеек', r);
r = await api(owner, 'GET', '/api/os/crm/schedule');
ok(r.d.ok && r.d.jobs.length === 1 && r.d.staff.length === 2, 'расписание', r);
r = await api(owner, 'POST', `/api/os/crm/staff/${leadId}/secret`, {});
ok(/^\d{4}$/.test(r.d.pin), 'новый PIN бригадиру', r);
r = await api(crew, 'GET', '/api/os/app/jobs');
ok(r.s === 401, 'старая сессия бригадира закрыта', r);

console.log('9. Защита');
r = await fetch(`${B}/api/os/crm/leads`, { method: 'POST', headers: { cookie: owner.h(), 'content-type': 'application/json' }, body: '{}' });
ok(r.status === 403, 'без x-mos — отказ (CSRF)', r.status);
for (let i = 0; i < 6; i++) r = await api(null, 'POST', '/api/os/auth/login', { phone: '600111333', secret: '9999' });
ok(r.s === 429, 'после 5 ошибок PIN — пауза', r);
console.log(fails ? `\nОШИБОК: ${fails}` : '\nВСЁ ОК');
process.exit(fails ? 1 : 0);
