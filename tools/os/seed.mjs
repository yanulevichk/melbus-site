// MELBUS OS — демо-данные для проверки приложений на своём компьютере (НЕ для рабочей базы).
// Сервер на :8788 с ПУСТОЙ базой и TEAM_KEY=test-team-key-123 (docs/crm/API.md) → node tools/os/seed.mjs [http://localhost:8788]
// Создаёт: владельца (+48500100200 / password123), менеджера (+48500100201 / password123), бригаду с PIN 1111/2222/3333/4444,
// 2 буса, 5 заявок, 3 заказа (сегодня в работе, завтра, послезавтра), коробки, фото, доп. работу. Печатает ссылки клиента.
// Этап 2: ДЕМО-настройки фирмы (телефон, счёт — не настоящие), склад с движениями, расход, наличные у бригадира, заявка
// «перезвонить сегодня», просьба о выходном, бус с техосмотром через 10 дней и нехваткой снаряжения, сообщение и рекламация клиента.
// Telegram здесь не подключается (чтобы случайно не тронуть настоящего бота) — для него есть tools/os/e2e2.mjs с поддельным Telegram.
import { readFileSync } from 'node:fs';
const B = process.argv[2] || 'http://localhost:8788';
const jar = () => { const c = {}; return { h: () => Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '), set(r) { for (const s of r.headers.getSetCookie?.() || []) { const [kv] = s.split(';'); const i = kv.indexOf('='); c[kv.slice(0, i)] = kv.slice(i + 1); } } }; };
async function api(j, method, path, body, h = {}) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', 'x-mos': '1', ...(j ? { cookie: j.h() } : {}), ...h }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) });
  j?.set(r);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(d)}`);
  return d;
}
/** события уходят пачками по 8; что сервер не успел обработать (в ответе more: true) — досылается следующим запросом, как это делает приложение */
async function syncAll(j, events) {
  const res = new Map(); let rest = [...events];
  for (let i = 0; i < 60 && rest.length; i++) {
    const r = await api(j, 'POST', '/api/os/app/sync', { events: rest.slice(0, 8) });
    const got = r.results || [];
    if (!got.length) break;
    for (const x of got) res.set(x.id, x);
    rest = rest.filter((e) => !res.has(e.id));
  }
  return events.map((e) => res.get(e.id)).filter(Boolean);
}
const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(Date.now() + n * 864e5));
const owner = jar();
await api(owner, 'POST', '/api/os/auth/setup', { key: 'test-team-key-123', name: 'Эдгар (владелец)', phone: '500100200', password: 'password123' });
await api(owner, 'POST', '/api/os/crm/staff', { name: 'Ольга (менеджер)', phone: '500100201', role: 'manager', secret: 'password123', lang: 'ru' });
const S = {};
for (const [k, name, phone, role, pin, lang] of [['lead', 'Андрей Коваль', '600111222', 'lead', '1111', 'ru'], ['mover', 'Максим Бондар', '600111333', 'mover', '2222', 'uk'],
  ['packer', 'Ihor Melnyk', '600111444', 'packer', '3333', 'pl'], ['driver', 'Олег Савчук', '600111555', 'driver', '4444', 'ru']])
  S[k] = (await api(owner, 'POST', '/api/os/crm/staff', { name, phone, role, secret: pin, lang })).id;
const v1 = (await api(owner, 'POST', '/api/os/crm/vans', { name: 'Бус 1', plate: 'WX 1234A' })).id;
const v2 = (await api(owner, 'POST', '/api/os/crm/vans', { name: 'Бус 2', plate: 'WX 5678B' })).id;

const moves = [
  { name: 'Анна Ковальская', phone: '512345678', lang: 'ru', date: day(0), comment: 'Кот в переноске. Домофон 24.',
    move: { level: 3, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 4, lift: true, door: 1 },
      list: [{ id: 'bed', n: 1, sel: { bedS: 2, bedT: 1 } }, { id: 'ward', n: 2, sel: { wardW: 1, wardH: 1 } }, { id: 'sofa', n: 1 }, { id: 'fridge', n: 1 }, { id: 'tv', n: 1 }],
      extras: { tvOn: 1, holes: 2 }, boxes: 30, unpack: true } },
  { name: 'Tomasz Nowak', phone: '600300400', lang: 'pl', date: day(1), comment: '',
    move: { level: 2, from: { place: 'Warszawa, Praga-Południe', floor: 3, lift: false }, to: { place: 'Warszawa, Bielany', floor: 1, lift: false }, list: [{ id: 'washer', n: 1 }, { id: 'sofa', n: 1 }], boxes: 15 } },
  { name: 'Olena Shevchenko', phone: '730200100', lang: 'uk', date: day(2), comment: 'Піаніно!',
    move: { level: 3, from: { place: 'Warszawa, Wola', floor: 5, lift: true }, to: { place: 'Piaseczno', floor: 0, lift: false, house: 2 }, list: [{ id: 'bed', n: 2 }, { id: 'ward', n: 1 }], boxes: 25 } },
  { name: 'John Smith', phone: '+447700900123', lang: 'en', date: day(9), comment: 'Moving to Kraków', move: { level: 2, from: { place: 'Warszawa, Ursynów', floor: 1, lift: true }, to: { place: 'Kraków', floor: 2, lift: true }, list: [{ id: 'bed', n: 1 }], boxes: 10 } },
  { name: 'Marek', phone: '501501501', lang: 'pl', date: day(14), comment: 'Tylko kanapa', move: { level: 1, hours: 3, from: { place: 'Warszawa, Wola' }, to: { place: 'Warszawa, Żoliborz' } } },
];
const leads = [];
for (const m of moves) leads.push((await api(null, 'POST', '/api/quote', { ...m, t: Date.now() - 60000 })).id);
await api(owner, 'PATCH', `/api/os/crm/leads/${leads[3]}`, { status: 'contacted', note: 'Перезвонить в понедельник' });
await api(owner, 'POST', '/api/os/crm/leads', { name: 'Pani Ewa', phone: '609000111', source: 'instagram', note: 'Переезд офиса, 8 столов', wish_date: day(20) });

const tracks = [];
const jobs = [];
for (const i of [0, 1, 2]) {
  const m = moves[i];
  const o = await api(owner, 'POST', '/api/offer/create', { quoteId: leads[i], lang: m.lang, name: m.name, phone: m.phone, date: m.date, window: ['8:00–9:00', '9:00–10:00', '15:30–16:00'][i], move: m.move });
  const u = new URL(o.url);
  const a = await api(null, 'POST', '/api/offer/accept', { id: u.searchParams.get('id'), s: u.searchParams.get('s'), agree: true });
  tracks.push(a.track);
}
for (const j of (await api(owner, 'GET', `/api/os/crm/jobs?from=${day(0)}&to=${day(2)}`)).jobs) jobs.push(j.id);
await api(owner, 'PUT', `/api/os/crm/jobs/${jobs[0]}/crew`, { crew: [{ staff_id: S.lead, role: 'lead', van_id: v1 }, { staff_id: S.mover, role: 'mover', van_id: v1 }, { staff_id: S.packer, role: 'packer', van_id: v2 }, { staff_id: S.driver, role: 'driver', van_id: v2 }] });
await api(owner, 'PUT', `/api/os/crm/jobs/${jobs[1]}/crew`, { crew: [{ staff_id: S.lead, role: 'lead', van_id: v1 }, { staff_id: S.mover, role: 'mover', van_id: v1 }] });
await api(owner, 'POST', `/api/os/crm/jobs/${jobs[0]}/payments`, { kind: 'deposit', method: 'blik', amount: 78000 });

// заказ сегодня: бригада в работе — шаги 1–3 готовы, идёт упаковка, 12 коробок, 2 фото
const crew = jar();
await api(crew, 'POST', '/api/os/auth/login', { phone: '600111222', secret: '1111' });
const img = new Uint8Array(readFileSync(new URL('./sample-box.webp', import.meta.url)));
const photo = async (kind, stage, box) => { const id = crypto.randomUUID(); await api(crew, 'PUT', `/api/os/app/photo/${id}?job=${jobs[0]}&stage=${stage}&kind=${kind}${box ? `&box=${box}` : ''}`, img, { 'content-type': 'image/webp' }); await api(crew, 'PUT', `/api/os/app/photo/${id}?job=${jobs[0]}&thumb=1`, img, { 'content-type': 'image/webp' }); return id; };
const t0 = Date.now() - 3 * 3.6e6;
let k = 0;
const E = (type, p = {}, job = jobs[0]) => ({ id: crypto.randomUUID(), type, job, at: new Date(t0 + (k++) * 6e5).toISOString(), lat: 52.19, lng: 21.02, acc: 12, p });
const ev = [E('day_start', { consent: true }, null)];
for (const n of [1, 2, 3]) ev.push(E('stage_start', { stage: n }), E('stage_done', { stage: n, checklist: [0, 1, 2] }));
ev.push(E('stage_start', { stage: 4 }));
const rooms = ['kitchen', 'kitchen', 'kitchen', 'kitchen', 'bed', 'bed', 'living', 'living', 'living', 'kids', 'bath', 'hall'];
const what = ['Тарелки', 'Кастрюли', 'Бокалы', 'Специи', 'Постельное', 'Одежда', 'Книги', 'Игры', 'Декор', 'Игрушки', 'Полотенца', 'Обувь'];
const codes = (await api(owner, 'POST', '/api/os/crm/labels', { count: 40 })).codes;
rooms.forEach((r, i) => ev.push(E('box_pack', { code: codes[i], room: r, contents: what[i], fragile: i === 2, first_night: i === 4 })));
await syncAll(crew, ev);
await photo('before', 3); await photo('parking', 2); await photo('box', 4, codes[0]); await photo('box', 4, codes[2]);
const items = (await api(crew, 'GET', `/api/os/app/job/${jobs[0]}`)).job.items;
await syncAll(crew, [E('item_step', { item: items[0].id, step: 1 }), E('item_step', { item: items[1].id, step: 2 }),
  E('change_propose', { cid: crypto.randomUUID(), extra: 'junk', qty: 1 })]);
await api(owner, 'POST', `/api/os/crm/jobs/${jobs[0]}/changes`, { title: 'Поднять пианино на 4 этаж без лифта', price: 40000 });

/* ---------- этап 2 ---------- */
// настройки фирмы — ДЕМО (не настоящие контакты): чтобы в кабинете клиента и приложениях были видны блоки контактов и задатка
await api(owner, 'PATCH', '/api/os/crm/settings', { company: { name: 'MELBUS (демо)', phone: '500 000 000', whatsapp: '500 000 000', email: 'demo@example.com' },
  pay: { account: 'PL61109010140000071219812874', account_name: 'MELBUS (демо)', blik_phone: '500 000 000', deposit_pct: 20, deposit_min: 20000 },
  review_url: 'https://example.com/review', capacity: { jobs_per_day: 2 } });
// склад: приход, цены и минимумы, списание, одна позиция ниже минимума
const stock = Object.fromEntries((await api(owner, 'GET', '/api/os/crm/stock')).items.map((i) => [i.code, i.id]));
for (const [code, qty, price, min] of [['box_std', 200, 450, 50], ['box_book', 40, 350, 20], ['tape', 24, 900, 6], ['stretch', 8, 2500, 3], ['bubble', 100, 120, 30], ['paper', 15, 600, 5], ['shoe_covers', 30, 80, 20], ['gloves', 6, 700, 10], ['blanket', 24, 6000, 24], ['strap', 12, 3500, 12]]) {
  await api(owner, 'PATCH', `/api/os/crm/stock/${stock[code]}`, { price, min_qty: min });
  await api(owner, 'POST', `/api/os/crm/stock/${stock[code]}/move`, { delta: qty, reason: 'in', note: 'Закупка (демо)' });
}
await api(owner, 'POST', `/api/os/crm/stock/${stock.box_std}/move`, { delta: 6, reason: 'writeoff', note: 'Промокли в гараже' });
await api(owner, 'POST', `/api/os/crm/stock/${stock.blanket}/move`, { reason: 'count', qty: 22, note: 'Пересчёт: двух не хватает' });
// бусы: техосмотр через 10 дней, OC через 4 месяца
await api(owner, 'PATCH', `/api/os/crm/vans/${v1}`, { insp_until: day(10), oc_until: day(120), odometer: 148200, service_note: 'Замена масла на 150 000 км' });
await api(owner, 'PATCH', `/api/os/crm/vans/${v2}`, { insp_until: day(200), oc_until: day(60) });
// бригада: проверка буса с нехваткой, наличные у бригадира, материалы, просьба о выходном (грузчик), согласованный отпуск (упаковщик)
const N = (type, p, job = jobs[0]) => ({ id: crypto.randomUUID(), type, job, at: new Date().toISOString(), p });
await syncAll(crew, [
  N('van_check', { van: v1, odo: 148260, fuel: 2, ok: [0, 1, 2, 3, 5, 6, 7, 8, 10], missing: [4, 9], note: 'Платформу оставили на базе' }, null),
  N('payment', { method: 'cash', amount: 30000, kind: 'extra' }),
  N('materials', { items: [{ code: 'box_std', qty: 12 }, { code: 'tape', qty: 1 }, { code: 'stretch', qty: 1 }] }),
]);
const moverJar = jar();
await api(moverJar, 'POST', '/api/os/auth/login', { phone: '600111333', secret: '2222' });
await syncAll(moverJar, [N('off_ask', { from: day(6), to: day(7), note: 'Сімейні справи' }, null)]);
await api(owner, 'POST', `/api/os/crm/staff/${S.packer}/off`, { from: day(12), to: day(18), kind: 'vacation', note: 'Отпуск' });
// деньги: расход на топливо (общий) и расход заказа; менеджер принял часть наличных
await api(owner, 'POST', '/api/os/crm/expenses', { cat: 'fuel', amount: 28000, van_id: v1, date: day(0), note: 'Orlen (демо)' });
await api(owner, 'POST', '/api/os/crm/expenses', { cat: 'other', amount: 4000, job_id: jobs[0], date: day(0), note: 'Платная парковка' });
await api(owner, 'POST', '/api/os/crm/cash/handover', { staff_id: S.lead, amount: 10000, note: 'Передал в офисе' });
// заявки: «перезвонить сегодня» и на завтра
await api(owner, 'PATCH', `/api/os/crm/leads/${leads[3]}`, { next_at: day(0), next_note: 'Обещал прислать видео квартиры' });
await api(owner, 'PATCH', `/api/os/crm/leads/${leads[4]}`, { next_at: day(1), next_note: 'Уточнить этаж' });
// клиент заказа «сегодня»: заметка для бригады, сообщение менеджеру, рекламация с фото; клиент заказа «завтра» просит перенос
const tok = (t) => t.split('#')[1];
await api(null, 'POST', `/api/os/t/${tok(tracks[0])}/note`, { from: 'Домофон 24, вход со двора', to: 'Бус можно поставить у шлагбаума, код 1590' });
await api(null, 'POST', `/api/os/t/${tok(tracks[0])}/message`, { kind: 'msg', text: 'Можно ли оплатить остаток картой?' });
const claimPhoto = crypto.randomUUID();
await api(null, 'PUT', `/api/os/t/${tok(tracks[0])}/photo/${claimPhoto}`, img, { 'content-type': 'image/webp' });
await api(null, 'PUT', `/api/os/t/${tok(tracks[0])}/photo/${claimPhoto}?thumb=1`, img, { 'content-type': 'image/webp' });
await api(null, 'POST', `/api/os/t/${tok(tracks[0])}/claim`, { kind: 'damage', text: 'На дверце шкафа появилась царапина — посмотрите, пожалуйста.', photos: [claimPhoto] });
await api(null, 'POST', `/api/os/t/${tok(tracks[1])}/message`, { kind: 'reschedule', date: day(4), text: 'Klucze dostanę dopiero w piątek' });

console.log(`Готово. Сервер ${B}
Пульт:   ${B}/team/   владелец +48500100200 / password123 · менеджер +48500100201 / password123
Бригада: ${B}/app/    бригадир 600111222 PIN 1111 · грузчик 600111333 PIN 2222 · упаковщик 600111444 PIN 3333 · водитель 600111555 PIN 4444
Заказы:  ${jobs.join(', ')} (сегодня в работе, завтра, послезавтра)
Клиент (кабинет):
${tracks.map((t) => '  ' + t).join('\n')}
Свободные наклейки: ${codes.slice(12, 16).join(', ')} … (ещё ${codes.length - 16})
QR коробки: ${B}/b/${codes[0]}
Этап 2 (демо): настройки фирмы — НЕ настоящие (тел. 500 000 000); склад с движениями («Перчатки» и «Одеяло» ниже минимума); Бус 1 — техосмотр
через 10 дней и нехватка снаряжения; у бригадира на руках 200 zł наличными; просьба грузчика о выходном; заявка «перезвонить сегодня»;
сообщение и рекламация клиента по заказу ${jobs[0]}, просьба о переносе по заказу ${jobs[1]}. Telegram не подключён.`);
