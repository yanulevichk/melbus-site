// Сквозная проверка MELBUS OS, ЭТАП 2 (docs/crm/API.md → «Этап 2»): настройки, Telegram, планировщик, склад, деньги, клиенты,
// выходные, бусы, рекламации, протокол, новые адреса приложения бригады и кабинета клиента, права владельца / менеджера.
// Сервер должен быть запущен с привязками TELEGRAM_BOT_TOKEN=123:TEST, TELEGRAM_API=http://localhost:8799, OS_TEST=1, TEAM_KEY=test-team-key-123
// (команда — в docs/crm/API.md). База — пустая ИЛИ после tools/os/e2e.mjs (владелец 500100200 / password123).
// Запуск: node tools/os/e2e2.mjs [http://localhost:8788]. Поддельный Telegram (tools/os/fake-tg.mjs) поднимается сам, если ещё не запущен.
// Можно запускать повторно на той же базе: телефоны, чаты и даты каждый раз новые.
import { start } from './fake-tg.mjs';

const B = process.argv[2] || process.env.BASE || 'http://localhost:8788';
const TG = process.env.TG || 'http://localhost:8799';
try { await start(Number(new URL(TG).port)); } catch { /* уже запущен отдельно */ }

const jar = () => { const c = {}; return {
  h() { return Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '); },
  set(r) { for (const s of r.headers.getSetCookie?.() || []) { const [kv] = s.split(';'); const i = kv.indexOf('='); c[kv.slice(0, i)] = kv.slice(i + 1); } },
}; };
let fails = 0, total = 0;
const ok = (cond, msg, extra) => { total++; console.log(cond ? '  ✓' : '  ✗', msg, cond ? '' : JSON.stringify(extra ?? '').slice(0, 500)); if (!cond) fails++; };
async function api(j, method, path, body, extraH = {}) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', 'x-mos': '1', ...(j ? { cookie: j.h() } : {}), ...extraH }, body: body === undefined ? undefined : (body instanceof Uint8Array ? body : JSON.stringify(body)) });
  j?.set(r);
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d, h: r.headers };
}
const os = (j, method, path, body, h) => api(j, method, `/api/os/${path}`, body, h);
const uuid = () => crypto.randomUUID();
/** события уходят пачками по 8; что сервер не успел обработать (в ответе more: true) — досылается следующим запросом, как это делает приложение */
async function syncEv(j, events) {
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (n, from = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(from.getTime() + n * 864e5));
const dmy = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const today = day(0);
const R = String(Math.floor(Math.random() * 9e6) + 1e6);             // 7 цифр — свои на каждый запуск
const ph = (a, i) => `${a}${i}${R}`;                                   // телефон: 9 цифр
const GROUP = Number(`-100${R}`), CH = { lead: Number(`71${R}`), driver: Number(`72${R}`), clientA: Number(`81${R}`), clientT: Number(`82${R}`) };

/* поддельный Telegram */
const tg = async (path, body) => (await fetch(TG + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const calls = () => tg('/_calls');
const sent = (list, chat, part) => list.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat) && (!part || String(c.body.text).includes(part)));
/** сообщения уходят после ответа сервера (waitUntil) — ждём до 4 с */
async function waitSent(chat, part, n = 1) { for (let i = 0; i < 40; i++) { const l = sent(await calls(), chat, part); if (l.length >= n) return l; await sleep(100); } return sent(await calls(), chat, part); }
const update = (u, secret) => tg(`/_update${secret === undefined ? '' : `?secret=${secret}`}`, u);
const priv = (chat, text, lang = 'ru') => update({ update_id: Date.now(), message: { message_id: 1, chat: { id: chat, type: 'private' }, from: { id: chat, language_code: lang, first_name: 'T' }, text } });
const webp = Uint8Array.from(atob('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='), (c) => c.charCodeAt(0));

const owner = jar(), manager = jar(), lead = jar(), mover = jar(), driver = jar();
let r;

console.log('0. Вход владельца');
r = await os(owner, 'GET', 'me');
if (r.d.setup) r = await os(owner, 'POST', 'auth/setup', { key: 'test-team-key-123', name: 'Эдгар', phone: '500100200', password: 'password123' });
else r = await os(owner, 'POST', 'auth/login', { phone: '500100200', secret: 'password123' });
if (!r.d.ok) { console.log('Нужна пустая база или база после tools/os/e2e.mjs (владелец 500100200 / password123).', r); process.exit(1); }
r = await os(owner, 'GET', 'me');
ok(r.d.me?.role === 'owner' && !('cost_hour' in r.d.me) && r.d.me.tg === false, 'me: владелец, без ставки, tg: false', r.d.me);
await os(owner, 'GET', 'crm/dash'); await sleep(1500);
r = await os(owner, 'GET', 'crm/settings');
ok(r.d.ok && r.d.last_tick && Date.now() - Date.parse(r.d.last_tick) < 15 * 60e3, 'ленивый планировщик сам отметил запуск (last_tick) после запросов с входом', r.d.last_tick);
ok(r.d.settings.rates.staff_cost_hour > 0 && r.d.settings.rates.fuel_km > 0 && r.d.settings.pay.deposit_pct > 0 && r.d.tg_token === true, 'настройки: значения по умолчанию, токен бота задан', r.d.settings?.rates);

/* ═══════════ 14. Бюджет обращений к базе ═══════════
 * Cloudflare (бесплатный тариф) даёт 50 обращений к базе на запрос. Сервер в проверке (OS_TEST=1) отдаёт счётчик в заголовке x-db-q
 * (каждая команда пакета считается отдельно; отложенные сообщения Telegram входят). Строим «большую» базу — 20 сотрудников,
 * 30 завершённых заказов, 200+ оплат, заказ на 60 коробок / 30 вещей / 40 фото / 10 доп. работ / 8 оплат, очередь напоминаний —
 * и проверяем, что ни один запрос не тратит больше 45. Отдельно: только этот раздел — ONLY=budget node tools/os/e2e2.mjs
 */
async function budget() {
  console.log('14. Бюджет обращений к базе (не больше 45 на запрос)');
  const MAX = 45, T = new Map();
  const note = (name, res) => { const v = (res.h || res.headers).get('x-db-q'); const n = v === null ? NaN : Number(v); T.set(name, Math.max(T.get(name) ?? 0, Number.isNaN(n) ? 999 : n)); return res; };
  const G = async (j, name, path) => note(name, await os(j, 'GET', path));
  const F = async (j, name, path, h = {}) => note(name, await fetch(B + path, { headers: { ...(j ? { cookie: j.h() } : {}), ...h } }));
  const p2 = (i) => String(i).padStart(2, '0'), R6 = R.slice(0, 6);
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = () => `MB-${Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('')}`;
  const E = (type, p = {}, job = null, at = new Date().toISOString()) => ({ id: uuid(), type, job, at, p });
  /** отправить события пачками по 8; необработанное (ответ с more) уходит следующим запросом — как это делает приложение */
  const syncAll = async (j, name, events, chunk = 8) => {
    let rest = [...events], bad = [];
    for (let i = 0; i < 80 && rest.length; i++) {
      const part = rest.slice(0, chunk);
      const r = note(name, await os(j, 'POST', 'app/sync', { events: part }));
      const got = new Map((r.d.results || []).map((x) => [x.id, x]));
      if (!got.size) { bad.push(r.d); break; }
      bad.push(...[...got.values()].filter((x) => !x.ok && !x.dup));
      rest = rest.filter((e) => !got.has(e.id));
    }
    return { left: rest.length, bad };
  };

  // --- Telegram подключён, группа выбрана (в отдельном запуске этого ещё нет)
  const GR = Number(`-200${R}`);
  await os(owner, 'POST', 'crm/tg/connect', {});
  await update({ update_id: 5, my_chat_member: { chat: { id: GR, type: 'supergroup', title: `Бюджет ${R}` }, new_chat_member: { status: 'member' } } });
  for (let i = 0; i < 30 && !(await os(owner, 'GET', 'crm/tg')).d.groups?.some((g) => g.id === String(GR)); i++) await sleep(100);
  await os(owner, 'POST', 'crm/tg/group', { chat_id: String(GR) });
  note('PATCH crm/settings (6 ключей)', await os(owner, 'PATCH', 'crm/settings', { company: { name: 'MELBUS', phone: '500 000 001' }, pay: { blik_phone: '500000002' }, review_url: 'https://g.page/r/test/review',
    rates: { staff_cost_hour: 4000 }, capacity: { jobs_per_day: 3 }, stock_norms: { paper: { box: 0.2 } } }));

  // --- 20 сотрудников (бригадир и трое грузчиков — с Telegram), 2 буса
  const staff = [];
  for (let i = 0; i < 20; i++) staff.push((await os(owner, 'POST', 'crm/staff', { name: `Бюджет ${i} ${R6}`, phone: `7${p2(i)}${R6}`, role: i ? 'mover' : 'lead', secret: '1234', lang: ['ru', 'uk', 'pl', 'en'][i % 4] })).d.id);
  const bl = jar();
  note('POST auth/login', await os(bl, 'POST', 'auth/login', { phone: `700${R6}`, secret: '1234' }));
  for (let i = 0; i < 4; i++) {
    const j = i ? jar() : bl;
    if (i) await os(j, 'POST', 'auth/login', { phone: `7${p2(i)}${R6}`, secret: '1234' });
    const u = note('POST app/tg/link', await os(j, 'POST', 'app/tg/link', {}));
    await priv(Number(`9${i}${R}`), `/start ${/start=(s_\w+)/.exec(u.d.url || '')?.[1]}`);
  }
  for (let i = 0; i < 40 && (await os(owner, 'GET', 'crm/tg')).d.staff_linked < 4; i++) await sleep(100);
  const crew4 = [0, 1, 2, 3].map((i) => ({ staff_id: staff[i], role: i ? 'mover' : 'lead' }));
  const v1 = (await os(owner, 'POST', 'crm/vans', { name: `Б1 ${R6}`, plate: `WB ${R6}` })).d.id;
  const withVan = (c) => c.map((x) => ({ ...x, van_id: v1 }));
  const small = { level: 2, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 1, lift: false }, list: [{ id: 'sofa', n: 1 }, { id: 'bed', n: 1 }], boxes: 5 };

  // --- 30 завершённых заказов за сегодня: бригада, шаги, коробки, 7 оплат на заказ (210 оплат)
  const done = [];
  for (let i = 0; i < 30; i++) {
    const id = (await os(owner, 'POST', 'crm/jobs', { client: { name: `Клиент ${i} ${R6}`, phone: `4${p2(i)}${R6}`, lang: 'pl' }, level: 2, date: today, window: `${8 + (i % 8)}:00–${9 + (i % 8)}:00`, price: 90000 + i * 1000, deposit: 20000, move: small })).d.id;
    done.push(id);
    await os(owner, 'PUT', `crm/jobs/${id}/crew`, { crew: withVan([crew4[0], { staff_id: staff[4 + (i % 16)], role: 'mover' }]) });
    for (const [kind, method, amount] of [['deposit', 'blik', 20000], ['final', 'card', 30000], ['final', 'transfer', 10000], ['extra', 'blik', 5000], ['final', 'card', 5000], ['extra', 'card', 2000]])
      await os(owner, 'POST', `crm/jobs/${id}/payments`, { kind, method, amount });
    const t0 = Date.now() - 5 * 3.6e6;
    await syncAll(bl, 'POST app/sync (до 8 событий)', [E('stage_start', { stage: 1 }, id, new Date(t0).toISOString()), E('stage_done', { stage: 1 }, id, new Date(t0 + 6e5).toISOString()),
      E('box_pack', { code: code(), room: 'kitchen' }, id), E('box_pack', { code: code(), room: 'bed' }, id), E('payment', { method: 'cash', amount: 18000 }, id),
      E('handover', { name: 'K', rating: 4 + (i % 2) }, id, new Date(t0 + 4 * 3.6e6).toISOString())]);
  }
  let r = await os(owner, 'GET', `crm/jobs?from=${today}&to=${today}&status=done`);
  ok(done.every((id) => r.d.jobs.some((j) => j.id === id)), 'большая база: 30 завершённых заказов с оплатами', r.d.jobs?.length);

  // --- большой заказ: 30 вещей, 60 коробок, 40 фото, 10 доп. работ, 8 оплат; клиент и бригада с Telegram
  const bigMove = { level: 3, from: { place: 'Warszawa, Wola', floor: 4, lift: false }, to: { place: 'Piaseczno', floor: 0, lift: false, house: 2 },
    list: Array.from({ length: 30 }, (_, i) => ({ id: ['bed', 'ward', 'sofa', 'fridge', 'tv', 'washer'][i % 6], n: 1 })), boxes: 60, extras: { tvOn: 1, holes: 2 }, unpack: true };
  r = note('POST crm/jobs (30 вещей)', await os(owner, 'POST', 'crm/jobs', { client: { name: `Большой ${R6}`, phone: `499${R6}`, lang: 'uk' }, level: 3, date: today, window: '7:00–8:00', price: 890000, deposit: 180000, move: bigMove }));
  const L = r.d.id;
  r = note('PUT crm/jobs/<id>/crew (4 человека с Telegram)', await os(owner, 'PUT', `crm/jobs/${L}/crew`, { crew: withVan(crew4) }));
  const big = (await os(owner, 'GET', `crm/jobs/${L}`)).d.job, tokL = big.track_token;
  ok(big.items.length === 30 && big.crew.length === 4, 'большой заказ создан: 30 вещей, бригада из 4', { i: big.items?.length });
  await os(null, 'POST', `t/${tokL}/tg`, {}).then((x) => priv(Number(`98${R}`), `/start ${/start=(c_\w+)/.exec(x.d.url || '')?.[1]}`));
  for (let i = 0; i < 40 && !(await os(null, 'GET', `t/${tokL}`)).d.job.tg; i++) await sleep(100);
  note('POST crm/jobs/<id>/payments (задаток → «подтверждён» клиенту)', await os(owner, 'POST', `crm/jobs/${L}/payments`, { kind: 'deposit', method: 'blik', amount: 180000 }));
  for (let i = 0; i < 7; i++) await os(owner, 'POST', `crm/jobs/${L}/payments`, { kind: i < 5 ? 'final' : 'extra', method: ['card', 'blik', 'transfer'][i % 3], amount: 10000 });
  const chg = [];
  for (let i = 0; i < 10; i++) chg.push(note('POST crm/jobs/<id>/changes', await os(owner, 'POST', `crm/jobs/${L}/changes`, { title: `Доп. работа ${i}`, price: 5000, phone_ok: i < 9 })).d.id);
  const boxes = Array.from({ length: 60 }, code), rooms = ['kitchen', 'bed', 'living', 'kids', 'bath', 'office', 'hall', 'other'];
  // обычная пачка из 8 событий начала дня: отметка времени, проверка буса, шаги (группе и клиенту уходят сообщения), первые коробки
  let s8 = await syncAll(bl, 'POST app/sync (до 8 событий)', [E('day_start', { consent: true }), E('van_check', { van: v1, odo: 150000, fuel: 3, ok: [0, 1, 2], missing: [4] }), E('stage_start', { stage: 1 }, L), E('stage_done', { stage: 1 }, L),
    E('stage_start', { stage: 2 }, L), E('stage_done', { stage: 2 }, L), E('box_pack', { code: boxes[0], room: rooms[0], contents: 'Посуда' }, L), E('change_propose', { cid: uuid(), title: 'Снять люстру', price: 8000 }, L)]);
  ok(!s8.left && !s8.bad.length, 'пачка из 8 событий принята целиком', s8);
  // всё остальное бригада копила без сети: 59 коробок, погрузка, этапы вещей — одной очередью, сервер берёт сколько помещается
  const queue = [...boxes.slice(1).map((c, i) => E('box_pack', { code: c, room: rooms[i % 8], contents: `Коробка ${i}`, fragile: i % 7 === 0 }, L)), ...boxes.slice(0, 20).map((c) => E('box_load', { code: c, van: v1 }, L)),
    ...big.items.slice(0, 10).map((it) => E('item_step', { item: it.id, step: 2 }, L)), E('incident', { kind: 'delay', severity: 1, text: 'Пробка на Пулавской' }, L), E('materials', { items: [{ code: 'box_std', qty: 60 }, { code: 'tape', qty: 3 }] }, L)];
  r = note('POST app/sync (очередь из 91 события одним запросом)', await os(bl, 'POST', 'app/sync', { events: queue }));
  const first = r.d.results?.length || 0;
  ok(r.d.more === true && first > 0 && first < queue.length, 'длинная очередь: сервер обработал, сколько помещается, и сказал more', { first, more: r.d.more });
  s8 = await syncAll(bl, 'POST app/sync (до 8 событий)', queue);
  ok(!s8.left && !s8.bad.length, 'очередь дослана пачками по 8 — всё принято, повторы не мешают', s8);
  r = note('POST app/sync (повтор уже принятых 8 событий)', await os(bl, 'POST', 'app/sync', { events: queue.slice(0, 8) }));
  ok(r.d.results?.length === 8 && r.d.results.every((x) => x.dup), 'повтор принятых событий — дёшево и без дублей', r.d.results);
  const photos = Array.from({ length: 40 }, uuid);
  for (const [i, id] of photos.entries()) note('PUT app/photo/<uuid>', await os(bl, 'PUT', `app/photo/${id}?job=${L}&stage=4&kind=${i % 2 ? 'box' : 'before'}${i % 2 ? `&box=${boxes[i]}` : ''}`, webp, { 'content-type': 'image/webp' }));
  await os(null, 'POST', `t/${tokL}/note`, { from: 'Домофон 7' });
  note('POST t/<token>/message', await os(null, 'POST', `t/${tokL}/message`, { text: 'Когда приедете?' }));
  const cph = uuid();
  note('PUT t/<token>/photo/<uuid>', await os(null, 'PUT', `t/${tokL}/photo/${cph}`, webp, { 'content-type': 'image/webp' }));
  note('POST t/<token>/claim', await os(null, 'POST', `t/${tokL}/claim`, { text: 'Поцарапали дверь в подъезде', photos: [cph] }));
  r = await os(owner, 'GET', `crm/jobs/${L}`);
  ok(r.d.job.boxes.length === 60 && r.d.job.photos.length === 41 && r.d.job.changes.filter((c) => !c.included).length === 11 && r.d.job.payments.length === 8, 'большой заказ: 60 коробок, 41 фото, 11 доп. работ, 8 оплат', { b: r.d.job.boxes?.length, p: r.d.job.photos?.length, c: r.d.job.changes?.length, pay: r.d.job.payments?.length });

  // --- прочие данные: заявки с напоминанием, оферта на 30 вещей, расходы, склад, выходные
  for (let i = 0; i < 6; i++) await os(owner, 'POST', 'crm/leads', { name: `Лид ${i} ${R6}`, phone: `48${i}${R6}`, next_at: today, next_note: 'перезвонить' });
  r = note('POST /api/quote (заявка с сайта, 30 вещей)', await api(null, 'POST', '/api/quote', { lang: 'pl', name: `Site ${R6}`, phone: `489${R6}`, date: day(3), move: bigMove, t: Date.now() - 60000 }));
  const q1 = r.d.id;
  r = note('POST /api/offer/create', await api(owner, 'POST', '/api/offer/create', { quoteId: q1, lang: 'pl', name: `Site ${R6}`, phone: `489${R6}`, date: day(3), window: '8:00–9:00', move: bigMove }));
  const ou = new URL(r.d.url), oid = ou.searchParams.get('id'), osig = ou.searchParams.get('s');
  note('GET /api/offer/get', await api(null, 'GET', `/api/offer/get?id=${oid}&s=${osig}`));
  r = note('POST /api/offer/accept (заказ на 30 вещей)', await api(null, 'POST', '/api/offer/accept', { id: oid, s: osig, agree: true }));
  ok(r.d.ok && r.d.track, 'оферта на 30 вещей принята → заказ', r.d);
  for (let i = 0; i < 10; i++) await os(owner, 'POST', 'crm/expenses', { cat: ['fuel', 'ads', 'repair', 'other'][i % 4], amount: 5000 + i * 100, date: today, ...(i % 3 ? {} : { job_id: done[i] }) });
  const st = Object.fromEntries((await os(owner, 'GET', 'crm/stock')).d.items.filter((x) => x.code).map((x) => [x.code, x.id]));
  const consum = ['box_std', 'box_book', 'box_ward', 'tape', 'stretch', 'bubble', 'paper', 'cover_mattress', 'cover_sofa', 'labels', 'shoe_covers', 'gloves'];
  for (const c of consum) r = note('POST crm/stock/<id>/move', await os(owner, 'POST', `crm/stock/${st[c]}/move`, { delta: 500, reason: 'in' }));
  note('PATCH crm/stock/<id>', await os(owner, 'PATCH', `crm/stock/${st.gloves}`, { min_qty: 5, price: 700 }));
  for (let i = 4; i < 8; i++) await os(owner, 'POST', `crm/staff/${staff[i]}/off`, { from: day(i), to: day(i + 1), kind: 'vacation' });
  note('POST crm/jobs/<id>/materials (12 позиций)', await os(owner, 'POST', `crm/jobs/${L}/materials`, { items: consum.map((c, i) => ({ item_id: st[c], qty: i + 1 })) }));
  note('POST crm/labels (500 наклеек)', await os(owner, 'POST', 'crm/labels', { count: 500 }));
  note('PATCH crm/jobs/<id> (перенос — сообщения бригаде)', await os(owner, 'PATCH', `crm/jobs/${L}`, { window: '7:30–8:00' }));
  const lead0 = (await os(owner, 'GET', 'crm/leads?due=1')).d.leads[0].id, clientId = big.client.id;

  // --- все чтения Пульта, приложения и кабинета на этой базе (сначала запускаем планировщик — чтобы «ленивый» не попал в замеры)
  await os(owner, 'POST', 'crm/tick', {});
  for (const [name, path] of [['GET me', 'me'], ['GET meta', 'meta'], ['GET public', 'public'], ['GET crm/dash', 'crm/dash'], ['GET crm/leads', 'crm/leads'], ['GET crm/leads?due=1', 'crm/leads?due=1'], ['GET crm/leads/<id>', `crm/leads/${lead0}`],
    ['GET crm/offers', 'crm/offers'], ['GET crm/jobs', 'crm/jobs'], ['GET crm/jobs/<id> (большой)', `crm/jobs/${L}`], ['GET crm/jobs/<id>/materials', `crm/jobs/${L}/materials`], ['GET crm/staff', 'crm/staff'], ['GET crm/vans', 'crm/vans'],
    ['GET crm/boxes', 'crm/boxes'], ['GET crm/boxes?job=', `crm/boxes?job=${L}`], ['GET crm/schedule', `crm/schedule?from=${day(-3)}&to=${day(3)}`], ['GET crm/reports (30 заказов)', 'crm/reports'], ['GET crm/reports/norms', 'crm/reports/norms'],
    ['GET crm/settings', 'crm/settings'], ['GET crm/tg', 'crm/tg'], ['GET crm/stock', 'crm/stock'], ['GET crm/stock/moves', 'crm/stock/moves'], ['GET crm/finance (210+ оплат)', 'crm/finance'], ['GET crm/expenses', 'crm/expenses'],
    ['GET crm/payroll (20 сотрудников)', 'crm/payroll'], ['GET crm/msg', `crm/msg?job=${L}&tpl=confirm`], ['GET crm/clients', 'crm/clients'], ['GET crm/clients/<id>', `crm/clients/${clientId}`], ['GET crm/msgs', 'crm/msgs?open=1'],
    ['GET crm/incidents', 'crm/incidents'], ['GET crm/off', 'crm/off'], ['GET crm/staff/<id>/off', `crm/staff/${staff[4]}/off`]]) await G(owner, name, path);
  for (const f of ['payments', 'payroll', 'jobs', 'leads', 'expenses']) await F(owner, `GET crm/export/${f}.csv`, `/api/os/crm/export/${f}.csv`);
  for (const [name, path] of [['GET me', 'me'], ['GET app/jobs', 'app/jobs'], ['GET app/job/<id> (большой)', `app/job/${L}?lang=pl`], ['GET app/hours', 'app/hours'], ['GET app/cash', 'app/cash'], ['GET app/off', 'app/off'], ['GET app/kit', 'app/kit']]) await G(bl, name, path);
  await G(null, 'GET t/<token> (большой)', `t/${tokL}?lang=uk`);
  await G(null, 'GET b/<code>', `b/${boxes[1]}?k=${tokL}`);
  await F(null, 'GET media/<uuid>', `/api/os/media/${photos[1]}?k=${tokL}`);
  await F(bl, 'GET media/<uuid>', `/api/os/media/${photos[0]}`);
  note('POST t/<token>/box/<code>/unpack', await os(null, 'POST', `t/${tokL}/box/${boxes[0]}/unpack`, {}));
  // приёмка большого заказа → протокол
  s8 = await syncAll(bl, 'POST app/sync (до 8 событий)', [E('change_done', { cid: chg[0] }, L), E('payment', { method: 'cash', amount: 40000 }, L), E('handover', { name: 'Клієнт', rating: 5, note: 'Все добре' }, L), E('day_end', {})]);
  await G(null, 'GET t/<token>/protocol (большой)', `t/${tokL}/protocol?lang=uk`);
  await G(owner, 'GET crm/jobs/<id>/protocol', `crm/jobs/${L}/protocol`);
  await G(null, 'GET t/<token> (большой)', `t/${tokL}?lang=uk`);
  await G(owner, 'GET crm/reports (30 заказов)', 'crm/reports');
  note('POST crm/cash/handover', await os(owner, 'POST', 'crm/cash/handover', { staff_id: staff[0], amount: 10000 }));
  note('POST t/<token>/rate', await os(null, 'POST', `t/${tokL}/rate`, { rating: 5 }));

  // --- планировщик: на «лёгком» запросе и с очередью из 24 напоминаний (6 заказов × 4 человека с Telegram) + сводка
  await F(bl, 'GET me + планировщик на том же запросе', '/api/os/me', { 'x-test-tick': '1' });
  await F(owner, 'GET crm/dash + планировщик на том же запросе', '/api/os/crm/dash', { 'x-test-tick': '1' });
  const D = day(3000 + Math.floor(Math.random() * 3000)), D1 = day(1, new Date(`${D}T12:00:00Z`));
  for (let i = 0; i < 6; i++) {
    const id = (await os(owner, 'POST', 'crm/jobs', { client: { name: `Завтра ${i} ${R6}`, phone: `47${i}${R6}`, lang: 'pl' }, level: 2, date: D1, window: `${8 + i}:00–${9 + i}:00`, price: 80000, move: small })).d.id;
    await os(owner, 'PUT', `crm/jobs/${id}/crew`, { crew: crew4 });
  }
  let sentN = 0, runs = 0, summary = 0;
  for (; runs < 12; runs++) {
    r = note('POST crm/tick (очередь: 24 напоминания и сводка)', await os(owner, 'POST', 'crm/tick', { now: `${D}T18:30:00Z` }));
    sentN += Math.max(0, r.d.ran?.remind || 0); summary += Math.max(0, r.d.ran?.summary || 0);
    if (runs && !r.d.ran?.remind && summary) break;
  }
  ok(sentN === 24 && summary === 1, `планировщик разослал все 24 напоминания и сводку за ${runs + 1} запуск(а), ни одного дважды`, { sentN, summary, runs });

  // --- «забыть клиента» с тремя заказами
  const fc = { name: `Забыть ${R6}`, phone: `46${R}`.slice(0, 9), lang: 'ru' };
  for (let i = 0; i < 3; i++) await os(owner, 'POST', 'crm/jobs', { client: fc, level: 2, date: day(20 + i), price: 50000, from: { address: 'ul. Długa 1 m. 2', floor: 1 }, move: small });
  const fid = (await os(owner, 'GET', `crm/clients?q=${fc.phone}`)).d.clients[0];
  ok(fid?.jobs === 3, 'клиент с тремя заказами', fid);
  note('POST crm/clients/<id>/forget (3 заказа)', await os(owner, 'POST', `crm/clients/${fid.id}/forget`, {}));

  // --- итог: таблица и проверка каждого запроса
  const rows = [...T].sort((a, b) => b[1] - a[1]);
  console.log('\n  Обращений к базе на запрос (максимум из измеренных):');
  for (const [name, n] of rows) console.log(`  ${String(n === 999 ? '—' : n).padStart(4)}  ${name}`);
  ok(rows.every(([, n]) => n !== 999), 'заголовок x-db-q есть у всех ответов (сервер запущен с OS_TEST=1)', rows.filter(([, n]) => n === 999).map(([x]) => x));
  for (const [name, n] of rows) ok(n <= MAX, `≤ ${MAX}: ${name} — ${n}`, n);
}

