#!/usr/bin/env node
// MELBUS OS — проверка кабинета клиента /t/ и страницы коробки /b/ в браузере (Playwright), этап 2 (docs/crm/STAGE2.md §12).
// Нужны: сервер на базе после `node tools/os/seed.mjs` (владелец +48500100200 / password123, бригадир 600111222 PIN 1111),
// поддельный Telegram (tools/os/fake-tg.mjs) и привязки TELEGRAM_BOT_TOKEN=123:TEST, TELEGRAM_API=<адрес поддельного>, OS_TEST=1.
//   node tools/os/ui-client.cjs [http://localhost:8788] [http://localhost:8799]     (или BASE=…, TG=…; SHOTS=<папка> — сохранить снимки)
// Сам создаёт заказы и ведёт один через все состояния (забронирован → задаток → день переезда → бригада в пути → упаковка →
// погрузка → дорога → разгрузка → готово); в каждом состоянии открывает кабинет на 4 языках (390 и 360 px, часы устройства — не
// Варшава) и проверяет: нет ошибок, нет горизонтальной прокрутки, нет «сырых» ключей / undefined / NaN / null, кнопки не меньше 44 px.
// Затем — все действия этапа 2 против сервера. Меняет настройки фирмы (в конце возвращает демо-значения). Одна строка на проверку;
// код выхода 1, если что-то не прошло.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm');
const B = (process.argv[2] || process.env.BASE || 'http://localhost:8788').replace(/\/$/, '');
const TG = (process.argv[3] || process.env.TG || 'http://localhost:8799').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '';
const LANGS = ['pl', 'en', 'ru', 'uk'];
const ROOT = path.join(__dirname, '..', '..');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, name, extra) => {
  if (c) { pass++; console.log(`ok   ${name}`); return true; }
  fail++; console.log(`FAIL ${name}${extra !== undefined ? ` → ${String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400)}` : ''}`); return false;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(Date.now() + n * 864e5));
const hmWarsaw = (iso, loc = 'ru-RU') => new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }).format(new Date(iso));
const R = String(Math.floor(Math.random() * 9e6) + 1e6);   // свои телефоны на каждый запуск

