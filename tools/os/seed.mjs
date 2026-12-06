// MELBUS OS — демо-данные для проверки приложений на своём компьютере (НЕ для рабочей базы).
// Сервер на :8788 с ПУСТОЙ базой и TEAM_KEY=test-team-key-123 (docs/crm/API.md) → node tools/os/seed.mjs [http://localhost:8788]
// Создаёт: владельца (+48500100200 / password123), менеджера (+48500100201 / password123), бригаду с PIN 1111/2222/3333/4444,
// 2 буса, 5 заявок, 3 заказа (сегодня в работе, завтра, послезавтра), коробки, фото, доп. работу. Печатает ссылки клиента.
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
await api(crew, 'POST', '/api/os/app/sync', { events: ev });
await photo('before', 3); await photo('parking', 2); await photo('box', 4, codes[0]); await photo('box', 4, codes[2]);
const items = (await api(crew, 'GET', `/api/os/app/job/${jobs[0]}`)).job.items;
await api(crew, 'POST', '/api/os/app/sync', { events: [E('item_step', { item: items[0].id, step: 1 }), E('item_step', { item: items[1].id, step: 2 }),
  E('change_propose', { cid: crypto.randomUUID(), extra: 'junk', qty: 1 })] });
await api(owner, 'POST', `/api/os/crm/jobs/${jobs[0]}/changes`, { title: 'Поднять пианино на 4 этаж без лифта', price: 40000 });

console.log(`Готово. Сервер ${B}
Пульт:   ${B}/team/   владелец +48500100200 / password123 · менеджер +48500100201 / password123
Бригада: ${B}/app/    бригадир 600111222 PIN 1111 · грузчик 600111333 PIN 2222 · упаковщик 600111444 PIN 3333 · водитель 600111555 PIN 4444
Заказы:  ${jobs.join(', ')} (сегодня в работе, завтра, послезавтра)
Клиент (кабинет):
${tracks.map((t) => '  ' + t).join('\n')}
Свободные наклейки: ${codes.slice(12, 16).join(', ')} … (ещё ${codes.length - 16})
QR коробки: ${B}/b/${codes[0]}`);