if (process.env.ONLY === 'budget') {
  await budget();
  console.log(fails ? `\nОШИБОК: ${fails} из ${total}` : `\nВСЁ ОК (${total})`);
  process.exit(fails ? 1 : 0);
}

console.log('1. Сотрудники, роли, настройки фирмы');
r = await os(owner, 'POST', 'crm/staff', { name: 'Ольга Менеджер', phone: ph(6, 1), role: 'manager', secret: 'password123' });
ok(r.d.ok, 'менеджер создан', r); const managerId = r.d.id;
r = await os(owner, 'POST', 'crm/staff', { name: 'Андрей Бригадир', phone: ph(6, 2), role: 'lead', secret: '1111', lang: 'ru', cost_hour: 5000 }); const leadId = r.d.id;
r = await os(owner, 'POST', 'crm/staff', { name: 'Максим Грузчик', phone: ph(6, 3), role: 'mover', secret: '2222', lang: 'uk' }); const moverId = r.d.id;
r = await os(owner, 'POST', 'crm/staff', { name: 'Olek Kierowca', phone: ph(6, 4), role: 'driver', secret: '3333', lang: 'pl' }); const driverId = r.d.id;
ok(leadId && moverId && driverId, 'бригада создана', r);
for (const [j, p, s] of [[manager, ph(6, 1), 'password123'], [lead, ph(6, 2), '1111'], [mover, ph(6, 3), '2222'], [driver, ph(6, 4), '3333']]) r = await os(j, 'POST', 'auth/login', { phone: p, secret: s });
ok(r.d.ok, 'все вошли', r);
r = await os(owner, 'POST', 'crm/vans', { name: `Бус ${R}`, plate: `WX ${R.slice(0, 5)}` }); const van = r.d.id;
ok(r.d.ok && van, 'бус создан', r);

