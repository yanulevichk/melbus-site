#!/usr/bin/env node
/**
 * MELBUS OS — проверка приложения бригады /app/ в браузере (Playwright, телефон 390×664 и 360×640).
 *
 * Сервер — как в docs/crm/API.md («Проверка этапа 2»): поддельный Telegram + OS_TEST=1. Затем:
 *   node tools/os/ui-app.cjs [http://localhost:8788] [--shots папка]      TG=http://localhost:8799 — адрес поддельного Telegram
 * База: пустая (демо-данные tools/os/seed.mjs зальются сами) или уже с демо-данными; можно запускать повторно —
 * проверка каждый раз заводит своих сотрудников и свои заказы.
 *
 * Что проверяется (одна строка на пункт, код выхода ≠ 0 при любой ошибке):
 *   1. тексты: у каждой записи i18n.js есть все 4 языка; файлы из списка офлайн-кэша существуют;
 *   2. бригадир, полный сценарий: вход с клавиатуры → согласие → начало дня → проверка буса → заказ: все шаги с чек-листами
 *      и фото, сканер (упаковка, погрузка, выгрузка, «в комнате»), вещи, доп. работа с подписью, происшествие с фото,
 *      материалы, оплата, приёмка с подписью и оценкой, возврат на базу → конец дня; наличные, выходной, Telegram,
 *      «Мой день» и «Неделя», «Стандарты»; двойные касания, отказ сервера, время по Варшаве;
 *   3. на сервере (Пульт): заказ закрыт; оплата, коробки, материалы, проверка буса, подпись записаны по одному разу;
 *   4. без сети: действия с фото копятся, приложение открывается из кэша и помнит очередь, со связью всё уходит
 *      пачками до 8 (в т. ч. при ответе more: true) без потерь и повторов;
 *   5. грузчик и водитель: чужие кнопки скрыты (пропуск шага, оплата, приёмка, материалы, наличные; проверка буса — водитель);
 *   6. 4 языка × 2 ширины: каждый экран — без ошибок, без прокрутки вбок, без «сырых» ключей, undefined / NaN / null,
 *      без смешения языков.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const BASE = (args.find((a) => /^https?:/.test(a)) || process.env.BASE || 'http://localhost:8788').replace(/\/$/, '');
const TG = (process.env.TG || 'http://localhost:8799').replace(/\/$/, '');
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : '';
const ROOT = path.join(__dirname, '..', '..'), IMG = path.join(__dirname, 'sample-box.webp');
const LANGS = ['pl', 'en', 'ru', 'uk'];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, failed = 0;
const ok = (name, cond, note = '') => { if (cond) pass++; else failed++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && note ? ` — ${note}` : ''}`); return !!cond; };
const short = (e) => { const l = String(e && e.message ? e.message : e).replace(/\u001b\[\d+m/g, '').split('\n'); return [l[0], l.find((x) => /waiting for|locator resolved/.test(x)) || ''].join(' ').replace(/\s+/g, ' ').slice(0, 260); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sec(name, fn) { try { await fn(); } catch (e) { ok(`${name}: сценарий дошёл до конца`, false, short(e)); } }

/* ---------- API (Пульт и подготовка данных) ---------- */
const jar = () => { const c = {}; return { h: () => Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '), set(r) { for (const s of r.headers.getSetCookie?.() || []) { const [kv] = s.split(';'); const i = kv.indexOf('='); c[kv.slice(0, i)] = kv.slice(i + 1); } } }; };
async function api(j, method, p, body) {
  const r = await fetch(`${BASE}/api/os/${p}`, { method, headers: { 'content-type': 'application/json', 'x-mos': '1', ...(j ? { cookie: j.h() } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  j?.set(r);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(`${method} ${p} → ${r.status} ${JSON.stringify(d).slice(0, 160)}`);
  return d;
}
const wDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wTime = (d = new Date()) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const uuid = () => crypto.randomUUID();

/* ---------- 1. тексты и офлайн-кэш (без браузера) ---------- */
const I18N = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/app/i18n.js'), 'utf8'), { window: w }); return w.I18N; })();
const KEYS = new Set(Object.keys(I18N));
function staticChecks() {
  const miss = [];
  const one = (k, r) => { for (const l of LANGS) { const v = r && r[l]; if (v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length)) miss.push(`${k}.${l}`); } };
  for (const [k, r] of Object.entries(I18N)) Array.isArray(r) ? r.forEach((x, i) => one(`${k}[${i}]`, x)) : one(k, r);
  ok(`i18n: ${KEYS.size} записей, у каждой 4 языка`, !miss.length, miss.slice(0, 8).join(', '));
  ok('i18n: «Стандарты MELBUS» — 12 правил', Array.isArray(I18N.rules) && I18N.rules.length === 12);
  const used = new Set(), src = fs.readFileSync(path.join(ROOT, 'public/app/app.js'), 'utf8');
  for (const m of src.matchAll(/\bt[n]?\('([a-z0-9_]+)'/g)) used.add(m[1]);
  const unknown = [...used].filter((k) => !KEYS.has(k));
  ok('i18n: все ключи, которые вызывает app.js, есть в словаре', !unknown.length, unknown.slice(0, 8).join(', '));
  const sw = fs.readFileSync(path.join(ROOT, 'public/app/sw.js'), 'utf8');
  const files = [...sw.slice(0, sw.indexOf("addEventListener('install'")).matchAll(/'(\/[^']+)'/g)].map((m) => m[1]);
  const gone = files.filter((f) => !fs.existsSync(path.join(ROOT, 'public', f.endsWith('/') ? `${f}index.html` : f)));
  ok(`офлайн-кэш: все ${files.length} файлов списка существуют`, files.length > 20 && !gone.length, gone.join(', '));
  for (const f of ['app.js', 'store.js', 'i18n.js', 'app.css']) if (!files.includes(`/app/${f}`)) ok(`офлайн-кэш: /app/${f} в списке`, false);
  ok('офлайн-кэш: имя кэша поднято (не v1)', /VERSION = 'melbus-app-v(?!1')\d+'/.test(sw));
  const all = ['app.js', 'store.js', 'i18n.js', 'index.html'].map((f) => fs.readFileSync(path.join(ROOT, 'public/app', f), 'utf8')).join('\n');
  ok('тексты: DPD / GLS не упоминаются', !/\b(DPD|GLS)\b/.test(all));
}

/* ---------- браузер: помощники ---------- */
const PROBLEMS = [];
function watch(page, tag) {
  page.on('pageerror', (e) => PROBLEMS.push(`${tag} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) PROBLEMS.push(`${tag} console: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { const u = new URL(r.url()); if (r.status() >= 400 && !u.pathname.startsWith('/api/')) PROBLEMS.push(`${tag} ${r.status()} ${u.pathname}`); if (r.status() >= 500) PROBLEMS.push(`${tag} ${r.status()} ${u.pathname}`); });
}
const ctxOpt = (w, h, more = {}) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, geolocation: { latitude: 52.19, longitude: 21.02 }, permissions: ['geolocation'], locale: 'pl-PL', timezoneId: 'America/New_York', ...more });
function H(p) {
  const tap = async (sel, o = {}) => { const l = p.locator(sel).first(); await l.waitFor({ state: 'visible', timeout: o.timeout || 12000 }); await p.waitForTimeout(o.wait ?? 370); await l.click({ timeout: 8000 }); };
  const see = (sel, timeout = 12000) => p.locator(sel).first().waitFor({ state: 'visible', timeout });
  const has = async (sel) => (await p.locator(sel).count()) > 0;
  const text = async (sel) => ((await p.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  const pending = () => p.evaluate(() => window.AppStore.status().pending);
  const synced = async (timeout = 45000) => { const t0 = Date.now(); for (;;) { if (!(await pending().catch(() => 1))) return true; if (Date.now() - t0 > timeout) return false; await p.evaluate(() => window.AppStore.syncNow()).catch(() => null); await sleep(600); } };
  const login = async (phone, pin, lang) => {
    await p.goto(`${BASE}/app/?lang=${lang}`);
    await see('.login');
    await p.fill('[data-el="phone"]', phone);
    for (const d of pin) await p.click(`.key[data-v="${d}"]`);
    await p.click('.key--ok');
    await see('.hello');
  };
  const checks = async () => { for (let i = 0; i < 12 && (await has('.view .check:not(.on)')); i++) await tap('.view .check:not(.on)', { wait: 60 }); };
  const photo = async (sel = '.view input[type=file][data-ph]') => { const n = await p.locator('.ph--fill').count(); await p.locator(sel).first().setInputFiles(IMG); await p.waitForFunction((k) => document.querySelectorAll('.ph--fill').length > k, n, { timeout: 15000 }); };
  const photos = async (n) => { for (let i = 0; i < n; i++) await photo(); };
  const cta = async () => { await tap('[data-act="stage-cta"]:not(.is-off)'); };
  const stepNo = async () => Number((await text('.view .k')).match(/\d+/)?.[0] || 0);
  const code = async (c) => { await p.fill('[data-el="code"]', c.replace(/^MB-/, '')); await p.press('[data-el="code"]', 'Enter'); await p.waitForTimeout(250); };
  const sign = async () => {
    await p.waitForTimeout(500);                                             // лист выезжает снизу — ждём, пока встанет
    const b = await p.locator('[data-sig] canvas').boundingBox();
    await p.mouse.move(b.x + 30, b.y + 60); await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + 30 + i * 18, b.y + 60 + (i % 2 ? 40 : -10));
    await p.mouse.up();
  };
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(900); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
  return { p, tap, see, has, text, pending, synced, login, checks, photo, photos, cta, stepNo, code, sign, shot };
}

// экран: нет прокрутки вбок, нет вылезающих элементов, нет «сырых» ключей и undefined / NaN / null, язык не смешан
const DATA = [];   // данные, введённые не на языке интерфейса (имена из демо-базы) — при проверке языка вырезаются
async function screenCheck(p, name, lang) {
  await p.waitForTimeout(460);
  const r = await p.evaluate(() => {
    const app = document.getElementById('app'), W = innerWidth;
    let wide = '';
    for (const el of app.querySelectorAll('.bar *, .view *, .dock *, .tabs *, .sheet *, .menu *, .scan *, .done *, .login *')) {
      if (el.closest('.rooms, .done__tape, svg, .os-line')) continue;
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.height > 0 && (b.right > W + 1 || b.left < -1)) { wide = `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`; break; }
    }
    return { txt: app.innerText, over: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - W, wide, w: W };
  });
  const bad = [];
  if (r.over > 0) bad.push(`прокрутка вбок ${r.over}px`);
  if (r.wide) bad.push(`вылезает ${r.wide}`);
  const junk = /undefined|NaN|\bnull\b|\[object |\{[a-z_]+\}/.exec(r.txt);
  if (junk) bad.push(`текст «${junk[0]}»`);
  const raw = (r.txt.match(/[a-z]+(?:_[a-z0-9]+)+/g) || []).filter((x) => KEYS.has(x) || /^(off|w|van|mat|cash|tg|net|rej|fuel|sev|house|door|mode)_/.test(x));
  if (raw.length) bad.push(`ключ «${raw[0]}»`);
  let t = r.txt;
  for (const d of DATA) t = t.split(d).join('');
  const mix = lang === 'pl' || lang === 'en' ? /[\u0400-\u04FF]{2,}[^\n]{0,20}/.exec(t) : lang === 'ru' ? /[^\n]{0,12}[іїєґІЇЄҐ][^\n]{0,12}/.exec(t) : /[^\n]{0,12}[ыэъёЫЭЪЁ][^\n]{0,12}/.exec(t);
  if (mix) bad.push(`чужой язык «${mix[0].trim()}»`);
  return ok(`${lang} ${r.w}px · ${name}`, !bad.length, bad.join('; '));
}

/* ═══════════════════════════════ запуск ═══════════════════════════════ */
(async () => {
  staticChecks();

  /* ---------- подготовка: свои сотрудники и заказы ---------- */
  const me0 = await api(null, 'GET', 'me');
  if (me0.setup) { execFileSync('node', [path.join(__dirname, 'seed.mjs'), BASE], { stdio: 'ignore' }); console.log('     (база была пустой — залиты демо-данные seed.mjs)'); }
  const owner = jar();
  await api(owner, 'POST', 'auth/login', { phone: '+48500100200', secret: 'password123' });
  const ownerName = (await api(owner, 'GET', 'me')).me.name;
  DATA.push(ownerName, 'Русский', 'Українська');                           // названия языков в переключателе — всегда на своём языке
  const today = wDate(), u = String(Date.now()).slice(-6);
  const vans = (await api(owner, 'GET', 'crm/vans')).vans.filter((v) => v.active !== 0);
  const van = vans[0];
  for (const v of vans) if (v.name) DATA.push(v.name);
  const staff = {};
  for (const [k, name, role, pin, lang, n] of [['lead', 'Piotr Lider', 'lead', '1357', 'ru', 1], ['mover', 'Marek Tragarz', 'mover', '2468', 'uk', 2], ['driver', 'Olek Kierowca', 'driver', '3579', 'pl', 3]]) {
    const phone = `6${n}${u}${n}`;
    staff[k] = { id: (await api(owner, 'POST', 'crm/staff', { name, phone, role, secret: pin, lang })).id, phone, pin, name };
  }
  const mkJob = async (date, window, client) => {
    const id = (await api(owner, 'POST', 'crm/jobs', { client: { name: client, phone: `50${u}${Math.floor(Math.random() * 9)}`, lang: 'pl' }, level: 3, date, window, notes: 'Kod do bramy 1590',
      move: { level: 3, from: { place: 'Warszawa, Mokotów', floor: 2, lift: true }, to: { place: 'Warszawa, Bemowo', floor: 4, lift: true }, list: [{ id: 'bed', n: 1 }, { id: 'tv', n: 1 }], boxes: 3 } })).id;
    await api(owner, 'PUT', `crm/jobs/${id}/crew`, { crew: [{ staff_id: staff.lead.id, role: 'lead', van_id: van.id }, { staff_id: staff.mover.id, role: 'mover', van_id: van.id }, { staff_id: staff.driver.id, role: 'driver', van_id: van.id }] });
    return id;
  };
  const jobA = await mkJob(today, '10:00–11:00', 'Jan Testowy');       // полный сценарий
  const jobB = await mkJob(today, '15:00–16:00', 'Ewa Offline');       // без сети + экраны на 4 языках
  await mkJob(addDays(today, 1), '9:00–10:00', 'Adam Jutro');
  await mkJob(addDays(today, 3), '12:00–13:00', 'Zofia Tydzien');
  const codes = (await api(owner, 'POST', 'crm/labels', { count: 8 })).codes;
  const odo = Math.max(Number(van.odometer) || 0, 100000) + 37;
  // бригадир: вчерашний день не закрыт (для «день не закрыт») и чужая коробка (в заказе B) — для отказа сервера
  const leadApi = jar();
  await api(leadApi, 'POST', 'auth/login', { phone: staff.lead.phone, secret: staff.lead.pin });
  await api(leadApi, 'POST', 'app/sync', { events: [
    { id: uuid(), type: 'day_start', job: null, at: new Date(`${addDays(today, -1)}T00:30:00+01:00`).toISOString(), p: {} },
    { id: uuid(), type: 'box_pack', job: jobB, at: new Date().toISOString(), p: { code: codes[7], room: 'hall', contents: 'Buty' } },
  ] });
  let tgOn = false;
  try { await api(owner, 'POST', 'crm/tg/connect', {}); tgOn = !!(await api(null, 'GET', 'public')).tg_bot; } catch (e) { /* проверим ниже */ }
  ok('подготовка: сотрудники, 4 заказа, наклейки, Telegram (поддельный) подключён', tgOn, 'crm/tg/connect не сработал — сервер запущен без TELEGRAM_API?');

  const br = await chromium.launch();

  /* ---------- вход: 4 языка × 2 ширины ---------- */
  await sec('вход', async () => {
    for (const [w, h] of [[390, 664], [360, 640]]) {
      const c = await br.newContext(ctxOpt(w, h)), p = await c.newPage();
      watch(p, 'login');
      for (const l of LANGS) {
        await p.goto(`${BASE}/app/?lang=${l}`);
        await p.locator('.login').waitFor();
        await screenCheck(p, 'вход', l);
        const fit = await p.evaluate(() => document.querySelector('.key--ok').getBoundingClientRect().bottom <= innerHeight + 1);
        ok(`${l} ${w}px · вход: клавиатура PIN целиком на экране`, fit);
      }
      if (w === 360) {
        await p.fill('[data-el="phone"]', staff.lead.phone);
        for (const d of '0000') await p.click(`.key[data-v="${d}"]`);
        await p.click('.key--ok');
        await p.waitForFunction(() => document.querySelector('.login__msg.is-err')?.textContent.length > 3, null, { timeout: 8000 });
        ok('вход: неверный PIN — понятная ошибка, остаёмся на входе', await p.locator('.login').count() === 1);
      }
      await c.close();
    }
  });

  /* ═════════ 2. бригадир: полный сценарий (iPhone 13) ═════════ */
  const ctx = await br.newContext(ctxOpt(390, 664));
  const page = await ctx.newPage();
  watch(page, 'lead');
  const syncSizes = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/os/app/sync')) { try { syncSizes.push(JSON.parse(r.postData() || '{}').events.length); } catch (e) { /* */ } } });
  const A = H(page);
  let payDue = 0;

  await sec('бригадир: день и проверка буса', async () => {
    await A.login(staff.lead.phone, staff.lead.pin, 'ru');
    ok('вход с экранной клавиатуры → «Сегодня»', await A.has('.hello'));
    await page.evaluate(() => navigator.serviceWorker.ready);
    ok('«день не закрыт» (вчерашний) виден на «Сегодня»', (await A.text('.hello__warn')).includes('не закрыт'));
    ok('«Сегодня»: 2 заказа сегодня, завтра и кнопка «дальше на неделе»', (await page.locator('[data-act="open-job"]').count()) === 3 && await A.has('[data-act="week"]'));
    await A.shot('01-today');
    await page.locator('[data-act="day-start"]').first().dblclick();        // двойное касание
    await A.see('.sheet--consent');
    ok('первое «Начать день» → уведомление о записи времени и места', (await A.text('.sheet--consent')).includes('22³'));
    await A.shot('02-consent');
    await A.tap('[data-act="consent-ok"]');
    await A.see('[data-act="van-send"]');
    ok('после начала дня бригадиру открывается проверка буса', true);
    ok('проверка буса: бус заказа выбран сам, кнопка выключена, пока ничего не отмечено', (await A.has(`[data-act="van-pick"][data-v="${van.id}"][aria-pressed="true"]`)) && await A.has('[data-act="van-send"].is-off'));
    await page.fill('[data-el="van-odo"]', String(odo));
    await A.tap('[data-act="van-fuel"][data-v="3"]', { wait: 80 });
    await A.tap('[data-act="van-all"]', { wait: 80 });
    await A.tap('[data-act="van-kit"][data-v="9"]', { wait: 80 });
    await page.fill('[data-el="van-note"]', 'Brak apteczki');
    ok('проверка буса: «не хватает 1» на главной кнопке', /1/.test(await A.text('[data-act="van-send"]')) && (await page.locator('.checks .check.on').count()) === 10);
    await A.shot('03-van');
    await A.tap('[data-act="van-send"]');
    await A.see('.daybox');
    const t1 = wTime(), t0 = wTime(new Date(Date.now() - 60000)), since = await A.text('.daybox__s');
    ok('время на экране — варшавское (телефон в другом поясе)', since.includes(t1) || since.includes(t0), since);
    ok('после проверки напоминание «бус не проверен» исчезло', !(await A.has('.hello .vanbox')));
  });

  await sec('бригадир: шаги 1–3 (чек-листы и фото)', async () => {
    await A.tap(`[data-act="open-job"][data-v="${jobA}"]`);
    await A.see('.jhead');
    ok('заказ: цена и «к оплате» видны бригадиру, заметка менеджера на месте', (await A.has('.sum .tot')) && (await A.text('.note')).includes('1590'));
    await A.shot('04-job');
    await A.tap('.dock [data-act="stage"]');
    for (const [n, ph] of [[1, 1], [2, 2], [3, 4]]) {
      await A.see('[data-act="stage-cta"]');
      ok(`шаг ${n}: кнопка выключена, пока нет галочек и фото`, (await A.stepNo()) === n && await A.has('[data-act="stage-cta"].is-off'));
      await A.checks(); await A.photos(ph);
      if (n === 3) await A.shot('05-stage3');
      await A.cta();
      await page.waitForFunction((k) => Number((document.querySelector('.view .k')?.textContent.match(/\d+/) || [])[0]) === k + 1, n, { timeout: 8000 });
    }
    ok('шаги 1–3 пройдены, открыт шаг 4', (await A.stepNo()) === 4);
  });

  await sec('бригадир: упаковка, вещи, погрузка', async () => {
    await A.tap('[data-act="scan"][data-v="pack"]');
    await A.see('[data-scan]');
    for (const [i, room] of [[0, 'kitchen'], [1, 'bed'], [2, 'living']]) {
      await A.tap(`[data-scan] .room[data-v="${room}"]`, { wait: 80 });
      await A.code(codes[i]);
      await A.see('.sheet--box');
      await page.fill('[data-el="bx-note"]', ['Talerze', 'Posciel', 'Ksiazki'][i]);
      if (i === 0) await A.tap('[data-act="bx-tg"][data-v="fragile"]', { wait: 80 });
      if (i === 1) await A.tap('[data-act="bx-tg"][data-v="first"]', { wait: 80 });
      if (i === 0) { await page.locator('input[data-bxph]').setInputFiles(IMG); await page.locator('.sheet--box .ph--fill').waitFor(); await A.shot('06-box'); }
      await A.tap('[data-act="bx-save"]');
      await page.locator('.sheet--box').waitFor({ state: 'detached' });
    }
    ok('сканер (ввод кода): 3 коробки упакованы по комнатам', (await A.text('.meter__n')).startsWith('3'));
    await A.shot('07-scanner');
    await A.tap('.scan__top [data-act="sc-close"]');
    await A.tap('.view [data-act="go"][data-v="items"]');
    for (let i = 0; i < 2; i++) {
      await A.tap(`.item >> nth=${i}`);
      await A.tap('.sheet--item .ladder button.is-next');
      if (i === 0) await A.shot('08-item');
      await A.tap('.sheet [data-act="sheet-close"]');
    }
    await A.tap('.bar [data-act="back"]');
    await A.cta();
    await A.see('[data-act="scan"][data-v="load"]');
    ok('шаг 5: без сканирования дальше не пускает', await A.has('[data-act="stage-cta"].is-off'));
    await A.tap('[data-act="scan"][data-v="load"]');
    for (const c of codes.slice(0, 3)) await A.code(c);
    await A.code(codes[7]);                                                   // коробка другого заказа → сервер откажет навсегда
    await A.tap('.scan__top [data-act="sc-close"]');
    await page.locator('.net--bad').waitFor({ timeout: 20000 });
    await A.tap('.net--bad');
    await A.see('.sheet--rej');
    ok('отказ сервера (чужая коробка): причина по-русски в списке', (await A.text('.sheet--rej')).includes('другому заказу'), await A.text('.sheet--rej'));
    await A.shot('09-rejected');
    await A.tap('[data-act="rej-ok"]');
    await page.locator('.net--bad').waitFor({ state: 'detached' });
    ok('после отказа чужая коробка не числится в заказе', (await A.text('.big')).startsWith('3'));
    await page.locator('[data-act="stage-cta"]:not(.is-off)').waitFor();
    await page.waitForTimeout(400);
    await page.locator('[data-act="stage-cta"]').dblclick();                  // двойное касание: «Всё в бусе» не должно закрыть ещё и «В пути»
    await page.waitForTimeout(900);
    ok('двойное касание главной кнопки закрывает только один шаг', (await A.stepNo()) === 6, `шаг ${await A.stepNo()}`);
  });

  await sec('бригадир: дорога, выгрузка, материалы, сборка', async () => {
    await A.cta();
    await A.tap('[data-act="scan"][data-v="unload"]');
    for (const c of codes.slice(0, 3)) await A.code(c);
    ok('выгрузка: скан показывает комнату, куда нести', await A.has('.roomcard'));
    await A.code(codes[0]);                                                   // второй скан — «в комнате»
    ok('второй скан коробки отмечает её «в комнате»', (await A.text('.scan__hint')).includes('1'));
    await A.tap('.scan__top [data-act="sc-close"]');
    await A.cta();
    await A.see('[data-act="mat-send"]');
    ok('бригадир после выгрузки: «Сколько ушло материалов» (коробки подставлены по наклейкам)', (await page.locator('.mrow.on [data-el="mat-q"]').first().inputValue()) === '3');
    const tape = page.locator('.mrow', { hasText: '48' }).first();
    await tape.locator('[data-act="mat-inc"]').click(); await page.waitForTimeout(150);
    await page.locator('.mrow', { hasText: '48' }).first().locator('[data-act="mat-inc"]').click();
    await A.shot('10-materials');
    await A.tap('[data-act="mat-send"]');
    await A.see('[data-act="stage-cta"]');
    ok('после материалов — шаг 8', (await A.stepNo()) === 8);
    await A.tap('.view [data-act="go"][data-v="items"]');
    for (let i = 0; i < 2; i++) {
      await A.tap(`.item >> nth=${i}`);
      for (let k = 0; k < 6 && (await A.has('.sheet--item .ladder button.is-next')); k++) await A.tap('.sheet--item .ladder button.is-next', { wait: 120 });
      await A.tap('.sheet [data-act="sheet-close"]');
    }
    ok('вещи: все этапы пройдены', (await page.locator('.item .badge--ok').count()) === 2);
    await A.tap('.bar [data-act="back"]');
    await A.checks(); await A.cta();
    await A.see('[data-act="hand-sign"]');
  });

  await sec('бригадир: доп. работа, происшествие, приёмка, возврат, конец дня', async () => {
    await A.tap('.bar [data-act="back"]');
    await A.see('.jhead');
    ok('заказ: карточка «Материалы — указаны»', (await A.text('[data-act="go"][data-v="materials"]')).includes('Указаны'));
    await A.tap('.quick [data-v="extra"]');
    await A.tap('[data-act="x-inc"]');
    await page.fill('[data-el="x-title"]', 'Wniesienie sejfu');
    await page.fill('[data-el="x-price"]', '120');
    await A.tap('[data-act="x-custom"]', { wait: 100 });
    await A.shot('11-extra');
    await A.tap('[data-act="x-sign"]');
    await A.see('.sheet--sign');
    ok('доп. работа: без подписи «Клиент согласен» выключена', await A.has('[data-act="sg-yes"].is-off'));
    await A.sign();
    await A.shot('12-sign');
    await A.tap('[data-act="sg-yes"]:not(.is-off)');
    await A.see('[data-act="ch-done"]');
    ok('доп. работа подписана клиентом: 2 работы согласованы', (await page.locator('[data-act="ch-done"]').count()) === 2);
    await A.tap('[data-act="ch-done"]');
    await A.tap('.bar [data-act="back"]');
    await A.tap('.quick [data-act="incident"]');
    await A.tap('[data-act="in-kind"][data-v="damage"]', { wait: 100 });
    await page.fill('[data-el="in-text"]', 'Rysa na blacie, 2 cm');
    await page.locator('input[data-inph]').setInputFiles(IMG);
    await page.locator('.sheet--inc .ph--fill').waitFor();
    await A.shot('13-incident');
    await A.tap('[data-act="in-send"]');
    await page.locator('.sheet--inc').waitFor({ state: 'detached' });
    await A.tap('.dock [data-act="stage"]');
    await A.see('[data-act="hand-sign"]');
    ok('приёмка: без фото «после» и способа оплаты подпись выключена', await A.has('[data-act="hand-sign"].is-off'));
    await A.photos(2);
    await A.tap('[data-act="rate"][data-v="5"]', { wait: 80 });
    await A.tap('[data-act="pay"][data-v="cash"]', { wait: 80 });
    await page.fill('[data-el="hand-note"]', 'Wszystko w porzadku');
    payDue = Math.round(parseFloat((await page.locator('[data-el="hand-amount"]').inputValue()).replace(/\s/g, '').replace(',', '.')) * 100);
    ok('приёмка: сумма к оплате посчитана (цена + доп. работы)', payDue > 0);
    await A.shot('14-handover');
    await A.tap('[data-act="hand-sign"]:not(.is-off)');
    await A.see('.sheet--sign');
    await A.sign();
    await A.tap('[data-act="sg-yes"]:not(.is-off)');
    await page.waitForFunction(() => Number((document.querySelector('.view .k')?.textContent.match(/\d+/) || [])[0]) === 10, null, { timeout: 8000 });
    await A.checks(); await A.photos(1); await A.cta();
    await A.see('.done');
    ok('после «Возврат на базу» — экран «Заказ закрыт»', (await A.text('.done__t')).length > 3);
    await A.shot('15-job-done');
    await A.tap('[data-act="done-close"]');
    await A.see('.hello');
    ok('очередь ушла на сервер, полоска связи пустая', (await A.synced()) && !(await A.text('[data-net]')));
  });

  await sec('бригадир: «Мой день», «Неделя», «Ещё»', async () => {
    await A.tap('.tab[data-v="time"]');
    await A.see('.seg2');
    await page.locator('[data-open-day]').waitFor({ timeout: 10000 }).catch(() => null);
    ok('«Мой день»: часы идут, проверка буса отмечена', /\d:\d\d:\d\d/.test(await A.text('.hello [data-clock]')) && await A.has('.vanbox--ok'), await A.text('.hello'));
    ok('«Мой день»: «день не закрыт» из app/hours (вчерашний)', (await A.text('[data-open-day]')).includes('не закрыт'));
    await A.shot('16-my-day');
    await A.tap('[data-act="time-tab"][data-v="week"]');
    await A.see('[data-week-total]');
    await page.waitForFunction(() => document.querySelectorAll('.wk__r').length === 7, null, { timeout: 10000 });
    const wk = await A.text('.view');
    ok('«Неделя»: 7 дней с часами, заказы на 7 дней, заработка нет', (await page.locator('.ag').count()) === 4 && !/zł/.test(wk), wk.slice(0, 80));
    await A.shot('17-week');
    await A.tap('.tab[data-v="more"]');
    await A.see('.rows');
    await page.waitForFunction(() => /zł/.test(document.querySelector('.rowb[data-v="cash"]')?.textContent || ''), null, { timeout: 10000 });
    await A.shot('18-more');
    await A.tap('.rowb[data-v="cash"]');
    await A.see('[data-cash]');
    const zl = (gr) => `${new Intl.NumberFormat('ru-RU').format(gr / 100).replace(/[\u00A0\u202F]/g, ' ')} zł`;
    ok(`наличные: «У вас на руках» = принятая оплата (${zl(payDue)})`, (await A.text('[data-cash]')) === zl(payDue), await A.text('[data-cash]'));
    await api(owner, 'POST', 'crm/cash/handover', { staff_id: staff.lead.id, amount: 10000, note: 'Biuro' });
    await page.evaluate(() => window.AppStore.load('cash', true));
    await page.waitForFunction(() => document.querySelectorAll('.lst__r .minus').length === 1, null, { timeout: 8000 });
    ok('наличные: передача менеджеру появилась в истории, сумма уменьшилась', (await A.text('[data-cash]')) === zl(payDue - 10000));
    await A.shot('19-cash');
    await A.tap('.bar [data-act="back"]');
    await A.tap('.rowb[data-v="off"]');
    await A.tap('[data-act="off-new"]');
    await A.see('.sheet--off');
    await A.tap('[data-act="off-kind"][data-v="vacation"]', { wait: 100 });
    await page.fill('[data-el="off-from"]', addDays(today, 10));
    await page.fill('[data-el="off-to"]', addDays(today, 12));
    await page.fill('[data-el="off-note"]', 'Wyjazd');
    await A.shot('20-off-sheet');
    await A.tap('[data-act="off-send"]');
    await page.locator('.lst__r').first().waitFor();
    await A.synced();
    await page.waitForFunction(() => document.querySelector('.lst__r .badge--amber'), null, { timeout: 10000 });
    ok('выходной: просьба в списке со статусом «Ждёт ответа» (3 дня)', (await A.text('.lst__r')).includes('3') && (await page.locator('.lst__r').count()) === 1);
    const off = (await api(owner, 'GET', 'crm/off?status=asked')).off.filter((x) => x.staff_id === staff.lead.id);
    if (off[0]) await api(owner, 'PATCH', `crm/off/${off[0].id}`, { status: 'ok' });
    await page.evaluate(() => window.AppStore.load('off', true));
    await page.waitForFunction(() => document.querySelector('.lst__r .badge--ok'), null, { timeout: 8000 });
    ok('выходной: после решения менеджера статус «Согласовано»', off.length === 1);
    await A.shot('21-off');
    await A.tap('.bar [data-act="back"]');
    await A.tap('.rowb[data-v="rules"]');
    await A.see('.rules');
    ok('«Стандарты MELBUS»: 12 правил', (await page.locator('.rules li').count()) === 12);
    await A.shot('22-rules');
    await A.tap('.bar [data-act="back"]');
  });

  await sec('бригадир: Telegram', async () => {
    await A.see('[data-tg="off"]');
    await A.tap('[data-act="tg-link"]');
    await A.see('[data-tg-url]');
    const href = await page.locator('[data-tg-url]').getAttribute('href');
    ok('Telegram: ссылка привязки t.me/<бот>?start=s_…', /^https:\/\/t\.me\/\w+\?start=s_\w+$/.test(href || ''), href);
    await A.shot('23-tg-link');
    await fetch(`${TG}/_update`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: { chat: { id: Number(u), type: 'private' }, text: `/start ${String(href).split('start=')[1]}`, from: { language_code: 'ru', first_name: 'Piotr' } } }) });
    await A.see('[data-tg="on"]', 15000);
    ok('Telegram: после «Start» у бота — «подключён», лист закрылся сам', !(await A.has('.sheet--tg')));
    await A.tap('[data-act="tg-off"]');
    await A.tap('[data-act="cf-yes"]');
    await A.see('[data-tg="off"]');
    ok('Telegram: «Отключить» возвращает кнопку подключения', true);
    await page.route('**/api/os/app/tg/link', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: '{"ok":false,"error":"tg_off"}' }));
    await A.tap('[data-act="tg-link"]', { wait: 800 });
    await page.locator('[data-tg]').waitFor({ state: 'detached' });
    ok('Telegram: бот отключён (tg_off) — блок скрыт', true);
    await page.unroute('**/api/os/app/tg/link');
    await page.route('**/api/os/public', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await page.reload(); await A.see('.hello');
    await page.evaluate(() => window.AppStore.load('pub', true));
    await A.tap('.tab[data-v="more"]');
    await A.see('.rows'); await page.waitForTimeout(500);
    ok('Telegram: в настройках фирмы бота нет — блок не показывается', !(await A.has('[data-tg]')));
    await page.unroute('**/api/os/public');
    await page.evaluate(() => window.AppStore.load('pub', true));
  });

  await sec('бригадир: конец дня', async () => {
    await A.tap('.tab[data-v="today"]');
    await A.tap('[data-act="day-end"]');
    await A.tap('[data-act="cf-yes"]');
    await A.see('.done');
    await A.shot('24-day-done');
    await A.tap('[data-act="done-close"]');
    await A.see('.hello');
    ok('день закончен: на «Сегодня» итог дня', (await A.text('.daybox')).length > 3 && await A.synced());
  });

  /* ═════════ 3. сервер: всё записано по одному разу ═════════ */
  await sec('сервер', async () => {
    const j = (await api(owner, 'GET', `crm/jobs/${jobA}`)).job;
    const n = (type) => j.events.filter((e) => e.type === type).length;
    ok('сервер: заказ завершён, все 10 шагов готовы', j.status === 'done' && j.stages.length === 10 && j.stages.every((s) => s.status === 'done'), `${j.status} ${j.stages.map((s) => s.status[0]).join('')}`);
    ok('сервер: оплата одна — наличные, на всю сумму; долга нет', j.payments.length === 1 && j.payments[0].method === 'cash' && j.payments[0].amount === payDue && j.due === 0, JSON.stringify(j.payments.map((x) => [x.method, x.amount])));
    ok('сервер: 3 коробки (2 выгружены, 1 в комнате), хрупкая и «первая ночь» отмечены', j.boxes.length === 3 && j.boxes.filter((b) => b.status === 'unloaded').length === 2 && j.boxes.filter((b) => b.status === 'placed').length === 1
      && j.boxes.filter((b) => b.fragile).length === 1 && j.boxes.filter((b) => b.first_night).length === 1, j.boxes.map((b) => b.status).join(','));
    const sig9 = j.stages.find((s) => s.stage === 9).checklist;
    ok('сервер: приёмка — подпись клиента, оценка 5, замечание', !!(sig9 && sig9.signature) && j.rating === 5 && n('handover') === 1 && j.photos.filter((x) => x.kind === 'signature').length === 2, JSON.stringify(sig9));
    const ex = j.changes.filter((c) => !c.included);
    ok('сервер: 2 доп. работы согласованы подписью (одна сделана), сумма учтена', ex.length === 2 && ex.every((c) => ['approved', 'done'].includes(c.status) && c.approved_via === 'signature') && ex.filter((c) => c.status === 'done').length === 1 && j.extras_total > 0);
    ok('сервер: происшествие одно, с фото', j.incidents.length === 1 && j.photos.filter((x) => x.kind === 'damage' && x.incident_id === j.incidents[0].id).length === 1);
    ok('сервер: обязательные фото на месте (одометр 2, парковка 2, «до» 4, «после» 2, коробка 1), у всех есть превью',
      ['odometer:2', 'parking:2', 'before:4', 'after:2', 'box:1'].every((x) => j.photos.filter((ph) => ph.kind === x.split(':')[0]).length === Number(x.split(':')[1])) && j.photos.every((ph) => ph.has_thumb), j.photos.map((ph) => ph.kind).join(','));
    ok('сервер: вещи доведены до конца', j.items.length === 2 && j.items.every((i) => i.step === i.stepNames.length));
    ok('сервер: события не задвоены (шаги, оплата, приёмка, материалы — по одному)', n('payment') === 1 && n('handover') === 1 && n('materials') === 1 && [1, 2, 3, 4, 5, 6, 7, 8, 10].every((s) => j.events.filter((e) => e.type === 'stage_done' && e.text.length && j.stages.find((x) => x.stage === s)).length >= 1) && n('stage_done') === 9, `stage_done ${n('stage_done')}`);
    const m = await api(owner, 'GET', `crm/jobs/${jobA}/materials`);
    const mq = (code) => Number(m.crew && (m.crew.items.find((x) => x.item_id === (m.items.find((i) => i.code === code) || {}).item_id) || {}).qty) || 0;
    ok('сервер: материалы от бригадира — 3 коробки и 2 рулона скотча', !!m.crew && mq('box_std') === 3 && mq('tape') === 2, JSON.stringify(m.crew && m.crew.items));
    const v = (await api(owner, 'GET', 'crm/vans')).vans.find((x) => x.id === van.id);
    const kit = (await api(owner, 'GET', 'crm/dash')).attention.van_kit.filter((x) => x.van_id === van.id);
    ok('сервер: проверка буса — одометр обновлён, нехватка (аптечка) дошла до Пульта', v.odometer === odo && kit.length === 1 && kit[0].missing.length === 1 && kit[0].missing[0].i === 9, `${v.odometer} ${JSON.stringify(kit[0] && kit[0].missing)}`);
    const tm = (await api(leadApi, 'GET', 'app/jobs')).time.filter((x) => Date.now() - Date.parse(x.at) < 3.6e6);
    ok('сервер: «начал день» и «закончил день» — по одному (двойное касание не задвоило)', tm.filter((x) => x.kind === 'day_start').length === 1 && tm.filter((x) => x.kind === 'day_end').length === 1, tm.map((x) => x.kind).join(','));
    ok('сервер: Telegram отвязан, просьба о выходном одна', (await api(leadApi, 'GET', 'me')).me.tg === false && (await api(leadApi, 'GET', 'app/off')).off.length === 1);
    ok('отправка: в одном запросе не больше 8 событий', syncSizes.length > 5 && Math.max(...syncSizes) <= 8, `макс. ${Math.max(...syncSizes)}`);
  });

  /* ═════════ 4. без сети ═════════ */
  await sec('без сети', async () => {
    const cached = await page.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks.find((k) => k.startsWith('melbus-app-'))); return { names: ks.filter((k) => k.startsWith('melbus-app-')), n: (await c.keys()).length, ctl: !!navigator.serviceWorker.controller }; });
    ok('офлайн-кэш установлен (один кэш, оболочка внутри, страница под управлением)', cached.names.length === 1 && cached.n >= 20 && cached.ctl, JSON.stringify(cached));
    await A.tap(`[data-act="open-job"][data-v="${jobB}"]`);
    await A.see('.jhead');
    await ctx.setOffline(true);
    await A.tap('.dock [data-act="stage"]');
    await A.see('[data-act="stage-cta"]');
    await A.checks(); await A.photos(1); await A.cta();
    await page.waitForFunction(() => Number((document.querySelector('.view .k')?.textContent.match(/\d+/) || [])[0]) === 2, null, { timeout: 8000 });
    await A.checks(); await A.photos(2); await A.cta();
    await page.waitForFunction(() => Number((document.querySelector('.view .k')?.textContent.match(/\d+/) || [])[0]) === 3, null, { timeout: 8000 });
    await A.tap('.bar [data-act="back"]');
    await A.tap('.quick [data-act="incident"]');
    await A.tap('[data-act="in-kind"][data-v="access"]', { wait: 100 });
    await page.fill('[data-el="in-text"]', 'Winda nie dziala');
    await page.locator('input[data-inph]').setInputFiles(IMG);
    await page.locator('.sheet--inc .ph--fill').waitFor();
    await A.tap('[data-act="in-send"]');
    await page.locator('.sheet--inc').waitFor({ state: 'detached' });
    await A.tap('.quick [data-act="scan"]');
    await A.code(codes[4]);
    await A.see('.sheet--box');
    await A.tap('[data-act="bx-save"]');
    await A.tap('.scan__top [data-act="sc-close"]');
    await page.waitForTimeout(1500);
    const before = await A.pending(), barTxt = await A.text('.net');
    ok(`без сети: полоска «Нет связи · N действий ждут отправки» (N = ${before})`, before >= 11 && barTxt.includes('Нет связи') && barTxt.includes(String(before)), barTxt);
    await A.shot('25-offline');
    await page.reload();
    await A.see('.view', 15000);
    await page.waitForTimeout(800);
    ok('без сети: приложение открылось из кэша после перезагрузки, очередь на месте', (await A.pending()) === before && await A.has('.hello'), `стало ${await A.pending().catch(() => '?')}`);
    await A.tap(`[data-act="open-job"][data-v="${jobB}"]`);
    await A.see('.jhead');
    ok('без сети: заказ открывается из телефона, сделанное видно (шаг 3 из 10)', (await page.evaluate(() => { const b = document.querySelector('.timer b'); return b.dataset.osText || b.textContent; })).trim() === '3/10');
    await A.tap('.tab[data-v="more"]');
    await A.tap('.rowb[data-v="rules"]');
    ok('без сети: «Стандарты MELBUS» открываются', (await page.locator('.rules li').count()) === 12);
    // сервер «занят»: на первый запрос отвечает только про 2 события и more: true
    let cut = 0;
    await page.route('**/api/os/app/sync', async (route) => {
      if (cut++) return route.continue();
      const body = JSON.parse(route.request().postData());
      const res = await route.fetch({ postData: JSON.stringify({ events: body.events.slice(0, 2) }) });
      const d = await res.json();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...d, more: true }) });
    });
    const sizes0 = syncSizes.length;
    await ctx.setOffline(false);
    ok('связь вернулась: очередь ушла целиком, полоска исчезла', (await A.synced(60000)) && !(await A.text('[data-net]')), `осталось ${await A.pending()}`);
    await page.unroute('**/api/os/app/sync');
    const sent = syncSizes.slice(sizes0);
    ok(`отправка после офлайна: пачки ≤ 8 (${sent.join(', ')}), ответ more: true обработан`, sent.length >= 2 && Math.max(...sent) <= 8 && cut >= 2);
    await sleep(1500);
    const j = (await api(owner, 'GET', `crm/jobs/${jobB}`)).job;
    const n = (type) => j.events.filter((e) => e.type === type).length;
    ok('сервер после офлайна: шаги 1 и 2 готовы, шаг 3 идёт — ничего не потеряно и не задвоено', j.stages.slice(0, 3).map((s) => s.status).join() === 'done,done,active' && n('stage_done') === 2 && n('incident') === 1 && j.incidents.length === 1 && n('box_pack') === 2,
      `${j.stages.slice(0, 3).map((s) => s.status)} done×${n('stage_done')} inc×${n('incident')} box×${n('box_pack')}`);
    ok('сервер после офлайна: 4 фото дошли (одометр, 2 парковка, происшествие), с превью', j.photos.length === 4 && j.photos.every((x) => x.has_thumb), `${j.photos.length}`);
  });

  /* ═════════ 5. грузчик и водитель: кнопки по роли ═════════ */
  await sec('грузчик', async () => {
    const c = await br.newContext(ctxOpt(360, 640)), p = await c.newPage();
    watch(p, 'mover');
    const M = H(p);
    await M.login(staff.mover.phone, staff.mover.pin, 'uk');
    await M.tap('[data-act="day-start"]');
    await M.tap('[data-act="consent-ok"]');
    await M.see('.daybox');
    await p.waitForTimeout(700);
    ok('грузчик: после начала дня проверки буса нет', !(await M.has('[data-act="van-send"]')) && !(await M.has('.vanbox')));
    await M.tap(`[data-act="open-job"][data-v="${jobB}"]`);
    await M.see('.jhead');
    ok('грузчик: в заказе нет цены и материалов', !(await M.has('.sum')) && !(await M.has('[data-v="materials"]')));
    await M.tap('.dock [data-act="stage"]');
    await M.see('[data-act="stage-cta"]');
    ok('грузчик: «Пропустить шаг» не показывается', !(await M.has('[data-act="stage-skip"]')) && !(await M.has('[data-act="stage-reopen"]')));
    await M.tap('.bar [data-act="back"]');
    await M.tap('.step[data-v="9"]');
    await M.see('.note--info');
    ok('грузчик: на приёмке нет оплаты и подписи — «подтверждает бригадир»', !(await M.has('.pay')) && !(await M.has('[data-act="hand-sign"]')) && !(await M.has('.sum')));
    await M.shot('26-mover-handover');
    await M.tap('.bar [data-act="back"]');
    await M.tap(`.tab[data-v="today"]`);
    await M.tap(`[data-act="open-job"][data-v="${jobA}"]`);
    await M.see('.jhead');
    ok('грузчик: в закрытом заказе нет карточки материалов', !(await M.has('[data-v="materials"]')));
    await M.tap('.tab[data-v="more"]');
    await M.see('.rows');
    ok('грузчик: в «Ещё» нет наличных и проверки буса, есть выходные и стандарты', !(await M.has('.rowb[data-v="cash"]')) && !(await M.has('.rowb[data-act="go-van"]')) && (await M.has('.rowb[data-v="off"]')) && await M.has('.rowb[data-v="rules"]'));
    await M.shot('27-mover-more');
    await M.synced();
    await c.close();
    const d = await br.newContext(ctxOpt(390, 664)), q = await d.newPage();
    watch(q, 'driver');
    const R = H(q);
    await R.login(staff.driver.phone, staff.driver.pin, 'pl');
    await R.tap('[data-act="day-start"]');
    await R.tap('[data-act="consent-ok"]');
    await R.see('[data-act="van-send"]');
    ok('водитель: после начала дня — проверка буса', true);
    await R.tap('.bar [data-act="back"]');
    await R.see('.hello .vanbox');
    ok('водитель: отложил проверку — на «Сегодня» напоминание с кнопкой', (await R.text('.hello .vanbox')).length > 5);
    await R.tap('.tab[data-v="more"]');
    await R.see('.rows');
    ok('водитель: в «Ещё» есть проверка буса, наличных нет', (await R.has('.rowb[data-act="go-van"]')) && !(await R.has('.rowb[data-v="cash"]')));
    await R.synced();
    await d.close();
    // новый сотрудник без заказов: сбой сервера → ошибка с «Повторить»; затем пустые состояния
    const np = `64${u}4`;
    await api(owner, 'POST', 'crm/staff', { name: 'Nowy Pakowacz', phone: np, role: 'packer', secret: '9753', lang: 'en' });
    const e = await br.newContext(ctxOpt(360, 640)), z = await e.newPage(), Z = H(z);
    await z.route('**/api/os/app/jobs*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"server"}' }));
    await Z.login(np, '9753', 'en');
    await Z.see('.empty--err');
    ok('сбой сервера: «Не получилось загрузить» и кнопка «Повторить»', await Z.has('[data-act="retry"][data-v="list"]'));
    await screenCheck(z, 'ошибка загрузки', 'en');
    await z.unroute('**/api/os/app/jobs*');
    watch(z, 'empty');
    await Z.tap('[data-act="retry"]');
    await Z.see('[data-empty="today"]');
    ok('«Повторить» загрузило данные; у нового сотрудника — «Сегодня заказов нет»', !(await Z.has('.empty--err')));
    await screenCheck(z, 'пусто · Сегодня', 'en');
    await Z.tap('.tab[data-v="time"]'); await Z.tap('[data-act="time-tab"][data-v="week"]', { wait: 150 }); await Z.see('[data-empty="week"]'); await screenCheck(z, 'пусто · Неделя', 'en');
    await Z.tap('.tab[data-v="more"]'); await Z.tap('.rowb[data-v="off"]'); await Z.see('.empty img'); await screenCheck(z, 'пусто · выходные', 'en');
    await e.close();
  });

  /* ═════════ 6. каждый экран: 4 языка × 2 ширины ═════════ */
  async function sweep(w, h) {
    const c = await br.newContext(ctxOpt(w, h)), p = await c.newPage();
    watch(p, `sweep${w}`);
    const S = H(p);
    await S.login(staff.lead.phone, staff.lead.pin, 'pl');
    for (const l of LANGS) {
      const chk = (name) => screenCheck(p, name, l);
      const backTo = async (sel) => { for (let i = 0; i < 4 && !(await S.has(sel)); i++) await S.tap('.bar [data-act="back"]', { wait: 200 }); };
      try {
        await p.goto(`${BASE}/app/?lang=${l}`);
        await S.see('.hello');
        await p.waitForTimeout(1800);                                      // карточки заказов перечитываются на новом языке
        await chk('Сегодня');
        await S.tap('[data-act="menu"]'); await S.see('.menu'); await chk('меню'); await S.tap('.menu-bg', { wait: 100 });
        await S.tap(`[data-act="open-job"][data-v="${jobB}"]`); await S.see('.jhead'); await chk('заказ');
        if (w === 390 && l === 'pl') await S.shot('30-pl-job');
        await S.tap('.dock [data-act="stage"]'); await S.see('[data-act="stage-cta"]'); await chk('шаг с чек-листом и фото');
        await S.tap('.bar [data-act="back"]');
        for (const [n, nm] of [[4, 'упаковка'], [5, 'погрузка'], [6, 'в пути'], [7, 'выгрузка'], [8, 'сборка'], [9, 'приёмка'], [10, 'возврат на базу']]) {
          await S.tap(`.step[data-v="${n}"]`, { wait: 250 }); await S.see('.view h1'); await chk(`шаг ${n} · ${nm}`);
          if (n === 9 && l === 'en' && w === 360) await S.shot('31-en-handover-360');
          await S.tap('.bar [data-act="back"]', { wait: 250 });
        }
        await S.tap('.quick [data-act="scan"]'); await S.see('[data-scan]'); await chk('сканер');
        for (const m of ['load', 'unload']) { await S.tap(`[data-act="sc-mode"][data-v="${m}"]`, { wait: 100 }); await chk(`сканер · ${m}`); }
        await S.tap('[data-act="sc-mode"][data-v="pack"]', { wait: 100 });
        await S.code(codes[5]); await S.see('.sheet--box'); await chk('лист коробки');
        if (l === 'uk' && w === 390) await S.shot('32-uk-box');
        await S.tap('.sheet [data-act="sheet-close"]'); await S.tap('.scan__top [data-act="sc-close"]');
        await S.tap('.quick [data-v="items"]'); await S.see('.item'); await chk('вещи');
        await S.tap('.item'); await S.see('.sheet--item'); await chk('лист вещи'); await S.tap('.sheet [data-act="sheet-close"]');
        await S.tap('.bar [data-act="back"]');
        await S.tap('.quick [data-v="extra"]'); await S.see('.xitem'); await chk('доп. работа');
        await S.tap('[data-act="x-inc"]'); await S.tap('[data-act="x-sign"]'); await S.see('.sheet--sign'); await chk('подпись клиента');
        await S.tap('.sheet-bg', { wait: 400 }).catch(() => null);
        await p.evaluate(() => document.querySelector('.sheet-bg')?.click());
        await S.tap('[data-act="x-dec"]', { wait: 300 });
        await S.tap('.bar [data-act="back"]');
        await S.tap('.quick [data-act="incident"]'); await S.see('.sheet--inc'); await chk('происшествие'); await p.evaluate(() => document.querySelector('.sheet-bg')?.click());
        await S.tap('.tab[data-v="time"]', { wait: 500 }); await S.see('.seg2');
        await S.tap('[data-act="time-tab"][data-v="day"]', { wait: 100 }); await chk('Мой день');
        await S.tap('[data-act="time-tab"][data-v="week"]', { wait: 100 }); await S.see('.wk__r'); await chk('Неделя');
        if (l === 'pl' && w === 360) await S.shot('33-pl-week-360');
        await S.tap('.tab[data-v="more"]'); await S.see('.rows'); await p.waitForTimeout(500); await chk('Ещё');
        if (l === 'en' && w === 390) await S.shot('34-en-more');
        await S.tap('.rowb[data-act="go-van"]'); await S.see('[data-act="van-send"]'); await chk('проверка буса');
        if (l === 'pl' && w === 360) await S.shot('35-pl-van-360');
        await S.tap('.bar [data-act="back"]');
        await S.tap('.rowb[data-v="cash"]'); await S.see('.lst__r'); await chk('наличные'); await S.tap('.bar [data-act="back"]');
        await S.tap('.rowb[data-v="off"]'); await S.see('.lst__r'); await chk('выходной и отпуск');
        await S.tap('[data-act="off-new"]'); await S.see('.sheet--off'); await chk('просьба о выходном'); await p.evaluate(() => document.querySelector('.sheet-bg')?.click());
        await S.tap('.bar [data-act="back"]', { wait: 450 });
        await S.tap('.rowb[data-v="rules"]'); await S.see('.rules'); await chk('Стандарты MELBUS');
        if (l === 'uk' && w === 360) await S.shot('36-uk-rules-360');
        await S.tap('.bar [data-act="back"]');
        await S.tap('[data-act="logout"]'); await S.see('.sheet'); await chk('выход (вопрос)'); await p.evaluate(() => document.querySelector('.sheet-bg')?.click());
        await S.tap('.tab[data-v="today"]', { wait: 450 });
        await S.tap(`[data-act="open-job"][data-v="${jobA}"]`); await S.see('.jhead'); await chk('закрытый заказ');
        await S.tap('[data-act="go"][data-v="materials"]'); await S.see('[data-act="mat-send"]'); await chk('материалы');
        if (l === 'ru' && w === 360) await S.shot('37-ru-materials-360');
        await S.tap('.bar [data-act="back"]');
        await S.tap('.step[data-v="9"]', { wait: 300 }); await S.see('.approved'); await chk('приёмка подписана');
        await backTo('.tabs');
      } catch (e) { ok(`${l} ${w}px · обход экранов дошёл до конца`, false, short(e)); }
    }
    await c.close();
  }
  if (!process.env.NO_SWEEP) await Promise.all([sweep(390, 664), sweep(360, 640)]);

  ok('во всех сценариях: нет ошибок страницы, консоли и «битых» файлов', !PROBLEMS.length, [...new Set(PROBLEMS)].slice(0, 6).join(' ‖ '));
  await br.close();
  console.log(`\n${failed ? 'ЕСТЬ ОШИБКИ' : 'Всё в порядке'}: ${pass} пунктов пройдено, ${failed} — нет.${SHOTS ? ` Снимки: ${SHOTS}` : ''}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('Проверка остановилась:', short(e)); process.exit(2); });