/* ---------- сервер ---------- */
const jar = () => { const c = {}; return { h: () => Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '), set(r) { for (const s of r.headers.getSetCookie?.() || []) { const [kv] = s.split(';'); const i = kv.indexOf('='); c[kv.slice(0, i)] = kv.slice(i + 1); } } }; };
async function api(j, method, p, body, h = {}) {
  for (let i = 0; ; i++) {   // сервер может перезапускаться (wrangler следит за файлами) — повторяем
    try {
      const r = await fetch(`${B}/api/os/${p}`, { method, headers: { 'x-mos': '1', ...(body instanceof Uint8Array ? {} : { 'content-type': 'application/json' }), ...(j ? { cookie: j.h() } : {}), ...h }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) });
      j?.set(r);
      const txt = await r.text(); let d; try { d = JSON.parse(txt); } catch { d = { raw: txt }; }
      if (r.status >= 500 && r.status !== 501 && r.status !== 502 && i < 4) throw new Error(`http ${r.status}`);
      return { s: r.status, d };
    } catch (e) { if (i >= 4) throw e; await sleep(1500); }
  }
}
const tg = async (p, body) => (await fetch(TG + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const owner = jar(), lead = jar();
/** события бригады: сервер берёт часть пачки и отвечает more — досылаем остальное */
let evT = Date.now() - 50 * 60e3;
const E = (job, type, p = {}) => ({ id: uuid(), type, job, at: new Date(evT += 20e3).toISOString(), lat: 52.2, lng: 21.0, acc: 10, p });
async function sync(events) {
  let left = events, bad = [];
  for (let i = 0; i < 60 && left.length; i++) {
    const r = await api(lead, 'POST', 'app/sync', { events: left.slice(0, 10) });
    const got = new Map((r.d.results || []).map((x) => [x.id, x]));
    bad = bad.concat([...got.values()].filter((x) => !x.ok));
    left = left.filter((e) => !got.has(e.id));
    if (!got.size) await sleep(300);
  }
  if (bad.length || left.length) ok(false, 'события бригады приняты', { bad, left: left.length });
}
const jobOf = async (tok) => (await api(null, 'GET', `t/${tok}?lang=ru`)).d.job;

/* ---------- браузер ---------- */
let br;
const ctxOpt = (w = 390, h = 844, extra = {}) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, timezoneId: 'America/New_York', locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block', ...extra });
async function open(url, { w = 390, h = 844, wait = '#s-foot', extra = {}, ctx = null, allow = null } = {}) {
  const c = ctx || await br.newContext(ctxOpt(w, h, extra));
  const p = await c.newPage();
  p._errs = [];
  p.on('pageerror', (e) => p._errs.push(`ошибка страницы: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !(allow && allow.test(m.text()))) p._errs.push(`консоль: ${m.text()}`); });
  await p.goto(B + url);
  if (wait) await p.waitForSelector(wait, { timeout: 15000 }).catch(() => p._errs.push(`не дождались ${wait}`));
  await p.waitForTimeout(250);
  return p;
}
/** общие требования к любому экрану */
async function audit(p) {
  const r = await p.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
    return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, miss: window.MT ? [...MT.missing] : ['нет MT'], txt: document.body.innerText,
      small: [...document.querySelectorAll('#app a, #app button, #app summary, #app label.kl, #app .seg label, #app .upl__add, dialog[open] button')].filter((e) => vis(e) && e.getBoundingClientRect().height < 43.5)
        .map((e) => `${(e.className && String(e.className)) || e.tagName}:${Math.round(e.getBoundingClientRect().height)}`),
      dead: [...document.querySelectorAll('#app a')].filter((a) => vis(a) && !a.getAttribute('href')).length };
  });
  const out = [...p._errs];
  if (r.sw > r.cw) out.push(`горизонтальная прокрутка ${r.sw} > ${r.cw}`);
  if (r.miss.length) out.push(`нет перевода: ${r.miss.join(', ')}`);
  const raw = /undefined|NaN|\bnull\b|\{\w+\}|\[object/.exec(r.txt);
  if (raw) out.push(`сырой текст «${r.txt.slice(Math.max(0, raw.index - 30), raw.index + 30).replace(/\n/g, ' ')}»`);
  if (r.small.length) out.push(`меньше 44 px: ${[...new Set(r.small)].join(' ')}`);
  if (r.dead) out.push(`ссылок без адреса: ${r.dead}`);
  return out;
}
/** состояние × 4 языка × ширины: общие требования + (если задано) текст, который обязан быть на экране */
async function stateCheck(name, urlFor, { wait = '#s-foot', widths = [390, 360], must = null, allow = null } = {}) {
  for (const lang of LANGS) for (const w of widths) {
    const p = await open(urlFor(lang), { w, h: w === 360 ? 640 : 844, wait, allow });
    const bad = await audit(p);
    if (must) { const txt = await p.innerText('#app'); const m = must[lang]; if (m && !txt.toLowerCase().includes(m.toLowerCase())) bad.push(`нет текста «${m}»`); }
    ok(!bad.length, `${name} · ${lang} · ${w} px`, bad.join(' | '));
    if (SHOTS && w === 390) await p.screenshot({ path: path.join(SHOTS, `${name}-${lang}.png`), fullPage: true });
    await p.context().close();
  }
}
const order = (p) => p.evaluate(() => [...document.querySelectorAll('.sheet .sec:not([hidden])')].map((s) => s.id.slice(2)).join(' '));
/** текст блока «Оплата»: у числа-барабана настоящий текст — в aria-label */
const moneyTxt = (p) => p.evaluate(() => { const el = document.querySelector('#s-money'), due = el.querySelector('[data-num="due"]'); return `${[...el.querySelectorAll('.money__row, .dep, .paycrew')].map((x) => x.innerText).join(' | ')} | due=${due ? due.getAttribute('aria-label') || due.textContent : ''}`.replace(/\s+/g, ' '); });
const cab = (tok, sub = '') => (lang) => `/t/?lang=${lang}#${tok}${sub}`;

(async () => {
  /* ===== 0. тексты ===== */
  const sb = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/t/i18n.js'), 'utf8'), sb);
  const L = sb.window.MT.L, keys = Object.keys(L);
  const noLang = keys.filter((k) => LANGS.some((g) => typeof L[k][g] !== 'string' || !L[k][g].trim()));
  ok(keys.length > 300 && !noLang.length, `i18n.js: у каждого из ${keys.length} ключей есть 4 языка`, noLang);
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  const badPh = keys.filter((k) => new Set(LANGS.map((g) => ph(L[k][g]))).size > 1);
  ok(!badPh.length, 'i18n.js: подстановки {…} одинаковы на всех языках', badPh);
  const all = keys.map((k) => LANGS.map((g) => L[k][g]).join(' ')).join(' ');
  const banned = /предоплат|przedpłat|передоплат|prepay|DPD|GLS|страхов|ubezpiecz|insur|Европ|Europ/i.exec(all);
  ok(!banned, 'i18n.js: «задаток», без DPD/GLS, без обещаний страховки, «ЕС» вместо «Европа»', banned && banned[0]);

  /* ===== 1. подготовка ===== */
  let r = await api(owner, 'POST', 'auth/login', { phone: '500100200', secret: 'password123' });
  if (!r.d.ok) { console.log('Нужна база после tools/os/seed.mjs (владелец 500100200 / password123).', r.d); process.exit(1); }
  r = await api(lead, 'POST', 'auth/login', { phone: '600111222', secret: '1111' });
  ok(r.d.ok, 'вход владельца и бригадира');
  const leadId = (await api(owner, 'GET', 'crm/staff')).d.staff.find((s) => s.phone === '+48600111222').id;
  const van = (await api(owner, 'GET', 'crm/vans')).d.vans[0];
  const SET = { company: { name: 'MELBUS (демо)', phone: '500 000 000', whatsapp: '500 000 000', email: 'demo@example.com' },
    pay: { account: 'PL61109010140000071219812874', account_name: 'MELBUS (демо)', blik_phone: '500 000 000' }, review_url: 'https://example.com/review' };
  const setAll = () => api(owner, 'PATCH', 'crm/settings', SET);
  await setAll();
  r = await api(owner, 'POST', 'crm/tg/connect', {});
  const pub0 = (await api(null, 'GET', 'public')).d;
  ok(r.d.ok && pub0.tg_bot && pub0.phone_href && pub0.pay && pub0.review_url, 'настройки фирмы заданы, бот подключён (поддельный Telegram)', { tg: r.d, pub0 });
  const mk = async (level, name, lang, extra = {}) => {
    const x = await api(owner, 'POST', 'crm/jobs', { client: { name, phone: `5${level}${R}`, lang }, level, date: day(3), window: '8:00–10:00', price: level === 1 ? 45000 : 300000, deposit: level === 1 ? 0 : 60000,
      from: { address: 'Warszawa, ul. Puławska 12 m. 34', floor: 2, lift: true }, to: { address: 'Warszawa, ul. Powstańców Śląskich 104', floor: 4, lift: false },
      move: { level, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 4, lift: false }, ...(level === 1 ? { hours: 3 } : { list: [{ id: 'bed', n: 1 }, { id: 'ward', n: 1 }], boxes: 10, extras: level === 3 ? { tvOn: 1 } : {} }) }, ...extra });
    const id = x.d.id, tok = (await api(owner, 'GET', `crm/jobs/${id}`)).d.job.track_token;
    return { id, tok };
  };
  const JA = await mk(3, 'Анна Ковальская-Тестова', 'ru'), JB = await mk(2, 'Tomasz Nowak', 'pl'), JC = await mk(1, 'John Smith', 'en'), JD = await mk(2, 'Олена Шевченко', 'uk');
  ok(JA.tok && JB.tok && JC.tok && JD.tok, 'заказы созданы: под ключ, перевозка, бус с водителем, для отмены', [JA, JB, JC, JD]);
  await api(owner, 'PUT', `crm/jobs/${JA.id}/crew`, { crew: [{ staff_id: leadId, role: 'lead', van_id: van.id }] });
  br = await chromium.launch();

  /* ===== 2. забронирован: задаток, подготовка, заметка, сообщения ===== */
  await stateCheck('booked', cab(JA.tok), { wait: '#s-prep:not([hidden])', must: { ru: 'Ждём задаток', pl: 'Czekamy na zadatek', uk: 'Чекаємо на завдаток', en: 'Waiting for your deposit' } });
  let ctx = await br.newContext(ctxOpt(390, 844, { permissions: ['clipboard-read', 'clipboard-write'] }));
  let p = await open(`/t/?lang=ru#${JA.tok}`, { ctx, wait: '#s-prep:not([hidden])', allow: /429/ });   // 429 — ожидаемый ответ на шестое сообщение за час
  ok((await order(p)).startsWith('money prep note tl'), 'до переезда, задаток не внесён: сверху оплата, подготовка, заметка', await order(p));
  let txt = await p.innerText('.dep');
  ok(txt.includes('600 zł') && txt.includes('PL61 1090 1014 0000 0712 1981 2874') && txt.includes(JA.id) && txt.includes('+48 500 000 000') && txt.includes('MELBUS (демо)'), 'задаток: сумма, BLIK на телефон, счёт, получатель, название перевода = номер заказа', txt);
  await p.click('.copy[data-copy^="PL61"]');
  ok((await p.evaluate(() => navigator.clipboard.readText())) === 'PL61109010140000071219812874' && (await p.innerText('.copy[data-copy^="PL61"]')).includes('Скопировано'), '«Скопировать» кладёт номер счёта в буфер и подтверждает');
  await p.click(`.copy[data-copy="${JA.id}"]`);
  ok((await p.evaluate(() => navigator.clipboard.readText())) === JA.id, '«Скопировать» название перевода');
  ok((await p.innerText('#s-money')).includes('у бригады') && (await p.innerText('#s-money')).includes('терминал (BLIK, карта) или наличные'), 'оплата: у бригады — терминал (BLIK, карта) или наличные');
  ok(await p.locator('.acts a[href="tel:+48500000000"]').count() === 1 && await p.locator('#s-help .contact').count() === 3 && await p.locator('#s-help a[href="https://wa.me/48500000000"]').count() === 1, 'контакты фирмы: позвонить, WhatsApp, e-mail');
  ok(await p.locator('[data-prep]').count() === 9 && (await p.innerText('#s-prep')).includes('Упаковывать ничего не нужно'), '«Как подготовиться» для «Под ключ»: 9 пунктов');
  await p.click('.kl:has([data-prep="fridge"]) .kl__t'); await p.click('.kl:has([data-prep="lift"]) .kl__t');
  ok((await p.innerText('[data-prepn]')) === '2 / 9', 'галочки подготовки считаются');
  await p.fill('textarea[name="from"]', 'Домофон 24, вход со двора'); await p.fill('textarea[name="to"]', 'Бус можно поставить у шлагбаума');
  await p.click('[data-note] button[type="submit"]'); await p.waitForSelector('[data-note] .note-ok');
  r = (await api(owner, 'GET', `crm/jobs/${JA.id}`)).d.job;
  ok(r.from.client_note === 'Домофон 24, вход со двора' && r.to.client_note === 'Бус можно поставить у шлагбаума' && (await p.innerText('[data-note] .note-ok')).includes('Сохранено'), 'заметка для бригады сохранена на сервере и подтверждена');
  // сообщение: двойное нажатие не отправляет дважды
  await p.click('.acts [data-act="go-msg"]'); await p.fill('form[data-msg] textarea', 'Можно ли оплатить остаток картой?');
  await p.evaluate(() => { const b = document.querySelector('form[data-msg] button[type="submit"]'); b.click(); b.click(); });
  await p.waitForSelector('#s-help .note-ok');
  let msgs = (await jobOf(JA.tok)).messages;
  ok(msgs.filter((m) => m.text === 'Можно ли оплатить остаток картой?').length === 1 && (await p.innerText('#s-help .note-ok')).includes('Сообщение отправлено') && (await p.innerText('.msgs')).includes('Можно ли оплатить остаток картой?'), '«Написать менеджеру»: одно сообщение (двойное нажатие), подтверждение, список отправленного', msgs);
  await p.click('[data-form="res"]'); await p.click('form[data-msg] button[type="submit"]');
  ok((await p.innerText('form[data-msg] [data-err]')).includes('Выберите новую дату'), 'перенос без даты — подсказка, ничего не отправлено');
  await p.fill('input[name="date"]', day(9)); await p.fill('form[data-msg] textarea', 'Ключи будут позже'); await p.click('form[data-msg] button[type="submit"]');
  await p.waitForSelector('#s-help .note-ok');
  msgs = (await jobOf(JA.tok)).messages;
  ok(msgs.some((m) => m.kind === 'reschedule' && m.date === day(9)) && (await p.innerText('#s-help .note-ok')).includes('Дата изменится после подтверждения'), '«Попросить перенос»: дата ушла на сервер, понятно, что дата ещё не изменена', msgs);
  await p.click('[data-form="can"]'); await p.click('form[data-msg] button[type="submit"]'); await p.waitForSelector('#s-help .note-ok');
  ok((await jobOf(JA.tok)).messages.some((m) => m.kind === 'cancel'), 'просьба об отмене отправлена');
  for (let i = 0; i < 2; i++) await api(null, 'POST', `t/${JA.tok}/message`, { kind: 'msg', text: `Ещё вопрос ${i}` });
  await p.click('[data-form="msg"]'); await p.fill('form[data-msg] textarea', 'Шестое сообщение за час'); await p.click('form[data-msg] button[type="submit"]');
  await p.waitForFunction(() => { const e = document.querySelector('form[data-msg] [data-err]'); return e && !e.hidden; });
  txt = await p.innerText('form[data-msg] [data-err]');
  ok(txt.includes('несколько сообщений подряд') && txt.includes('позвоните нам') && (await p.inputValue('form[data-msg] textarea')) === 'Шестое сообщение за час', 'ограничение частоты: спокойный текст, набранное не пропало', txt);
  ok(!(await audit(p)).length, 'после всех действий на экране нет ошибок', (await audit(p)).join(' | '));
  await p.reload(); await p.waitForSelector('#s-prep:not([hidden])');
  ok((await p.innerText('[data-prepn]')) === '2 / 9' && await p.isChecked('[data-prep="fridge"]') && (await p.inputValue('textarea[name="from"]')) === 'Домофон 24, вход со двора', 'после перезагрузки: галочки и заметка на месте');
  await ctx.close();
  // другие пакеты
  await stateCheck('booked-transport', cab(JB.tok), { wait: '#s-prep:not([hidden])', widths: [390], must: { pl: 'Spakuj rzeczy do kartonów', ru: 'Упакуйте вещи в коробки', uk: 'Спакуйте речі в коробки', en: 'Pack your things into boxes' } });
  await stateCheck('booked-van', cab(JC.tok), { wait: '#s-prep:not([hidden])', widths: [390], must: { pl: 'Poproś kogoś o pomoc', ru: 'Позовите помощников', uk: 'Покличте помічників', en: 'Ask someone to help' } });
  p = await open(`/t/?lang=pl#${JB.tok}`, { wait: '#s-prep:not([hidden])' });
  const nB = await p.locator('[data-prep]').count(); await p.context().close();
  p = await open(`/t/?lang=en#${JC.tok}`, { wait: '#s-prep:not([hidden])' });
  ok(nB === 9 && await p.locator('[data-prep]').count() === 7 && await p.locator('.dep').count() === 0, 'подготовка по пакету: перевозка — 9 пунктов, бус с водителем — 7; без задатка блока задатка нет');
  await p.context().close();

  /* ===== 3. реквизиты и контакты не заданы ===== */
  await api(owner, 'PATCH', 'crm/settings', { company: { phone: '', whatsapp: '', email: '' }, pay: { account: '', blik_phone: '' }, review_url: '' });
  const pub1 = (await api(null, 'GET', 'public')).d;
  await stateCheck('booked-nosettings', cab(JA.tok), { wait: '#s-prep:not([hidden])', widths: [390], must: { ru: 'Задаток уточнит менеджер', pl: 'Szczegóły zadatku przekaże menedżer', uk: 'Завдаток уточнить менеджер', en: 'Our manager will confirm the deposit details' } });
  p = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-prep:not([hidden])' });
  ok(!pub1.pay && !pub1.phone && await p.locator('.copy').count() === 0 && await p.locator('a[href^="tel:"], a[href*="wa.me"], a[href^="mailto:"], .contact').count() === 0 && !/PL\d\d \d{4}/.test(await p.innerText('#app')), 'без настроек: ни счёта, ни телефона, ни «мёртвых» кнопок');
  ok((await p.innerText('.acts')).trim() === 'Написать менеджеру' && await p.locator('[data-form="msg"]').count() === 1, 'без контактов «Написать менеджеру» остаётся');
  await p.context().close();
  await setAll();

  /* ===== 4. задаток внесён → подтверждён ===== */
  await api(owner, 'POST', `crm/jobs/${JA.id}/payments`, { kind: 'deposit', method: 'transfer', amount: 60000 });
  await stateCheck('confirmed', cab(JA.tok), { wait: '#s-prep:not([hidden])', must: { ru: 'переезд подтверждён', pl: 'przeprowadzka potwierdzona', uk: 'переїзд підтверджено', en: 'your move is confirmed' } });
  p = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-prep:not([hidden])' });
  txt = await moneyTxt(p);
  ok((await order(p)).startsWith('prep note tl') && txt.includes('Задаток 600 zł получен') && /Оплачено 600 zł/.test(txt) && txt.includes('due=2 400 zł'), 'задаток получен: подготовка сверху; оплачено 600, осталось 2 400', txt);
  await p.context().close();

  /* ===== 5. день переезда, бригада ещё не выехала ===== */
  await api(owner, 'PATCH', `crm/jobs/${JA.id}`, { date: day(0) });
  await stateCheck('today', cab(JA.tok), { wait: '#s-prep:not([hidden])', must: { ru: 'Сегодня ваш переезд', pl: 'Dziś Twoja przeprowadzka', uk: 'Сьогодні ваш переїзд', en: 'Your move is today' } });
  p = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-prep:not([hidden])' });
  ok((await order(p)).startsWith('crew note prep'), 'в день переезда сверху — бригада и заметка для неё', await order(p));
  await p.context().close();

  /* ===== 6–10. переезд идёт ===== */
  const evDepart = E(JA.id, 'stage_done', { stage: 1 });
  await sync([E(null, 'day_start', { consent: true }), E(JA.id, 'stage_start', { stage: 1 }), evDepart]);
  await stateCheck('onway', cab(JA.tok), { wait: '#s-tl:not([hidden])', must: { ru: 'Бригада выехала к вам', pl: 'Ekipa wyjechała do Ciebie', uk: 'Бригада виїхала до вас', en: 'The crew is on the way' } });
  p = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-tl:not([hidden])' });
  const tWarsaw = hmWarsaw(evDepart.at), tNY = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }).format(new Date(evDepart.at));
  txt = await p.innerText('#s-tl');
  ok(txt.includes(tWarsaw) && !txt.includes(tNY), `время по Варшаве (${tWarsaw}), а не по часам устройства (Нью-Йорк ${tNY})`, txt);
  ok((await order(p)).startsWith('tl crew') && await p.locator('[data-note]').count() === 0 && (await p.innerText('#s-addr')).includes('Домофон 24, вход со двора'), 'переезд идёт: сверху ход и бригада; заметка — только чтение у адреса', await order(p));
  await p.context().close();

  const codes = (await api(owner, 'POST', 'crm/labels', { count: 8 })).d.codes;
  const what = ['Тарелки и чашки', 'Кастрюли', 'Бокалы', 'Постельное бельё', 'Одежда', 'Книги', 'Игрушки', 'Чайник и зарядки'], rooms = ['kitchen', 'kitchen', 'kitchen', 'bed', 'bed', 'living', 'kids', 'bed'];
  await sync([E(JA.id, 'stage_start', { stage: 2 }), E(JA.id, 'stage_done', { stage: 2 }), E(JA.id, 'stage_start', { stage: 3 }), E(JA.id, 'stage_done', { stage: 3 }), E(JA.id, 'stage_start', { stage: 4 }),
    ...codes.map((c, i) => E(JA.id, 'box_pack', { code: c, room: rooms[i], contents: what[i], fragile: i === 2, first_night: i === 7 }))]);
  const img = new Uint8Array(fs.readFileSync(path.join(__dirname, 'sample-box.webp')));
  for (const [kind, stage, box] of [['before', 3, ''], ['box', 4, codes[0]]]) {
    const id = uuid();
    await api(lead, 'PUT', `app/photo/${id}?job=${JA.id}&stage=${stage}&kind=${kind}${box ? `&box=${box}` : ''}`, img, { 'content-type': 'image/webp' });
    await api(lead, 'PUT', `app/photo/${id}?job=${JA.id}&thumb=1`, img, { 'content-type': 'image/webp' });
  }
  await stateCheck('packing', cab(JA.tok), { wait: '#s-boxes:not([hidden])', must: { ru: 'Хрупкое', pl: 'Delikatne', uk: 'Крихке', en: 'Fragile' } });
  await sync([E(JA.id, 'stage_done', { stage: 4 }), E(JA.id, 'stage_start', { stage: 5 }), ...codes.slice(0, 5).map((c) => E(JA.id, 'box_load', { code: c, van: van.id }))]);
  await stateCheck('loading', cab(JA.tok), { wait: '#s-boxes:not([hidden])', must: { ru: '5 из 8', pl: '5 z 8', uk: '5 з 8', en: '5 of 8' } });
  await sync([...codes.slice(5).map((c) => E(JA.id, 'box_load', { code: c, van: van.id })), E(JA.id, 'stage_done', { stage: 5 }), E(JA.id, 'stage_start', { stage: 6 })]);
  await stateCheck('driving', cab(JA.tok), { wait: '#s-boxes:not([hidden])', must: { ru: 'Везём вещи на новый адрес', pl: 'Wieziemy rzeczy pod nowy adres', uk: 'Веземо речі на нову адресу', en: 'Driving to the new address' } });
  await sync([E(JA.id, 'stage_done', { stage: 6 }), E(JA.id, 'stage_start', { stage: 7 }), ...codes.slice(0, 6).map((c) => E(JA.id, 'box_unload', { code: c }))]);
  await api(owner, 'POST', `crm/jobs/${JA.id}/changes`, { title: 'Поднять пианино на 4 этаж', price: 40000 });
  await api(owner, 'POST', `crm/jobs/${JA.id}/changes`, { title: 'Вывезти старый диван', price: 15000 });
  await stateCheck('unloading', cab(JA.tok), { wait: '#s-ask:not([hidden])', must: { ru: 'Нужно ваше согласие', pl: 'Potrzebna Twoja zgoda', uk: 'Потрібна ваша згода', en: 'We need your approval' } });
  p = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-ask:not([hidden])' });
  ok((await order(p)).startsWith('ask tl crew boxes') && await p.locator('.bxu').count() === 0, 'идёт разгрузка: сверху согласие на доп. работу; галочек «распаковано» ещё нет', await order(p));
  let f = p.locator('form.ask', { hasText: 'пианино' });
  await f.locator('button[type="submit"]').click();
  ok((await f.locator('[data-err]').innerText()).includes('Отметьте согласие'), 'доп. работа: без галочки согласия не отправляется');
  await f.locator('input[name="agree"]').check(); await f.locator('button[type="submit"]').click();
  await p.waitForFunction(() => document.querySelectorAll('form.ask').length === 1);
  await p.locator('form.ask [data-act="decline"]').click();
  await p.waitForFunction(() => document.querySelectorAll('form.ask').length === 0);
  let J = await jobOf(JA.tok);
  txt = await p.innerText('#s-money .money');
  ok(J.changes.find((c) => c.title.includes('пианино')).status === 'approved' && J.changes.find((c) => c.title.includes('диван')).status === 'rejected' && J.extras_total === 40000 && /Итого\s*3 400 zł/.test(txt), 'доп. работа: одну согласовали, от другой отказались; итог вырос на 400 zł', { ch: J.changes, txt });
  await p.context().close();

  /* ===== 11. приёмка → готово ===== */
  const sig = uuid();
  await api(lead, 'PUT', `app/photo/${sig}?job=${JA.id}&stage=9&kind=signature`, img, { 'content-type': 'image/webp' });
  await sync([...codes.slice(6).map((c) => E(JA.id, 'box_unload', { code: c })), E(JA.id, 'stage_done', { stage: 7 }), E(JA.id, 'stage_start', { stage: 8 }), E(JA.id, 'stage_done', { stage: 8 }), E(JA.id, 'stage_start', { stage: 9 }),
    E(JA.id, 'payment', { method: 'card', amount: 200000, kind: 'final' }), E(JA.id, 'handover', { signature: sig, name: 'Анна Ковальская-Тестова', note: 'Всё хорошо, спасибо' })]);
  J = await jobOf(JA.tok);
  ok(J.status === 'done' && J.protocol === true && J.can_claim === true && !J.rating, 'приёмка подписана: заказ завершён, протокол доступен', { st: J.status, pr: J.protocol });
  await stateCheck('done', cab(JA.tok), { wait: '#s-prot:not([hidden])', must: { ru: 'готово! С новосельем', pl: 'gotowe! Witaj w nowym domu', uk: 'готово! З новосіллям', en: 'all done! Welcome home' } });
  await stateCheck('protocol', cab(JA.tok, '/protocol'), { wait: '#doc', must: { ru: 'Подпись клиента', pl: 'Podpis klienta', uk: 'Підпис клієнта', en: 'Client’s signature' } });

  ctx = await br.newContext(ctxOpt());
  p = await open(`/t/?lang=ru#${JA.tok}`, { ctx, wait: '#s-prot:not([hidden])' });
  ok((await order(p)).startsWith('prot money rate boxes claim'), 'после переезда: протокол, оплата, оценка, коробки, «что-то не так?»', await order(p));
  txt = await moneyTxt(p);
  ok(/Оплачено 2 600 zł/.test(txt) && txt.includes('due=800 zł'), 'оплата после переезда: оплачено 2 600, осталось 800', txt);
  // протокол
  await p.click('#s-prot a.btn'); await p.waitForSelector('#doc');
  txt = await p.innerText('#doc');
  const sigOk = await p.evaluate(async () => { const im = document.querySelector('.doc__sig'); if (!im) return false; if (!im.complete) await new Promise((x) => { im.onload = im.onerror = x; }); return im.naturalWidth > 0; });
  ok(txt.includes(JA.id) && txt.includes('Анна Ковальская-Тестова') && txt.includes('NIP') && txt.includes('Поднять пианино на 4 этаж') && txt.includes('согласовано онлайн') && txt.includes('Всё хорошо, спасибо') && txt.includes('8 из 8') && sigOk, 'протокол: заказ, клиент, доп. работа с согласием, коробки 8 из 8, комментарий, подпись-картинка, реквизиты', txt.slice(0, 300));
  await p.emulateMedia({ media: 'print' });
  const pr = await p.evaluate(() => ({ hero: getComputedStyle(document.querySelector('.hero')).display, foot: getComputedStyle(document.querySelector('.foot')).display, doc: document.querySelector('#doc').getBoundingClientRect().height, bg: getComputedStyle(document.body).backgroundColor }));
  ok(pr.hero === 'none' && pr.foot === 'none' && pr.doc > 300 && pr.bg === 'rgb(255, 255, 255)', 'печать протокола: только документ на белом, без шапки и кнопок', pr);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'protocol-print-ru.png'), fullPage: true });
  await p.emulateMedia({ media: 'screen' });
  await p.click('.hero .back'); await p.waitForSelector('#s-prot:not([hidden])');
  ok(!(await p.evaluate(() => location.hash)).includes('/protocol') && await p.title() === 'Мой переезд · MELBUS', '«Назад к переезду» возвращает в кабинет');
  // коробки: поиск и распаковка
  await p.fill('[data-boxq]', 'чайник');
  ok(await p.locator('#s-boxes li[data-q]:visible').count() === 1 && await p.locator('#s-boxes details.room:visible').count() === 1, 'поиск по коробкам: «чайник» → одна коробка');
  await p.fill('[data-boxq]', 'пылесос');
  ok(await p.locator('[data-boxnone]').isVisible() && await p.locator('#s-boxes li[data-q]:visible').count() === 0, 'поиск: ничего не нашли — понятная подсказка');
  await p.fill('[data-boxq]', '');
  txt = await p.innerText('#s-boxes');
  ok(txt.includes('Распаковано 0 из 8') && txt.includes('Откройте первой') && txt.includes('Первая ночь') && txt.includes('Хрупкое') && await p.locator('.bxu').count() === 8, 'коробки после переезда: «Распаковано 0 из 8», «Откройте первой», пометки, галочка у каждой');
  await p.evaluate(() => { const b = document.querySelector('.bxu'); b.click(); b.click(); });
  await p.waitForFunction(() => document.querySelector('[data-unp]')?.textContent.includes('1'));
  J = await jobOf(JA.tok);
  ok(J.boxes.filter((b) => b.status === 'unpacked').length === 1 && (await p.innerText('[data-unp]')) === 'Распаковано 1 из 8', '«распаковано»: отметка на сервере (двойное нажатие — одна), счётчик 1 из 8');
  await p.locator('li.is-unp .bx').click(); await p.waitForSelector('#boxdlg[open]');
  ok((await p.innerText('#boxdlg')).includes('Распакована') && !(await audit(p)).length, 'окно коробки: путь до «Распакована», кнопки не меньше 44 px', (await audit(p)).join(' | '));
  await p.click('#boxdlg [data-act="unpack"]'); await p.waitForFunction(() => !document.querySelector('li.is-unp'));
  ok((await jobOf(JA.tok)).boxes.every((b) => b.status !== 'unpacked'), 'отметку «распаковано» можно снять');
  await p.click('#boxdlg .dlg__x');
  // страница коробки: владелец (токен на этом телефоне)
  const q = await open(`/b/${codes[7]}?lang=ru`, { ctx, wait: '.stk' });
  txt = await q.innerText('#app');
  ok(txt.includes('Чайник и зарядки') && txt.includes('Первая ночь') && txt.includes('Спальня') && await q.locator('[data-act="unpack"]').count() === 1, 'страница коробки, владелец: содержимое, комната, «Первая ночь», кнопка «распаковано»');
  await q.click('[data-act="unpack"]'); await q.waitForSelector('.chip--unpacked');
  ok((await jobOf(JA.tok)).boxes.find((b) => b.code === codes[7]).status === 'unpacked' && (await q.innerText('[data-act="unpack"]')).includes('Вернуть'), 'страница коробки: владелец отметил «распаковано»');
  await q.close();
  await stateCheck('box-stranger', (lang) => `/b/${codes[7]}?lang=${lang}`, { wait: '.stk', widths: [390], must: { ru: 'Коробка MELBUS', pl: 'Karton MELBUS', uk: 'Коробка MELBUS', en: 'MELBUS box' } });
  const s = await open(`/b/${codes[7]}?lang=ru`, { wait: '.stk' });
  txt = await s.innerText('#app');
  ok(txt.includes('Коробка MELBUS') && txt.includes(codes[7]) && !/Чайник|Спальня|Первая ночь|распакована|Переезд MB/.test(txt) && await s.locator('[data-act="unpack"], .ph').count() === 0, 'страница коробки, чужой: только «Коробка MELBUS» и код — ни содержимого, ни комнаты, ни статуса', txt);
  await s.context().close();
  for (const lang of LANGS) { const o = await open(`/b/${codes[7]}?lang=${lang}`, { ctx, wait: '.stk' }); const bad = await audit(o); ok(!bad.length, `box-owner · ${lang} · 390 px`, bad.join(' | ')); if (SHOTS) await o.screenshot({ path: path.join(SHOTS, `box-owner-${lang}.png`), fullPage: true }); await o.close(); }

  // оценка 5 → отзыв
  await p.click('[data-star="5"]'); await p.fill('textarea[name="comment"]', 'Спасибо бригаде'); await p.click('[data-rate] button[type="submit"]');
  await p.waitForSelector('[data-review]');
  ok((await p.getAttribute('[data-review]', 'href')) === 'https://example.com/review' && (await p.getAttribute('[data-review]', 'target')) === '_blank' && (await jobOf(JA.tok)).rating === 5, 'оценка 5 и ссылка задана: «Оставить отзыв в Google» ведёт по ссылке из настроек');
  await api(owner, 'PATCH', 'crm/settings', { review_url: '' });
  let o = await open(`/t/?lang=ru#${JA.tok}`, { wait: '#s-rate:not([hidden])' });
  ok(await o.locator('[data-review]').count() === 0 && (await o.innerText('#s-rate')).includes('Рады, что всё понравилось') && !/отзыв/i.test(await o.innerText('#s-rate')), 'оценка 5, ссылка не задана: кнопки отзыва нет');
  await o.context().close();
  await setAll();
  // оценка 2 → «что не так» → сообщение о проблеме с фото
  await p.click('[data-act="rate-edit"]'); await p.click('[data-star="2"]'); await p.click('[data-rate] button[type="submit"]');
  await p.waitForSelector('[data-act="claim-low"]');
  ok(await p.locator('[data-review]').count() === 0 && (await p.innerText('#s-rate')).includes('Расскажите, что не так') && (await jobOf(JA.tok)).rating === 2, 'оценка 2: вместо отзыва — «Расскажите, что не так»');
  await p.click('[data-act="claim-low"]'); await p.waitForSelector('[data-claim]');
  await p.click('[data-claim] button[type="submit"]');
  ok((await p.innerText('[data-claim] [data-err]')).includes('Опишите, что случилось'), 'сообщение о проблеме без текста не отправляется');
  await p.fill('[data-claim] textarea', 'На дверце шкафа появилась царапина.');
  await p.setInputFiles('[data-claim-file]', path.join(__dirname, 'sample-box.webp'));
  await p.waitForSelector('.upl__i img');
  await p.waitForFunction(() => !document.querySelector('.upl__add.is-busy'));
  ok(await p.locator('.upl__i').count() === 1 && (await p.inputValue('[data-claim] textarea')) === 'На дверце шкафа появилась царапина.', 'фото к сообщению загружено (сжато на устройстве), текст не пропал');
  await p.click('[data-claim] button[type="submit"]'); await p.waitForSelector('.claim');
  r = (await api(owner, 'GET', `crm/incidents?job=${JA.id}&source=client`)).d.incidents || [];
  const thumbOk = await p.evaluate(async () => { const im = document.querySelector('.claim .ph img'); if (!im) return false; if (!im.complete) await new Promise((x) => { im.onload = im.onerror = x; }); return im.naturalWidth > 0; });
  ok(r.length === 1 && r[0].photos.length === 1 && r[0].kind === 'damage' && (await p.innerText('.claim')).includes('получили') && (await p.innerText('#s-claim')).includes('Мы получили ваше сообщение') && thumbOk, 'сообщение о проблеме: на сервере с 1 фото, статус «получили», фото видно', r);
  await api(owner, 'PATCH', `crm/incidents/${r[0].id}`, { status: 'work', client_text: 'Разбираемся, мастер позвонит вам завтра.' });
  await p.reload(); await p.waitForSelector('.claim .reply');
  ok((await p.innerText('.claim')).includes('разбираемся') && (await p.innerText('.claim .reply')).includes('мастер позвонит вам завтра') && (await p.innerText('#s-rate')).includes('статус ниже'), 'ответ менеджера и статус «разбираемся» видны клиенту');
  // Telegram
  await p.click('[data-act="tg-on"]'); await p.waitForSelector('[data-tg-open]');
  const tgUrl = await p.getAttribute('[data-tg-open]', 'href'), code = /^https:\/\/t\.me\/Melbus_bot\?start=(c_[a-z0-9]+)$/.exec(tgUrl || '')?.[1];
  ok(!!code && (await p.innerText('.tgc')).includes('Start'), 'Telegram: ссылка на бота с кодом и подсказка «нажмите Start»', tgUrl);
  const chat = Number(`83${R}`);
  await tg('/_update', { update_id: Date.now(), message: { message_id: 1, chat: { id: chat, type: 'private' }, from: { id: chat, language_code: 'ru', first_name: 'T' }, text: `/start ${code}` } });
  for (let i = 0; i < 30 && !(await jobOf(JA.tok)).tg; i++) await sleep(200);
  await p.reload(); await p.waitForSelector('[data-act="tg-off"]');
  ok((await jobOf(JA.tok)).tg === true && (await p.innerText('.tgc')).includes('Telegram подключён'), 'Telegram подключён (поддельный бот получил /start) — в кабинете «подключён»');
  await p.click('[data-act="tg-off"]'); await p.waitForSelector('[data-act="tg-on"]');
  ok((await jobOf(JA.tok)).tg === false, 'Telegram: «Отключить» отвязывает');
  ok(!(await audit(p)).length, 'кабинет после оценки, сообщения о проблеме и Telegram — без ошибок', (await audit(p)).join(' | '));
  await stateCheck('done-claim', cab(JA.tok), { wait: '#s-claim:not([hidden])', must: { ru: 'Ответ MELBUS', pl: 'Odpowiedź MELBUS', uk: 'Відповідь MELBUS', en: 'Reply from MELBUS' } });
  await ctx.close();
  // бот не подключён → блока Telegram нет
  ctx = await br.newContext(ctxOpt());
  await ctx.route('**/api/os/public', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, phone: '+48 500 000 000', phone_href: 'tel:+48500000000' }) }));
  o = await open(`/t/?lang=ru#${JA.tok}`, { ctx, wait: '#s-help:not([hidden])' });
  ok(await o.locator('.tgc').count() === 0 && await o.locator('#s-help .contact').count() === 1, 'бот не подключён: блока Telegram нет; из контактов — только заданный телефон');
  await ctx.close();

  /* ===== 12. отменённый заказ, неверная ссылка, список, офлайн, анимации ===== */
  await api(owner, 'PATCH', `crm/jobs/${JD.id}`, { status: 'cancelled' });
  await stateCheck('cancelled', cab(JD.tok), { wait: '#s-help:not([hidden])', widths: [390], must: { ru: 'Переезд отменён', pl: 'Przeprowadzka anulowana', uk: 'Переїзд скасовано', en: 'Move cancelled' } });
  await stateCheck('wrong-link', (lang) => `/t/?lang=${lang}#aaaaaaaaaaaaaaaaaaaaaaaa`, { wait: '.state', widths: [390], allow: /404/, must: { ru: 'Не нашли этот переезд', pl: 'Nie znaleźliśmy tej przeprowadzki', uk: 'Не знайшли цей переїзд', en: 'We couldn’t find this move' } });
  o = await open('/t/?lang=pl#zly-link', { wait: '.state' });
  ok((await o.innerText('#app')).includes('Nie znaleźliśmy tej przeprowadzki') && !(await audit(o)).length, 'обрезанная ссылка — та же дружелюбная страница, без запроса к серверу');
  await o.context().close();
  ctx = await br.newContext(ctxOpt());
  o = await open(`/t/?lang=uk#${JA.tok}`, { ctx, wait: '#s-foot' }); await o.close();
  o = await open('/t/?lang=uk', { ctx, wait: '.mv' });
  ok((await o.innerText('#app')).includes('Ваші переїзди') && !(await audit(o)).length, 'список «Ваши переезды» на этом телефоне', (await audit(o)).join(' | '));
  await ctx.close();
  // без сети: оболочка из кэша service worker + последнее сохранённое состояние + пометка «нет интернета»
  ctx = await br.newContext(ctxOpt(390, 844, { serviceWorkers: 'allow' }));
  o = await open(`/t/?lang=ru#${JA.tok}`, { ctx, wait: '#s-prot:not([hidden])' });
  await o.evaluate(() => navigator.serviceWorker.ready); await o.waitForTimeout(1500);
  await o.reload(); await o.waitForSelector('#s-prot:not([hidden])');
  await ctx.setOffline(true);
  await o.reload().catch(() => {});
  await o.waitForSelector('.bar', { timeout: 15000 }).catch(() => {});
  txt = await o.innerText('body').catch(() => '');
  ok(txt.includes('Нет интернета. Показываем данные на') && txt.includes('готово! С новосельем') && txt.includes('Распаковано'), 'без сети: кабинет открывается из кэша с последними данными и пометкой «нет интернета»', txt.slice(0, 200));
  await o.click('[data-form="msg"]'); await o.fill('form[data-msg] textarea', 'Без сети'); await o.click('form[data-msg] button[type="submit"]');
  await o.waitForFunction(() => { const e = document.querySelector('form[data-msg] [data-err]'); return e && !e.hidden; });
  ok((await o.innerText('form[data-msg] [data-err]')).includes('Нет интернета') && (await o.inputValue('form[data-msg] textarea')) === 'Без сети', 'без сети: отправка — спокойная ошибка, текст не пропал');
  await ctx.setOffline(false); await ctx.close();
  // анимации включены (без «уменьшить движение»): после прокрутки ничего не остаётся невидимым
  ctx = await br.newContext(ctxOpt(390, 844, { reducedMotion: 'no-preference' }));
  o = await open(`/t/?lang=pl#${JA.tok}`, { ctx, wait: '#s-prot:not([hidden])' });
  const H = await o.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 500) { await o.evaluate((v) => scrollTo(0, v), y); await o.waitForTimeout(120); }
  await o.waitForTimeout(1400);
  const stuck = await o.evaluate(() => [...document.querySelectorAll('.os-rise, .os-img, .os-wait')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (e.classList.contains('os-wait') || !e.classList.contains('is-in')); }).length);
  ok(!stuck && !(await audit(o)).length, 'с анимациями: после прокрутки все блоки видны, ошибок нет', { stuck, bad: await audit(o) });
  await ctx.close();

  await setAll();
  await br.close();
  console.log(`\nИтог: ${pass} прошло, ${fail} не прошло`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.log('FAIL проверка оборвалась →', e && e.stack || e); try { await br?.close(); } catch { /* */ } console.log(`\nИтог: ${pass} прошло, ${fail + 1} не прошло`); process.exit(1); });