r = await os(manager, 'PATCH', 'crm/settings', { company: { phone: '500000001' } });
ok(r.s === 403, 'менеджер не меняет настройки', r);
r = await os(lead, 'GET', 'crm/settings');
ok(r.s === 403, 'бригадиру настройки закрыты', r);
r = await os(owner, 'PATCH', 'crm/settings', { company: { email: 'not-an-email' } });
ok(r.s === 400 && r.d.error === 'email', 'неверный e-mail — отказ', r);
r = await os(owner, 'PATCH', 'crm/settings', { secret_key: 1 });
ok(r.s === 400 && r.d.error === 'key', 'неизвестный ключ настроек — отказ', r);
r = await os(owner, 'PATCH', 'crm/settings', { tg: { chat_id: '1' } });
ok(r.s === 400, 'настройки Telegram напрямую не меняются', r);
r = await os(owner, 'PATCH', 'crm/settings', { company: { name: 'MELBUS', phone: '500 000 001', email: 'test@example.com' },
  pay: { account: '61 1090 1014 0000 0712 1981 2874', account_name: 'MELBUS Test', blik_phone: '500000002', deposit_pct: 20, deposit_min: 20000 },
  review_url: 'https://g.page/r/test/review', rates: { staff_cost_hour: 4000, fuel_km: 60, km_per_job_extra: 10 }, capacity: { jobs_per_day: 1 }, stock_norms: { paper: { box: 0.2 } } });
ok(r.d.ok, 'владелец сохранил настройки', r);
r = await os(owner, 'GET', 'crm/settings');
ok(r.d.settings.company.phone === '+48500000001' && r.d.settings.pay.account === 'PL61109010140000071219812874' && r.d.settings.capacity.jobs_per_day === 1 && r.d.setup && r.d.norm_items?.length > 5, 'настройки прочитаны: телефон и счёт приведены к виду', r.d.settings);
r = await os(manager, 'GET', 'crm/settings');
ok(r.d.ok && !('rates' in r.d.settings) && r.d.settings.company.phone && !('setup' in r.d), 'менеджер видит настройки без ставок', r.d.settings);
r = await os(null, 'GET', 'public');
ok(r.d.ok && r.d.phone === '+48 500 000 001' && r.d.phone_href === 'tel:+48500000001' && !r.d.whatsapp && r.d.email && r.d.review_url && r.d.pay?.account && r.d.pay.blik_phone && r.d.pay.deposit_pct === 20, 'public: только заполненное (WhatsApp не задан — нет)', r.d);
ok(/max-age=300/.test(r.h.get('cache-control') || ''), 'public кэшируется на 5 минут', r.h.get('cache-control'));
r = await os(null, 'GET', 'meta');
ok(r.d.lost?.length === 6 && r.d.van_kit?.length === 11 && r.d.stock_kinds && r.d.expense_cats && r.d.off_kinds && r.d.msg_tpl?.length === 6 && r.d.inc_status, 'meta: причины потери, снаряжение буса, справочники этапа 2', Object.keys(r.d));

console.log('2. Telegram: подключение, группа, привязка сотрудника');
await tg('/_reset', {});
r = await os(manager, 'POST', 'crm/tg/connect', {});
ok(r.s === 403, 'менеджер не подключает бота', r);
r = await os(lead, 'POST', 'app/tg/link', {});
ok(r.d.ok || (r.s === 409 && r.d.error === 'tg_off'), 'пока бот не подключён — ссылки привязки нет (tg_off); при повторном запуске бот уже подключён', r);
r = await os(owner, 'POST', 'crm/tg/connect', {});
ok(r.d.ok && r.d.bot === 'Melbus_bot' && r.d.webhook === true, 'бот подключён: имя и webhook', r);
let c = await calls();
const wh = c.find((x) => x.method === 'setWebhook');
ok(c.some((x) => x.method === 'getMe') && wh && wh.body.url === `${B}/api/os/tg/hook` && /^[0-9a-f]{32}$/.test(wh.body.secret_token) && wh.body.allowed_updates.join() === 'message,my_chat_member', 'setWebhook: адрес, секрет 32 hex, типы обновлений', wh);
ok(!JSON.stringify(r.d).includes('123:TEST') && !JSON.stringify(c).includes('123:TEST'), 'токен бота нигде не показан', '');
r = await os(null, 'GET', 'public');
ok(r.d.tg_bot === 'Melbus_bot', 'public.tg_bot появился после подключения', r.d);
r = await update({ update_id: 1, message: { chat: { id: 1, type: 'private' }, text: 'x' } }, 'wrong-secret');
ok(r.status === 403, 'webhook с чужим секретом — 403', r);
r = await api(null, 'POST', '/api/os/tg/hook', { update_id: 1 }, { 'x-mos': '' });
ok(r.s === 403, 'webhook без секрета — 403', r);
r = await update({ update_id: 2, my_chat_member: { chat: { id: GROUP, type: 'supergroup', title: `MELBUS команда ${R}` }, new_chat_member: { status: 'member' } } });
ok(r.status === 200, 'бот добавлен в группу — 200', r);
r = await os(owner, 'GET', 'crm/tg');
ok(r.d.ok && r.d.connected && r.d.webhook?.ok && r.d.groups.some((g) => g.id === String(GROUP)), 'статус: подключён, группа найдена', r.d);
r = await os(owner, 'POST', 'crm/tg/group', { chat_id: '-1' });
ok(r.s === 404, 'неизвестная группа — отказ', r);
r = await os(owner, 'POST', 'crm/tg/group', { chat_id: String(GROUP) });
ok(r.d.ok && (await waitSent(GROUP, 'MELBUS OS подключён')).length === 1, 'группа выбрана, пришло «MELBUS OS подключён»', r);
r = await os(owner, 'POST', 'crm/tg/test', {});
ok(r.d.ok && (await waitSent(GROUP, 'Проверка MELBUS OS')).length === 1, 'тестовое сообщение в группу', r);

r = await os(lead, 'POST', 'app/tg/link', {});
const sCode = /\?start=(s_[a-z0-9]+)$/.exec(r.d.url || '')?.[1];
ok(r.d.ok && r.d.url.startsWith('https://t.me/Melbus_bot?start=s_') && sCode, 'сотруднику — ссылка привязки', r);
r = await priv(CH.lead, `/start ${sCode}`);
ok(r.status === 200 && (await waitSent(CH.lead, 'Готово, Андрей')).length === 1, 'бригадир привязан, ответ на его языке', await calls());
r = await os(lead, 'GET', 'me');
ok(r.d.me.tg === true, 'me.tg = true', r.d.me);
await priv(Number(`79${R}`), `/start ${sCode}`, 'en');
ok((await waitSent(Number(`79${R}`), 'This link has expired')).length === 1, 'код одноразовый: второй раз — «ссылка устарела» на языке Telegram', '');
await priv(Number(`79${R}`), 'cześć', 'pl');
ok((await waitSent(Number(`79${R}`), 'To bot MELBUS')).length === 1, 'прочее в личке — подсказка (pl)', '');
r = await api(null, 'POST', '/api/quote', { lang: 'pl', name: `Jan ${R}`, phone: ph(5, 9), move: { level: 2, from: { place: 'Warszawa, Wola' }, to: { place: 'Warszawa, Ursus' }, list: [{ id: 'sofa', n: 1 }] }, t: Date.now() - 60000 });
ok(r.d.ok && (await waitSent(GROUP, `Заявка ${r.d.id}`)).length === 1, 'заявка с сайта ушла в группу из настроек (без TELEGRAM_CHAT_ID)', r);
const siteLead = r.d.id;

console.log('3. Заявки, напоминания, клиенты, готовые тексты');
r = await os(owner, 'POST', 'crm/leads', { name: `Пётр ${R}`, phone: ph(5, 1), source: 'phone', next_at: today, next_note: 'Перезвонить после 15:00', lang: 'ru' });
ok(r.d.ok, 'заявка с напоминанием на сегодня', r); const lead1 = r.d.id;
r = await os(owner, 'POST', 'crm/leads', { name: `Пётр ${R}`, phone: `+48 ${ph(5, 1)}`, source: 'whatsapp' }); const lead2 = r.d.id;
r = await os(owner, 'GET', `crm/leads/${lead2}`);
const client1 = r.d.lead?.client_id;
ok(r.d.lead.client_stats?.leads === 1, 'повторный клиент: «уже была 1 заявка»', r.d.lead?.client_stats);
r = await os(owner, 'GET', `crm/clients?q=${ph(5, 1)}`);
ok(r.d.clients?.length === 1 && r.d.clients[0].leads === 2 && r.d.clients[0].id === client1, 'тот же телефон — один клиент, 2 заявки', r.d.clients);
r = await os(owner, 'GET', 'crm/leads?due=1');
ok(r.d.leads.some((l) => l.id === lead1 && l.next_note), 'список «перезвонить сегодня»', r.d.leads?.length);
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.todo?.leads.some((l) => l.id === lead1) && r.d.attention && typeof r.d.attention.n === 'number' && r.d.setup, '«Сегодня»: блок «Сделать сегодня» и «Требует внимания»', r.d.todo);
r = await os(owner, 'PATCH', `crm/leads/${lead1}`, { next_at: day(3), next_note: '' });
r = await os(owner, 'GET', 'crm/dash');
ok(!r.d.todo.leads.some((l) => l.id === lead1), 'напоминание перенесли — из «сегодня» ушло', '');
r = await os(owner, 'PATCH', `crm/leads/${lead1}`, { status: 'lost', lost_reason: 'price' });
ok(r.d.ok, 'причина потери — из списка', r);
r = await os(owner, 'GET', `crm/msg?lead=${lead2}&tpl=no_answer`);
ok(r.d.ok && r.d.text.startsWith('Здравствуйте, Пётр!') && r.d.text.includes('+48 500 000 001') && r.d.wa.startsWith(`https://wa.me/48${ph(5, 1)}?text=`) && r.d.tg === `https://t.me/+48${ph(5, 1)}`, 'готовый текст «не дозвонились» с телефоном фирмы и ссылкой WhatsApp', r.d);
r = await os(owner, 'GET', `crm/msg?lead=${lead2}&tpl=offer`);
ok(r.d.ok && !r.d.text.includes('{') && !r.d.text.includes('оферта на переезд:'), 'нет оферты — строка со ссылкой выпала', r.d.text);
r = await os(owner, 'GET', `crm/msg?lead=${lead2}&tpl=confirm`);
ok(r.s === 400, 'шаблон «подтверждение» для заявки не подходит', r);
r = await os(owner, 'PATCH', `crm/clients/${client1}`, { lang: 'pl', note: 'Звонить вечером', email: 'p@example.com' });
r = await os(owner, 'GET', `crm/clients/${client1}`);
ok(r.d.client?.note === 'Звонить вечером' && r.d.client.lang === 'pl' && r.d.client.leads_list.length === 2, 'карточка клиента: заметка, язык, история', r.d.client);
r = await os(lead, 'GET', 'crm/clients');
ok(r.s === 403, 'бригаде клиенты закрыты', r);

console.log('4. Заказы: бригада с предупреждениями, вместимость дня, Telegram сотруднику и клиенту');
const mv = { level: 3, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 3, lift: false }, list: [{ id: 'bed', n: 1 }, { id: 'sofa', n: 1 }], boxes: 10 };
r = await os(owner, 'POST', 'crm/jobs', { client: { name: `Олена ${R}`, phone: ph(5, 2), lang: 'uk' }, level: 3, date: today, window: '8:00–10:00', price: 150000, deposit: 30000, move: mv });
ok(r.d.ok, 'заказ A', r); const jobA = r.d.id;
r = await os(owner, 'POST', 'crm/jobs', { client: { name: `Tomasz ${R}`, phone: ph(5, 3), lang: 'pl' }, level: 2, date: today, window: '9:00–11:00', price: 90000, deposit: 20000, move: { ...mv, level: 2 } });
const jobB = r.d.id;
r = await os(owner, 'GET', `crm/jobs/${jobA}`); const tokA = r.d.job.track_token, clientA = r.d.job.client.id;
ok(r.d.job.lang === 'uk' && r.d.job.route_km > 0 && r.d.job.deposit_paid === 0, 'заказ: язык клиента, км маршрута, задаток не оплачен', { l: r.d.job.lang, km: r.d.job.route_km });
r = await os(owner, 'GET', `crm/jobs/${jobB}`); const tokB = r.d.job.track_token;
r = await os(owner, 'POST', `crm/staff/${moverId}/off`, { from: today, to: day(1), kind: 'off', note: 'семья' });
ok(r.d.ok, 'выходной грузчику (внёс менеджер — сразу согласован)', r);
r = await os(owner, 'POST', `crm/staff/${moverId}/off`, { from: day(3), to: day(1) });
ok(r.s === 400 && r.d.error === 'dates', 'даты наоборот — отказ', r);
r = await os(owner, 'PUT', `crm/jobs/${jobA}/crew`, { crew: [{ staff_id: leadId, role: 'lead', van_id: van }, { staff_id: moverId, role: 'mover', van_id: van }] });
ok(r.d.ok && r.d.warnings?.length === 1 && r.d.warnings[0].kind === 'off' && r.d.warnings[0].staff_id === moverId, 'бригада A: предупреждение «выходной», но назначено', r.d);
ok((await waitSent(CH.lead, `Вас назначили на переезд ${jobA}`)).length === 1, 'бригадиру в Telegram: «вас назначили»', '');
r = await os(owner, 'PUT', `crm/jobs/${jobB}/crew`, { crew: [{ staff_id: leadId, role: 'lead', van_id: van }] });
ok(r.d.warnings?.some((w) => w.kind === 'busy' && w.job_id === jobA) && r.d.warnings.some((w) => w.kind === 'van_busy' && w.van_id === van), 'бригада B: «уже на другом заказе» и «бус занят»', r.d.warnings);
r = await os(owner, 'PUT', `crm/jobs/${jobB}/crew`, { crew: [{ staff_id: 'nobody', role: 'lead' }] });
ok(r.s === 400 && r.d.error === 'staff', 'несуществующий сотрудник — отказ', r);
r = await os(owner, 'PUT', `crm/jobs/${jobB}/crew`, { crew: [{ staff_id: driverId, role: 'driver' }] });
ok(r.d.ok && r.d.warnings.length === 0 && (await waitSent(CH.lead, `Вас сняли с переезда ${jobB}`)).length === 1, 'бригаду B заменили: без предупреждений, бригадиру — «вас сняли»', r.d);
r = await os(owner, 'GET', `crm/schedule?from=${today}&to=${day(2)}`);
ok(r.d.capacity === 1 && r.d.days.find((d) => d.date === today)?.over === true && r.d.off.some((o) => o.staff_id === moverId), 'расписание: день сверх вместимости помечен, выходные видны', r.d.days);
r = await os(owner, 'PATCH', `crm/jobs/${jobA}`, { window: '8:30–10:00' });
ok(r.d.ok && (await waitSent(CH.lead, `Переезд ${jobA} перенесён`)).length === 1, 'окно изменили — бригадиру сообщение', '');

r = await os(null, 'POST', `t/${tokA}/tg`, {});
const cCode = /\?start=(c_[a-z0-9]+)$/.exec(r.d.url || '')?.[1];
ok(r.d.ok && cCode, 'клиенту — ссылка привязки Telegram', r);
await priv(CH.clientA, `/start ${cCode}`, 'en');
ok((await waitSent(CH.clientA, `про ваш переїзд ${jobA}`)).length === 1, 'клиент привязан, ответ на языке заказа (uk) со ссылкой', sent(await calls(), CH.clientA));
r = await os(null, 'GET', `t/${tokA}?lang=uk`);
ok(r.d.job.tg === true && r.d.job.deposit_paid === 0 && Array.isArray(r.d.job.claims) && Array.isArray(r.d.job.messages) && r.d.job.can_claim === false && r.d.job.protocol === false, 'кабинет: tg, задаток, рекламации, сообщения, протокола ещё нет', r.d.job);
r = await os(owner, 'POST', `crm/jobs/${jobA}/payments`, { kind: 'deposit', method: 'transfer', amount: 30000 });
ok(r.d.ok && (await waitSent(CH.clientA, 'Ваш переїзд підтверджено')).length === 1, 'задаток получен — клиенту «переезд подтверждён» со ссылкой', '');
ok(sent(await calls(), CH.clientA, `/t/?lang=uk#${tokA}`).length >= 1, 'в сообщении клиенту — ссылка на кабинет', '');
r = await os(owner, 'GET', `crm/msg?job=${jobA}&tpl=confirm`);
ok(r.d.lang === 'uk' && r.d.text.includes(dmy(today)) && r.d.text.includes('8:30–10:00') && r.d.text.includes(`#${tokA}`) && /1\s?500 zł/.test(r.d.text), 'готовый текст «подтверждение» на языке клиента: дата, окно, цена, ссылка', r.d.text);
r = await os(owner, 'GET', `crm/msg?job=${jobA}&tpl=review`);
ok(r.d.text.includes('https://g.page/r/test/review'), 'текст «отзыв» — со ссылкой из настроек', r.d.text);

console.log('5. Приложение бригады: проверка буса, выходной, материалы, наличные');
r = await os(lead, 'GET', 'app/kit');
ok(r.d.kit?.length === 11 && r.d.materials?.length >= 8 && r.d.materials[0].name.pl && r.d.vans.some((v) => v.id === van) && r.d.my_van === van, 'app/kit: снаряжение, материалы (4 языка), бусы, мой бус', { k: r.d.kit?.length, m: r.d.materials?.length, v: r.d.my_van });
const t0 = Date.now() - 2 * 3.6e6; let k = 0;
const E = (type, p = {}, job = jobA, at) => ({ id: uuid(), type, job, at: at || new Date(t0 + (k++) * 60e3).toISOString(), lat: 52.2, lng: 21.0, acc: 10, p });
const sigA = uuid(), offId = uuid(), cidA = uuid();
r = await os(lead, 'PUT', `app/photo/${sigA}?job=${jobA}&stage=9&kind=signature`, webp, { 'content-type': 'image/webp' });
const boxPh = uuid();
await os(lead, 'PUT', `app/photo/${boxPh}?job=${jobA}&stage=4&kind=box`, webp, { 'content-type': 'image/webp' });
const codes = [`MB-A${R.slice(0, 4).replace(/[01]/g, 'X')}`, `MB-B${R.slice(0, 4).replace(/[01]/g, 'X')}`, `MB-C${R.slice(0, 4).replace(/[01]/g, 'X')}`];
const ev1 = [
  E('day_start', { consent: true }, null),
  E('van_check', { van, odo: 123456, fuel: 3, ok: [0, 1, 2, 4, 5], missing: [3, 9], note: 'Тележку забрали вчера' }, null),
  E('van_check', { van: 'v_nope', ok: [] }, null),
  { ...E('off_ask', { from: day(10), to: day(12), note: 'Свадьба брата' }, null), id: offId },
  E('off_ask', { from: day(12), to: day(10) }, null),
  E('stage_start', { stage: 1 }), E('stage_done', { stage: 1 }), E('stage_start', { stage: 2 }), E('stage_done', { stage: 2 }),
  E('stage_start', { stage: 4 }),
  E('box_pack', { code: codes[0], room: 'kitchen', contents: 'Тарелки' }), E('box_pack', { code: codes[1], room: 'bed' }), E('box_pack', { code: codes[2], room: 'bed' }),
  E('box_load', { code: codes[0], van }), E('box_unload', { code: codes[0] }),
  E('change_propose', { cid: cidA, title: 'Вынести старый диван', price: 15000, qty: 1 }),
  E('payment', { method: 'cash', amount: 50000 }),
  E('materials', { items: [{ code: 'tape', qty: 2 }, { kind: 'box', qty: 3 }] }),
  E('materials', { items: [{ code: 'no_such', qty: 1 }] }),
];
const res1 = await syncEv(lead, ev1);
const errs = res1.filter((x) => !x.ok).map((x) => x.error).join(',');
ok(res1.length === ev1.length && errs === 'van,dates,item', 'события приняты; ошибки только у плохих (бус, даты, материал)', res1.filter((x) => !x.ok));
ok((await waitSent(GROUP, 'не хватает снаряжения')).some((m) => m.body.text.includes('Тележка') && m.body.text.includes('Аптечка')), 'нехватка снаряжения — в группу с названиями', '');
r = await os(owner, 'GET', 'crm/vans');
ok(r.d.vans.find((v) => v.id === van)?.odometer === 123456, 'одометр буса обновлён из проверки', r.d.vans.find((v) => v.id === van));
r = await os(lead, 'GET', 'app/kit');
ok(r.d.last_check?.missing.join() === '3,9' && r.d.last_check.fuel === 3, 'app/kit помнит сегодняшнюю проверку', r.d.last_check);
r = await os(lead, 'GET', 'app/off');
ok(r.d.off?.length === 1 && r.d.off[0].status === 'asked' && r.d.off[0].id === offId, 'app/off: просьба ждёт ответа', r.d.off);
ok((await waitSent(GROUP, 'Андрей Бригадир просит')).length === 1, 'просьба о выходном — в группу', '');
r = await os(lead, 'POST', 'app/sync', { events: [ev1[3]] });
r = await os(lead, 'GET', 'app/off');
ok(r.d.off.length === 1, 'повтор события не создал вторую просьбу', r.d.off);
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.attention.off_asked.some((o) => o.id === offId) && r.d.attention.van_kit.some((x) => x.van_id === van && x.missing.length === 2) && r.d.attention.cash.some((x) => x.staff_id === leadId && x.left === 50000), '«Требует внимания»: просьба о выходном, нехватка в бусе, наличные у бригадира', r.d.attention);
r = await os(owner, 'PATCH', `crm/off/${offId}`, { status: 'ok' });
ok(r.d.ok && (await waitSent(CH.lead, 'согласованы')).length === 1, 'выходной согласован — сотруднику сообщение', '');
r = await os(owner, 'GET', `crm/staff/${leadId}/off`);
ok(r.d.off?.[0]?.status === 'ok', 'список выходных сотрудника', r.d.off);
ok((await waitSent(CH.clientA, 'Бригада виїхала до вас')).length === 1 && (await waitSent(CH.clientA, 'Бригада на місці')).length === 1, 'клиенту: «бригада выехала» и «на месте»', sent(await calls(), CH.clientA).map((x) => x.body.text));
ok((await waitSent(CH.clientA, 'Потрібна ваша згода')).some((m) => m.body.text.includes('Вынести старый диван') && /150 zł/.test(m.body.text)), 'клиенту: «нужно ваше согласие» с названием и ценой', '');
r = await os(lead, 'GET', 'app/cash');
ok(r.d.ok && r.d.taken === 50000 && r.d.left === 50000 && r.d.payments.length === 1 && r.d.handovers.length === 0, 'app/cash: у бригадира на руках 500 zł', r.d);
r = await os(mover, 'GET', 'app/cash');
ok(r.d.left === 0, 'у грузчика наличных нет', r.d);
r = await os(mover, 'POST', 'app/sync', { events: [E('materials', { items: [{ code: 'tape', qty: 1 }] })] });
ok(r.d.results[0].error === 'role', 'материалы отмечает только бригадир', r.d.results);
r = await os(mover, 'GET', 'crm/finance');
ok(r.s === 403, 'бригаде «Деньги» закрыты', r);
r = await os(lead, 'GET', `app/hours?from=${day(-1)}`);
ok(r.d.days?.[0]?.open === true && r.d.total >= 1.9 && r.d.open_since, 'app/hours: незакрытый день считается до «сейчас» и помечен open', r.d);
r = await os(lead, 'GET', 'app/jobs');
ok(r.d.jobs.find((j) => j.id === jobA)?.my_van_id === van, 'app/jobs: my_van_id', r.d.jobs?.[0]);

console.log('6. Склад и материалы заказа');
r = await os(owner, 'GET', 'crm/stock');
const S = Object.fromEntries(r.d.items.filter((i) => i.code).map((i) => [i.code, i]));
ok(r.d.items.length >= 18 && S.box_std && S.blanket.reusable === 1 && 'price' in S.box_std && typeof r.d.value === 'number', 'склад: стандартный набор (18 позиций), владелец видит цены', r.d.items?.length);
r = await os(manager, 'GET', 'crm/stock');
ok(r.d.ok && !('price' in r.d.items[0]) && !('value' in r.d), 'менеджер видит склад без закупочных цен', r.d.items?.[0]);
const q0 = S.box_std.qty;
r = await os(owner, 'POST', `crm/stock/${S.box_std.id}/move`, { delta: 100, reason: 'in', note: 'Закупка' });
ok(r.d.ok && r.d.qty === q0 + 100, 'приход 100 коробок', r);
r = await os(owner, 'POST', `crm/stock/${S.box_std.id}/move`, { delta: -5, reason: 'in' });
ok(r.s === 400, 'приход с минусом — отказ', r);
r = await os(owner, 'POST', `crm/stock/${S.box_std.id}/move`, { delta: 1, reason: 'job' });
ok(r.s === 400 && r.d.error === 'job', 'списание на заказ без заказа — отказ', r);
r = await os(owner, 'POST', `crm/stock/${S.box_std.id}/move`, { delta: 1, reason: 'stolen' });
ok(r.s === 400 && r.d.error === 'reason', 'неизвестная причина — отказ', r);
r = await os(manager, 'PATCH', `crm/stock/${S.box_std.id}`, { price: 1 });
ok(r.s === 403, 'менеджер не меняет закупочную цену', r);
r = await os(owner, 'PATCH', `crm/stock/${S.box_std.id}`, { price: 500, min_qty: 20 });
ok(r.d.ok, 'цена 5 zł и минимум 20', r);
r = await os(manager, 'POST', 'crm/stock', { name: `Мешки ${R}`, kind: 'other', unit: 'шт', qty: 10, price: 999 });
ok(r.d.ok, 'менеджер завёл позицию', r); const bag = r.d.id;
r = await os(owner, 'GET', `crm/stock/moves?item=${bag}`);
ok(r.d.moves?.length === 1 && r.d.moves[0].reason === 'count' && r.d.moves[0].delta === 10 && r.d.moves[0].price === 0, 'начальный остаток — движением «пересчёт»; цену менеджера не приняли', r.d.moves);
r = await os(owner, 'POST', `crm/stock/${bag}/move`, { reason: 'count', qty: 7 });
ok(r.d.qty === 7, 'пересчёт: стало 7', r);
r = await os(owner, 'POST', `crm/stock/${bag}/move`, { reason: 'writeoff', delta: 2, note: 'порвались' });
ok(r.d.qty === 5, 'списание 2 (знак ставит сервер)', r);
r = await os(owner, 'GET', `crm/jobs/${jobA}/materials`);
const M = Object.fromEntries((r.d.items || []).map((i) => [i.code, i]));
ok(r.d.ok && r.d.boxes === 3 && r.d.things === 2 && M.box_std?.qty === 3 && M.box_std.src === 'crew' && M.tape?.qty === 2 && M.paper?.src === 'norm' && Math.abs(M.paper.qty - 0.6) < 0.01 && r.d.crew?.items.length === 2 && r.d.written === false, 'материалы заказа: числа бригадира, остальное по нормам', r.d);
r = await os(owner, 'POST', `crm/jobs/${jobA}/materials`, { items: [{ item_id: S.box_std.id, qty: 3 }, { item_id: S.tape.id, qty: 2 }] });
ok(r.d.ok && r.d.moves === 2, 'списано на заказ', r);
r = await os(owner, 'POST', `crm/jobs/${jobA}/materials`, { items: [{ item_id: S.box_std.id, qty: 2 }, { item_id: S.tape.id, qty: 2 }] });
ok(r.d.ok && r.d.moves === 1, 'повтор с другим числом — дописана только разница (возврат 1)', r);
r = await os(owner, 'GET', 'crm/stock');
ok(r.d.items.find((i) => i.id === S.box_std.id).qty === q0 + 98, 'на складе стало на 2 коробки меньше', r.d.items.find((i) => i.id === S.box_std.id));
r = await os(owner, 'GET', `crm/stock/moves?job=${jobA}`);
ok(r.d.moves.length === 3 && r.d.moves.some((m) => m.reason === 'return' && m.delta === 1), 'движения по заказу: 2 списания и возврат', r.d.moves);
r = await os(owner, 'GET', `crm/jobs/${jobA}`);
ok(r.d.job.pf.material_fact === true && r.d.job.pf.material === 1000 && r.d.job.pf.fuel > 0 && 'profit' in r.d.job.pf, 'план/факт: материалы по факту списания (2 × 5 zł), топливо', r.d.job.pf);
r = await os(manager, 'GET', `crm/jobs/${jobA}`);
ok(r.d.job.pf.revenue === 150000 && !['profit', 'labour', 'material', 'fuel', 'expenses'].some((x) => x in r.d.job.pf) && r.d.job.client_stats, 'менеджер: выручка есть, прибыли и себестоимости в ответе нет', r.d.job.pf);
r = await os(manager, 'GET', `crm/jobs/${jobA}/materials`);
ok(r.d.ok && !('cost' in r.d) && !('price' in r.d.items[0]), 'менеджер: материалы без стоимости', r.d.items?.[0]);
r = await os(owner, 'PATCH', `crm/stock/${S.box_std.id}`, { min_qty: q0 + 500 });
r = await os(owner, 'GET', 'crm/stock');
ok(r.d.low >= 1 && r.d.items.find((i) => i.id === S.box_std.id).low === true, 'ниже минимума — «мало»', r.d.low);
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.attention.stock_low.some((i) => i.id === S.box_std.id), '«Требует внимания»: мало на складе', r.d.attention.stock_low);

console.log('7. Приёмка, деньги, расходы, ведомость, отчёты');
r = await os(lead, 'POST', 'app/sync', { events: [E('handover', { signature: sigA, name: 'Олена', rating: 5, note: 'Дякую!' })] });
ok(r.d.results[0].ok && (await waitSent(CH.clientA, 'Переїзд завершено')).length === 1, 'приёмка: клиенту «переезд завершён» со ссылкой на оценку', r.d.results);
r = await os(owner, 'POST', 'crm/jobs', { client: { name: `Иван ${R}`, phone: ph(5, 4), lang: 'ru' }, level: 2, date: today, window: '14:00–15:00', price: 80000, move: { ...mv, level: 2 } }); const jobC = r.d.id;
await os(owner, 'PUT', `crm/jobs/${jobC}/crew`, { crew: [{ staff_id: leadId, role: 'lead', van_id: van }] });
await os(lead, 'POST', 'app/sync', { events: [E('stage_start', { stage: 1 }, jobC), E('stage_done', { stage: 1 }, jobC)] });
r = await os(owner, 'GET', `crm/finance?from=${day(-1)}&to=${today}`);
ok(r.d.ok && r.d.payments.some((p) => p.job_id === jobA && p.method === 'cash' && p.taken_by_name === 'Андрей Бригадир') && r.d.by_method.cash >= 50000 && r.d.debts.some((d) => d.id === jobA && d.due === 70000)
  && r.d.cash.some((x) => x.staff_id === leadId && x.left === 50000) && Array.isArray(r.d.expenses) && r.d.deposits_wait.some((d) => d.id === jobB), '«Деньги»: оплаты, по способам, долг A, наличные у бригадира, ждём задаток B', { t: r.d.totals, d: r.d.debts?.length });
r = await os(manager, 'GET', `crm/finance?from=${day(-1)}&to=${today}`);
ok(r.d.ok && !('expenses' in r.d) && !('expenses' in r.d.totals) && r.d.payments.length > 0, 'менеджер: деньги без расходов', Object.keys(r.d));
r = await os(owner, 'POST', 'crm/cash/handover', { staff_id: leadId, amount: 60000 });
ok(r.s === 400 && r.d.error === 'amount', 'принять больше, чем на руках, нельзя', r);
r = await os(manager, 'POST', 'crm/cash/handover', { staff_id: leadId, amount: 30000, note: 'в офисе' });
ok(r.d.ok && r.d.left === 20000, 'менеджер принял 300 zł, осталось 200', r);
r = await os(lead, 'GET', 'app/cash');
ok(r.d.handed === 30000 && r.d.left === 20000 && r.d.handovers[0].by_name === 'Ольга Менеджер', 'бригадир видит передачу', r.d);
r = await os(manager, 'POST', 'crm/expenses', { cat: 'fuel', amount: 1000 });
ok(r.s === 403, 'расходы — только владелец (запись)', r);
r = await os(manager, 'GET', 'crm/expenses');
ok(r.s === 403, 'расходы — только владелец (чтение)', r);
r = await os(owner, 'POST', 'crm/expenses', { cat: 'fuel', amount: 12000, van_id: van, date: today, note: 'Orlen' }); const exp1 = r.d.id;
r = await os(owner, 'POST', 'crm/expenses', { cat: 'other', amount: 5000, job_id: jobA, date: today, note: 'Парковка' }); const exp2 = r.d.id;
ok(exp1 && exp2, 'расходы внесены: общий и на заказ', r);
r = await os(owner, 'POST', 'crm/expenses', { cat: 'beer', amount: 100 });
ok(r.s === 400 && r.d.error === 'cat', 'неизвестная категория — отказ', r);
r = await os(owner, 'PATCH', `crm/expenses/${exp1}`, { amount: 13000 });
r = await os(owner, 'GET', `crm/expenses?from=${today}&to=${today}`);
ok(r.d.expenses.find((e) => e.id === exp1)?.amount === 13000 && r.d.by_cat.fuel >= 13000 && r.d.expenses.find((e) => e.id === exp1).van_name, 'расход исправлен, итог по категориям', r.d.by_cat);
r = await os(owner, 'GET', 'crm/reports');
const ra = r.d.jobs.find((j) => j.id === jobA);
ok(ra && ra.expenses === 5000 && ra.fuel > 0 && ra.profit === ra.revenue_net - ra.labour - ra.material - ra.fuel - ra.expenses && !r.d.jobs.some((j) => j.id === jobC), 'отчёт: прибыль A = выручка без VAT − люди − материалы − топливо − расходы; заказ в работе в прибыль не входит', ra);
ok(r.d.in_progress.some((j) => j.id === jobC && !('profit' in j)) && r.d.totals.in_progress.n >= 1 && r.d.totals.other_expenses >= 13000 && r.d.totals.net === r.d.totals.profit - r.d.totals.other_expenses, 'отчёт: «в работе» отдельной строкой без прибыли; прочие расходы отдельно', r.d.totals);
r = await os(manager, 'GET', 'crm/reports');
ok(r.d.ok && r.d.jobs.every((j) => !('profit' in j) && !('labour' in j) && 'revenue' in j) && !('profit' in r.d.totals) && !('other_expenses' in r.d.totals) && r.d.totals.revenue > 0, 'менеджер: отчёт без прибыли и себестоимости', r.d.totals);
r = await os(owner, 'DELETE', `crm/expenses/${exp1}`);
ok(r.d.ok && (await os(owner, 'DELETE', `crm/expenses/${exp1}`)).s === 404, 'расход удалён', r);
r = await os(owner, 'GET', 'crm/reports/norms');
ok(r.d.ok && Array.isArray(r.d.groups) && Array.isArray(r.d.stages) && typeof r.d.few === 'boolean', 'нормы времени: по пакету и размеру, по шагам', r.d);
r = await os(owner, 'GET', `crm/staff?from=${day(-1)}&to=${today}`);
const sl = r.d.staff.find((s) => s.id === leadId);
ok(sl.day_open === true && sl.hours >= 1.9 && sl.cost_hour === 5000 && sl.tg === 1 && r.d.staff.find((s) => s.id === moverId).off.length === 1, 'сотрудники: день не закрыт — часы идут; ставка, Telegram, выходные', sl);
r = await os(manager, 'GET', 'crm/staff');
ok(r.d.staff.every((s) => !('cost_hour' in s)), 'менеджер не видит ставки', r.d.staff?.[0]);
r = await os(manager, 'PATCH', `crm/staff/${moverId}`, { cost_hour: 9999 });
ok(r.s === 403, 'менеджер не меняет ставку', r);
r = await os(manager, 'POST', 'crm/staff', { name: 'Новый', phone: ph(6, 5), role: 'mover', cost_hour: 1 });
r = await os(owner, 'GET', 'crm/staff');
ok(r.d.staff.find((s) => s.phone === `+48${ph(6, 5)}`)?.cost_hour === 4000, 'сотрудник от менеджера — со ставкой по умолчанию', '');
r = await os(owner, 'GET', `crm/payroll?from=${day(-1)}&to=${today}`);
const pl = r.d.staff?.find((s) => s.id === leadId);
ok(r.d.ok && pl && pl.days === 1 && pl.hours >= 1.9 && pl.amount === Math.round(pl.hours * 5000) && pl.open_days === 1 && !r.d.staff.some((s) => s.id === managerId), 'ведомость: дни, часы, ставка, сумма, незакрытый день', pl);
r = await os(manager, 'GET', 'crm/payroll');
ok(r.s === 403, 'ведомость — только владелец', r);
r = await os(owner, 'GET', 'crm/dash');
r = await os(manager, 'POST', `crm/staff/${leadId}/day_end`, { at: new Date(Date.now() + 3.6e6).toISOString() });
ok(r.s === 400, 'закрыть день временем из будущего нельзя', r);
r = await os(manager, 'POST', `crm/staff/${leadId}/day_end`, { at: new Date().toISOString() });
ok(r.d.ok, 'менеджер закрыл забытый день', r);
r = await os(manager, 'POST', `crm/staff/${leadId}/day_end`, { at: new Date().toISOString() });
ok(r.s === 409 && r.d.error === 'closed', 'второй раз — «уже закрыт»', r);
r = await os(owner, 'GET', 'crm/staff');
ok(r.d.staff.find((s) => s.id === leadId).day_open === false, 'день закрыт', '');

console.log('8. Выгрузки CSV');
r = await fetch(`${B}/api/os/crm/export/payments.csv?from=${day(-1)}&to=${today}`, { headers: { cookie: owner.h() } });
let buf = new Uint8Array(await r.arrayBuffer()), txt = new TextDecoder().decode(buf);
ok(r.status === 200 && /text\/csv/.test(r.headers.get('content-type')) && /attachment; filename="melbus-payments-/.test(r.headers.get('content-disposition')) && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, 'payments.csv: файл, UTF-8 с BOM', r.status);
ok(txt.split('\r\n')[0].includes('Дата;Заказ;Клиент') && txt.includes(`${jobA};`) && txt.includes('500,00'), 'payments.csv: разделитель «;», суммы в zł с запятой', txt.slice(0, 200));
r = await fetch(`${B}/api/os/crm/export/payroll.csv`, { headers: { cookie: manager.h() } });
ok(r.status === 403, 'payroll.csv менеджеру закрыт', r.status);
r = await fetch(`${B}/api/os/crm/export/expenses.csv`, { headers: { cookie: manager.h() } });
ok(r.status === 403, 'expenses.csv менеджеру закрыт', r.status);
r = await fetch(`${B}/api/os/crm/export/payroll.csv?from=${day(-1)}&to=${today}`, { headers: { cookie: owner.h() } }); txt = await r.text();
ok(r.status === 200 && txt.includes('Андрей Бригадир') && txt.includes('50,00'), 'payroll.csv владельцу', txt.slice(0, 200));
r = await fetch(`${B}/api/os/crm/export/jobs.csv`, { headers: { cookie: manager.h() } }); txt = await r.text();
ok(r.status === 200 && txt.includes(jobA) && !txt.includes('Прибыль'), 'jobs.csv менеджеру — без прибыли', txt.split('\r\n')[0]);
r = await fetch(`${B}/api/os/crm/export/jobs.csv`, { headers: { cookie: owner.h() } }); txt = await r.text();
ok(txt.split('\r\n')[0].endsWith('Прибыль, zł'), 'jobs.csv владельцу — с прибылью', txt.split('\r\n')[0]);
r = await fetch(`${B}/api/os/crm/export/leads.csv`, { headers: { cookie: owner.h() } }); txt = await r.text();
ok(r.status === 200 && txt.includes(lead1) && txt.includes('price'), 'leads.csv', txt.slice(0, 120));
r = await fetch(`${B}/api/os/crm/export/expenses.csv`, { headers: { cookie: owner.h() } });
ok(r.status === 200 && (await r.text()).includes('Парковка'), 'expenses.csv', r.status);
r = await fetch(`${B}/api/os/crm/export/secrets.csv`, { headers: { cookie: owner.h() } });
ok(r.status === 404, 'неизвестная выгрузка — 404', r.status);
r = await fetch(`${B}/api/os/crm/export/payments.csv`);
ok(r.status === 401, 'выгрузка без входа — 401', r.status);

console.log('9. Кабинет клиента: сообщения, перенос, заметка, коробки, рекламация, протокол');
r = await os(null, 'GET', `t/${tokA}?lang=uk`);
ok(r.d.job.status === 'done' && r.d.job.can_claim === true && r.d.job.claim_until && r.d.job.protocol === true && r.d.job.deposit_paid === 30000 && r.d.job.boxes.length === 3, 'кабинет после приёмки: можно подать рекламацию, есть протокол', { s: r.d.job.status, c: r.d.job.can_claim });
r = await fetch(`${B}/api/os/t/${tokA}/message`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'привет' }) });
ok(r.status === 403, 'сообщение без x-mos — отказ', r.status);
r = await os(null, 'POST', `t/${tokA}/message`, { text: 'Коли приїде фактура?' });
ok(r.d.ok && (await waitSent(GROUP, 'Сообщение клиента')).some((m) => m.body.text.includes('Коли приїде фактура?') && m.body.text.includes(jobA)), 'сообщение менеджеру → журнал и группа', r);
r = await os(null, 'POST', `t/${tokA}/message`, { text: '' });
ok(r.s === 400, 'пустое сообщение — отказ', r);
for (let i = 0; i < 4; i++) r = await os(null, 'POST', `t/${tokA}/message`, { text: `ещё ${i}` });
ok(r.d.ok, '5 сообщений в час — можно', r);
r = await os(null, 'POST', `t/${tokA}/message`, { text: 'шестое' });
ok(r.s === 429 && r.d.error === 'limit', '6-е сообщение за час — 429 limit', r);
r = await os(null, 'POST', `t/${tokB}/message`, { kind: 'reschedule', date: day(5), text: 'Ключи дадут позже' });
ok(r.d.ok && (await waitSent(GROUP, 'просит перенести переезд')).some((m) => m.body.text.includes(dmy(day(5))) && m.body.text.includes(jobB)), 'просьба о переносе с датой → группа', r);
const msgB = r.d.id;
r = await os(null, 'GET', `t/${tokA}`);
ok(r.d.job.messages.length === 5 && r.d.job.messages.every((m) => m.seen === 0), 'клиент видит свои сообщения', r.d.job.messages?.length);
r = await os(owner, 'GET', 'crm/msgs?open=1');
ok(r.d.msgs.some((m) => m.id === msgB && m.kind === 'reschedule' && m.date === day(5)), 'Пульт: непрочитанные сообщения клиентов', r.d.msgs?.length);
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.attention.client_msgs.some((m) => m.id === msgB), '«Требует внимания»: сообщение клиента', '');
r = await os(manager, 'POST', `crm/msgs/${msgB}/seen`, {});
r = await os(owner, 'GET', 'crm/msgs?open=1');
ok(!r.d.msgs.some((m) => m.id === msgB), 'сообщение отмечено прочитанным', '');
r = await os(null, 'POST', `t/${tokB}/note`, { from: 'Домофон 12, код 3456', to: 'Встать у шлагбаума' });
ok(r.d.ok, 'заметка клиента для бригады', r);
r = await os(driver, 'GET', `app/job/${jobB}`);
ok(r.d.job.from.client_note === 'Домофон 12, код 3456' && r.d.job.to.client_note === 'Встать у шлагбаума' && r.d.job.from.access_notes === null, 'бригада видит заметку клиента (отдельно от заметок менеджера)', r.d.job?.from);
r = await os(null, 'POST', `t/${tokA}/note`, { from: 'поздно' });
ok(r.s === 409 && r.d.error === 'closed', 'заметка после завершения — отказ', r);
r = await os(null, 'POST', `t/${tokA}/box/${codes[1]}/unpack`, {});
ok(r.s === 409 && r.d.error === 'box_not_delivered', 'коробку, которую не привезли, распаковать нельзя', r);
r = await os(null, 'POST', `t/${tokA}/box/${codes[0]}/unpack`, {});
ok(r.d.ok && r.d.status === 'unpacked', '«Распаковал»', r);
r = await os(null, 'GET', `t/${tokA}`);
ok(r.d.job.boxes.find((b) => b.code === codes[0]).status === 'unpacked' && r.d.job.boxes.find((b) => b.code === codes[0]).unpacked_at, 'в кабинете коробка распакована', '');
r = await os(null, 'POST', `t/${tokA}/box/${codes[0]}/unpack`, { undo: true });
ok(r.d.status === 'unloaded', 'отметку можно снять: коробка возвращается туда, где была («выгружена»)', r);
r = await os(null, 'POST', `t/${tokB}/box/${codes[0]}/unpack`, {});
ok(r.s === 404, 'чужая коробка — 404', r);

const claimPh = uuid();
r = await os(null, 'PUT', `t/${tokB}/photo/${uuid()}`, webp, { 'content-type': 'image/webp' });
ok(r.s === 409 && r.d.error === 'claim_closed', 'фото к рекламации до начала переезда — отказ', r);
r = await os(null, 'PUT', `t/${tokA}/photo/${claimPh}`, webp, { 'content-type': 'image/webp' });
ok(r.d.ok && r.d.sha256, 'клиент загрузил фото', r);
r = await os(null, 'PUT', `t/${tokA}/photo/${claimPh}`, new Uint8Array(10), { 'content-type': 'text/plain' });
ok(r.s === 415, 'не картинка — отказ', r);
r = await os(null, 'POST', `t/${tokB}/claim`, { text: 'Ещё не переезжали' });
ok(r.s === 409 && r.d.error === 'claim_early', 'рекламация до переезда — отказ', r);
r = await os(null, 'POST', `t/${tokA}/claim`, { text: 'ой' });
ok(r.s === 400, 'слишком короткая рекламация — отказ', r);
r = await os(null, 'POST', `t/${tokA}/claim`, { text: 'Подряпали стіл під час розвантаження', photos: [claimPh, sigA], kind: 'damage' });
ok(r.d.ok && r.d.id, 'рекламация принята', r); const claimId = r.d.id;
ok((await waitSent(GROUP, 'Рекламация от клиента')).some((m) => m.body.text.includes('Подряпали стіл') && m.body.text.includes('Фото: 1')), 'рекламация → группа (чужое фото не прикрепилось)', '');
r = await os(null, 'GET', `t/${tokA}`);
ok(r.d.job.claims.length === 1 && r.d.job.claims[0].status === 'new' && r.d.job.claims[0].photos.join() === claimPh && !r.d.job.photos.some((p) => p.id === claimPh), 'клиент видит рекламацию со статусом и фото (не в общей галерее)', r.d.job.claims);
r = await fetch(`${B}/api/os/media/${claimPh}?k=${tokA}`);
ok(r.status === 200, 'фото рекламации открывается по токену', r.status);
r = await os(owner, 'GET', 'crm/incidents?source=client&status=open');
const inc = r.d.incidents?.find((i) => i.id === claimId);
ok(inc && inc.status === 'new' && inc.photos.length === 1 && inc.client && inc.job_id === jobA, 'Пульт → «Рекламации»: новая, с фото и клиентом', inc);
r = await os(owner, 'GET', `crm/jobs/${jobA}`);
ok(r.d.job.photos.find((p) => p.id === claimPh)?.kind === 'claim' && r.d.job.incidents.some((i) => i.id === claimId && i.source === 'client'), 'в карточке заказа фото вида claim и рекламация', '');
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.attention.claims.some((x) => x.id === claimId) && r.d.incidents.some((i) => i.id === claimId), '«Требует внимания»: новая рекламация', '');
r = await os(manager, 'PATCH', `crm/incidents/${claimId}`, { status: 'work', client_text: 'Розбираємося, зателефонуємо завтра', amount: 10000 });
r = await os(null, 'GET', `t/${tokA}`);
ok(r.d.job.claims[0].status === 'work' && r.d.job.claims[0].client_text.startsWith('Розбираємося') && r.d.job.claims[0].amount === 10000, 'клиент видит статус и ответ', r.d.job.claims[0]);
r = await os(owner, 'PATCH', `crm/incidents/${claimId}`, { resolution: 'Компенсация 100 zł', resolved: true });
r = await os(owner, 'GET', 'crm/incidents?status=done');
ok(r.d.incidents.find((i) => i.id === claimId)?.resolved_at && r.d.incidents.find((i) => i.id === claimId).resolution, 'старый вид { resolved: true } = статус «решена»', '');
r = await os(owner, 'PATCH', `crm/incidents/${claimId}`, { status: 'weird' });
ok(r.s === 400, 'неизвестный статус — отказ', r);
r = await os(owner, 'POST', 'crm/incidents', { job: jobB, kind: 'client', text: 'Клиент звонил: просит бригаду без запаха табака', severity: 1 });
ok(r.d.ok, 'происшествие вручную из Пульта', r);
r = await os(owner, 'GET', `crm/incidents?job=${jobB}`);
ok(r.d.incidents[0]?.source === 'office' && r.d.incidents[0].status === 'new', 'источник «офис»', r.d.incidents);
r = await os(lead, 'GET', 'crm/incidents');
ok(r.s === 403, 'бригаде «Рекламации» закрыты', r);
for (let i = 0; i < 5; i++) r = await os(null, 'PUT', `t/${tokA}/photo/${uuid()}`, webp, { 'content-type': 'image/webp' });
ok(r.d.ok, '5 фото без рекламации — можно', r);
r = await os(null, 'PUT', `t/${tokA}/photo/${uuid()}`, webp, { 'content-type': 'image/webp' });
ok(r.s === 429 && r.d.error === 'limit', '6-е неприкреплённое фото — 429 limit', r);
for (let i = 0; i < 2; i++) r = await os(null, 'POST', `t/${tokA}/claim`, { text: `Ещё одно замечание ${i}` });
ok(r.d.ok, '3 рекламации в сутки — можно', r);
r = await os(null, 'POST', `t/${tokA}/claim`, { text: 'Четвёртая за сутки' });
ok(r.s === 429 && r.d.error === 'limit', '4-я рекламация за сутки — 429 limit', r);

r = await os(null, 'GET', `t/${tokA}/protocol?lang=uk`);
const P = r.d.protocol;
ok(r.d.ok && P.handover.signature === sigA && P.handover.name === 'Олена' && P.boxes.total === 3 && P.boxes.delivered === 1 && P.payments.length === 2 && P.total === 150000 && P.due === 70000 && P.company.nip && P.items[0].name, 'протокол приёмки: подпись, коробки, оплаты, итог, реквизиты', P);
ok(P.remarks.length === 3 && P.remarks.every((x) => x.source === 'client') && !JSON.stringify(P).includes(ph(6, 2)), 'протокол клиента: только его рекламации, без телефонов бригады', P.remarks);
r = await fetch(`${B}/api/os/media/${sigA}?k=${tokA}&sig=1`);
ok(r.status === 200, 'своя подпись для протокола (&sig=1) — отдаётся', r.status);
r = await fetch(`${B}/api/os/media/${sigA}?k=${tokA}`);
ok(r.status === 404, 'подпись без &sig=1 — по-прежнему нет', r.status);
r = await fetch(`${B}/api/os/media/${sigA}?k=${tokB}&sig=1`);
ok(r.status === 404, 'подпись по чужому токену — нет', r.status);
r = await os(null, 'GET', `t/${tokB}/protocol`);
ok(r.s === 409 && r.d.error === 'not_ready', 'протокола до приёмки нет', r);
r = await os(manager, 'GET', `crm/jobs/${jobA}/protocol`);
ok(r.d.ok && r.d.protocol.handover.name === 'Олена', 'протокол в Пульте', r);
r = await os(null, 'GET', `t/${'x'.repeat(24)}/protocol`);
ok(r.s === 404, 'чужой токен — 404', r);
r = await os(null, 'POST', `t/${tokA}/rate`, { rating: 4, comment: 'Добре' });
ok(r.d.ok, 'оценка клиента', r);

// временный сбой в середине пачки: события того же заказа ждут, другие — идут (сбой подставной, только с OS_TEST=1)
{
  const a = E('van_check', { van: 'v_nope', ok: [], __fail: true }, null), b = E('van_check', { van: 'v_nope', ok: [] }, null), c = E('stage_start', { stage: 1 }, jobA);
  r = await os(lead, 'POST', 'app/sync', { events: [a, b, c] });
  const res = (id) => r.d.results.find((x) => x.id === id);
  ok(res(a.id)?.error === 'server' && !res(b.id) && !!res(c.id) && r.d.more === true, 'сбой в пачке: событие — «повторить», следующее той же очереди ждёт, другой заказ идёт, more: true', r.d);
  r = await os(lead, 'POST', 'app/sync', { events: [{ ...a, p: { van: 'v_nope', ok: [] } }, b] });
  ok(r.d.results.length === 2 && r.d.results.every((x) => x.error && x.error !== 'server') && r.d.more === false, 'повтор после сбоя: оба события обработаны по порядку', r.d);
}

console.log('10. Бусы: сроки');
r = await os(owner, 'PATCH', `crm/vans/${van}`, { insp_until: day(5), service_note: 'Замена масла на 130 000' });
ok(r.d.ok, 'бус: правка только переданных полей', r);
r = await os(owner, 'GET', 'crm/vans');
const vv = r.d.vans.find((v) => v.id === van);
ok(vv.attn === true && vv.due[0].kind === 'insp' && vv.due[0].days === 5 && vv.name === `Бус ${R}` && vv.odometer === 123456, 'техосмотр через 5 дней → «требует внимания»; остальные поля целы', vv);
r = await os(owner, 'PATCH', `crm/vans/${van}`, { oc_until: 'завтра' });
ok(r.s === 400, 'неверная дата — отказ', r);
r = await os(owner, 'GET', 'crm/dash');
ok(r.d.attention.vans.some((v) => v.id === van && v.kind === 'insp'), '«Требует внимания»: срок буса', r.d.attention.vans);

console.log('11. Планировщик (время подставное — только с OS_TEST=1)');
r = await os(manager, 'POST', 'crm/tick', {});
ok(r.s === 403, 'планировщик запускает только владелец', r);
r = await os(owner, 'POST', 'crm/tick', {});
ok(r.d.ok && r.d.ran && typeof r.d.ran.offers_expired === 'number', 'запуск сейчас: отчёт по шагам', r.d);
const D = day(400 + Math.floor(Math.random() * 2000)), D1 = day(1, new Date(`${D}T12:00:00Z`));
await os(driver, 'POST', 'app/tg/link', {}).then((x) => priv(CH.driver, `/start ${/start=(s_\w+)/.exec(x.d.url)[1]}`, 'pl'));
ok((await waitSent(CH.driver, 'Gotowe, Olek')).length === 1, 'водитель привязал Telegram (pl)', '');
r = await os(owner, 'POST', 'crm/jobs', { client: { name: `Zofia ${R}`, phone: ph(5, 5), lang: 'pl' }, level: 2, date: D1, window: '7:30–8:00', price: 70000, deposit: 20000, move: { ...mv, level: 2 } }); const jobT = r.d.id;
await os(owner, 'PUT', `crm/jobs/${jobT}/crew`, { crew: [{ staff_id: driverId, role: 'driver', van_id: van }] });
r = await os(owner, 'GET', `crm/jobs/${jobT}`); const tokT = r.d.job.track_token;
await os(null, 'POST', `t/${tokT}/tg`, {}).then((x) => priv(CH.clientT, `/start ${/start=(c_\w+)/.exec(x.d.url)[1]}`));
ok((await waitSent(CH.clientT, 'Gotowe!')).length === 1, 'клиент заказа T привязал Telegram', '');
// напоминания прошлых запусков этой проверки снимаем — в сводке показываются первые 15
for (const l of (await os(owner, 'GET', 'crm/leads')).d.leads.filter((x) => x.next_at && String(x.name).startsWith('Будущий '))) await os(owner, 'PATCH', `crm/leads/${l.id}`, { next_at: '' });
r = await os(owner, 'POST', 'crm/leads', { name: `Будущий ${R}`, phone: ph(5, 6), next_at: D, next_note: 'Обещал решить' });
r = await api(owner, 'POST', '/api/offer/create', { quoteId: siteLead, lang: 'pl', name: `Jan ${R}`, phone: ph(5, 9), date: day(3), window: '8:00–9:00', move: { level: 2, from: { place: 'Warszawa, Wola' }, to: { place: 'Warszawa, Ursus' }, list: [{ id: 'sofa', n: 1 }] } });
ok(r.d.ok, 'оферта для проверки срока', r);
await os(owner, 'PATCH', `crm/vans/${van}`, { insp_until: day(10, new Date(`${D}T12:00:00Z`)), oc_until: null });
let before = (await calls()).length;
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T09:00:00Z` });
// «Мало на складе» шлётся один раз на позицию. Если проверка идёт дольше 10 минут, обычный (ленивый) запуск планировщика успевает
// отправить его раньше подставного — тогда здесь stock = 0, а сообщение уже лежит в группе. Оба случая — норма.
const stockEarlier = sent(await calls(), GROUP, 'Мало на складе').some((m) => m.body.text.includes('Коробка белая MELBUS'));
ok(r.d.ok && r.d.ran.morning === 1 && r.d.ran.vans >= 1 && (r.d.ran.stock >= 1 || stockEarlier) && r.d.ran.offers_expired >= 1, 'утро: сводка, срок буса, склад, просроченные оферты', r.d.ran);
c = (await calls()).slice(before);
ok(sent(c, GROUP, '☀️ Сегодня').some((m) => m.body.text.includes(`Будущий ${R}`) && m.body.text.includes('Обещал решить')), 'утренняя сводка «кому перезвонить» — в группе', sent(c, GROUP).map((m) => m.body.text.slice(0, 80)));
ok(sent(c, GROUP, 'техосмотр до').some((m) => m.body.text.includes('Осталось 10 дн.')) && (stockEarlier || sent(c, GROUP, 'Мало на складе').some((m) => m.body.text.includes('Коробка белая MELBUS'))), 'сроки буса и «мало на складе» — в группе', '');
r = await os(owner, 'GET', `crm/offers?status=expired`);
ok(r.d.offers.some((o) => o.id === siteLead), 'оферта с вышедшим сроком → expired', r.d.offers?.length);
before = (await calls()).length;
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T09:30:00Z` });
ok(r.d.ran.morning === 0 && r.d.ran.vans === 0 && r.d.ran.stock === 0 && (await calls()).length === before, 'повторный запуск ничего не шлёт второй раз', r.d.ran);
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T18:30:00Z` });
ok(r.d.ran.remind === 2 && r.d.ran.summary === 1, 'вечер: напоминания бригаде и клиенту, сводка на завтра', r.d.ran);
c = (await calls()).slice(before);
ok(sent(c, CH.driver, `Jutro zlecenie ${jobT}`).some((m) => m.body.text.includes('7:30–8:00') && m.body.text.includes('Olek Kierowca')) && sent(c, CH.clientT, 'jutro Twoja przeprowadzka').some((m) => m.body.text.includes(`#${tokT}`)), 'напоминания на языке получателя: водителю и клиенту (pl)', sent(c, CH.driver).map((m) => m.body.text));
ok(sent(c, GROUP, `Завтра, ${dmy(D1)}`).some((m) => m.body.text.includes(jobT) && m.body.text.includes('нет задатка') && m.body.text.includes('Olek Kierowca')), 'сводка на завтра: заказ, бригада, «нет задатка»', sent(c, GROUP).map((m) => m.body.text));
before = (await calls()).length;
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T19:00:00Z` });
ok(r.d.ran.remind === 0 && r.d.ran.summary === 0 && (await calls()).length === before, 'вечерний повтор — тишина', r.d.ran);
await os(driver, 'POST', 'app/sync', { events: [E('day_start', { consent: true }, null, `${D}T15:00:00Z`)] });
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T21:30:00Z` });
ok(r.d.ran.day_open === 1 && (await waitSent(CH.driver, 'Dzień pracy nie został zamknięty')).length === 1, 'после 22:00: «день не закрыт» — сотруднику лично', r.d.ran);
r = await os(owner, 'POST', 'crm/tick', { now: `${D}T21:45:00Z` });
ok(r.d.ran.day_open === 0, '«день не закрыт» — один раз', r.d.ran);
// утро дня переезда: вечером напоминали → утром молчим; заказу, про который вечером не напоминали, — «сегодня»
const D5 = day(5, new Date(`${D}T12:00:00Z`));
r = await os(owner, 'POST', 'crm/jobs', { client: { name: `Ewa ${R}`, phone: ph(5, 7), lang: 'pl' }, level: 2, date: D5, window: '10:00–11:00', price: 60000, move: { ...mv, level: 2 } }); const jobU = r.d.id;
await os(owner, 'PUT', `crm/jobs/${jobU}/crew`, { crew: [{ staff_id: driverId, role: 'driver', van_id: van }] });
r = await os(owner, 'POST', 'crm/tick', { now: `${D1}T09:00:00Z` });
ok(r.d.ran.remind_today === 0, 'утром дня переезда повторного напоминания нет (вечером уже было)', r.d.ran);
r = await os(owner, 'POST', 'crm/tick', { now: `${D5}T09:00:00Z` });
ok(r.d.ran.remind_today === 1 && (await waitSent(CH.driver, `Dziś zlecenie ${jobU}`)).length === 1, 'вечером никто не заходил → напоминание утром: «сегодня»', r.d.ran);
r = await os(owner, 'POST', 'crm/tick', { now: 'not-a-date' });
ok(r.s === 403, 'неверное время — отказ', r);
r = await os(owner, 'GET', 'crm/settings');
ok(Date.now() - Date.parse(r.d.last_tick) < 60e3, 'в настройках — «последний запуск»', r.d.last_tick);

console.log('12. Telegram: /stop и заблокированный бот');
await priv(CH.clientT, '/stop');
ok((await waitSent(CH.clientT, 'Powiadomienia wyłączone')).length === 1, '/stop: ответ на языке клиента', '');
r = await os(null, 'GET', `t/${tokT}`);
ok(r.d.job.tg === false, 'клиент отвязан', r.d.job.tg);
await tg('/_block', { chat_id: CH.lead });
r = await os(owner, 'PATCH', `crm/jobs/${jobC}`, { window: '15:00–16:00' });
for (let i = 0; i < 30 && (await os(lead, 'GET', 'me')).d.me.tg; i++) await sleep(100);
r = await os(lead, 'GET', 'me');
ok(r.d.me.tg === false, 'бот заблокирован (403) → чат сотрудника отвязан', r.d.me);
r = await os(lead, 'DELETE', 'app/tg/link');
ok(r.d.ok, 'сотрудник может отвязать Telegram сам', r);

console.log('13. RODO: забыть клиента');
r = await os(manager, 'POST', `crm/clients/${clientA}/forget`, {});
ok(r.s === 403, '«забыть клиента» — только владелец', r);
await os(owner, 'PUT', `crm/jobs/${jobA}/addresses`, { from: { address: 'ul. Testowa 5 m. 7, Warszawa', floor: 2, lift: true, access_notes: 'код 1234' } });
r = await os(owner, 'POST', `crm/clients/${clientA}/forget`, {});
ok(r.d.ok && r.d.jobs === 1 && r.d.photos === 8, 'клиент забыт: все 8 фото заказа удалены (подпись, коробка, 6 фото клиента)', r);
r = await os(owner, 'GET', `crm/clients/${clientA}`);
ok(r.d.client.name === 'Клиент удалён' && r.d.client.phone === null && r.d.client.forgotten_at && r.d.client.jobs_list[0].price === 150000, 'имя и телефон стёрты, заказ и суммы остались', r.d.client);
r = await fetch(`${B}/api/os/media/${claimPh}?k=${tokA}`);
ok(r.status === 404, 'фото клиента больше нет', r.status);
r = await os(owner, 'GET', `crm/jobs/${jobA}`);
ok(r.d.job.photos.length === 0 && r.d.job.total === 150000 && r.d.job.paid === 80000 && !JSON.stringify(r.d.job).includes(ph(5, 2)) && !JSON.stringify(r.d.job).includes('Олена'), 'в заказе нет имени, телефона и фото; деньги на месте', '');
ok(r.d.job.from.address === '' && r.d.job.from.access_notes === null && r.d.job.to.address === 'Warszawa, Bemowo', 'улица, дом и код домофона стёрты; район из подсказок остался', r.d.job.from);
r = await os(owner, 'PATCH', `crm/clients/${clientA}`, { name: 'Назад' });
ok(r.s === 404, 'забытого клиента править нельзя', r);

await budget();

console.log(fails ? `\nОШИБОК: ${fails} из ${total}` : `\nВСЁ ОК (${total})`);
process.exit(fails ? 1 : 0);
