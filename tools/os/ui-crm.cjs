// MELBUS OS — проверка Пульта (/team/) в настоящем браузере: Playwright, 1440 px и iPhone 13, владелец и менеджер.
// Нужен сервер с ПУСТОЙ базой после `node tools/os/seed.mjs <адрес>` и поддельный Telegram (tools/os/fake-tg.mjs), см. docs/crm/API.md:
//   node tools/os/ui-crm.cjs [http://localhost:8791] [http://localhost:8797]        (или BASE=… TG=… SHOTS=<папка для снимков>)
// Проходит все страницы на обеих ширинах, выполняет главное действие каждой и проверяет: нет ошибок страницы, нет горизонтальной
// прокрутки, нет «NaN / undefined / null» в тексте, на телефоне кнопки не ниже 44 px, менеджер не видит прибыль, ставки и «Настройки».
// Каждая проверка — одна строка; код выхода 1, если хоть одна не прошла.
const { chromium, devices } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');

const B = process.argv[2] || process.env.BASE || 'http://localhost:8791';
const TG = process.argv[3] || process.env.TG || 'http://localhost:8797';
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'crm-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const USERS = { owner: ['500100200', 'password123'], manager: ['500100201', 'password123'] };
let pass = 0, fail = 0;
const ok = (cond, name, detail = '') => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + String(detail).slice(0, 300) : ''}`); } return !!cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, role, phone, extra = {}) {
  const ctx = await browser.newContext({ ...(phone ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } }), deviceScaleFactor: 1, locale: 'ru-RU', ...extra });
  const page = await ctx.newPage();
  page._errs = [];
  page.on('pageerror', (e) => page._errs.push(`ошибка страницы: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page._errs.push(`консоль: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) page._errs.push(`сервер ${r.status()}: ${r.url()}`); });
  for (let i = 0; i < 5; i++) {   // сервер может перезапускаться — пробуем войти несколько раз
    try {
      await page.goto(`${B}/team/`); await page.waitForSelector('#gateForm', { timeout: 8000 });
      await page.fill('[name=phone]', USERS[role][0]); await page.fill('[name=secret]', USERS[role][1]);
      await page.click('#gateForm button[type=submit]');
      await page.waitForSelector('#app:not([hidden])', { timeout: 8000 });
      await ready(page);
      return page;
    } catch (e) { if (i === 4) throw e; await sleep(3000); }
  }
  return page;
}
const ready = (page) => page.waitForFunction(() => window.T && T.cur() && !document.querySelector('#view .loading') && !document.querySelector('#view .fail'), null, { timeout: 15000 }).then(() => sleep(350));
async function go(page, hash) {
  const want = hash.replace(/^#\/?/, '');
  await page.evaluate((h) => { if (location.hash === h || (h === '#/' && !location.hash)) T.go(h); else location.hash = h; }, hash);
  await page.waitForFunction((w) => { const c = window.T && T.cur(); if (!c || document.querySelector('#view .loading')) return false; const now = [c.page === 'today' ? '' : c.page, ...c.args].join('/'); return now === w; }, want, { timeout: 15000 });
  await sleep(450);
}
/** общие проверки страницы: ошибки, ширина, мусор в тексте, размер кнопок на телефоне */
async function audit(page, label, shot) {
  const m = await page.evaluate(() => {
    const v = document.querySelector('#view') || document.body, text = v.innerText;
    const small = innerWidth < 700 ? [...document.querySelectorAll('#view button, #view a.btn, #view .chip, #view select, #view input:not([type=checkbox]):not([type=radio]):not([type=hidden]), .tabbar a, .tabbar button')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5 && !e.closest('.vis, .sf, .thumbs') && !e.classList.contains('thumb'); })
      .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} ${Math.round(e.getBoundingClientRect().height)}px «${(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 20)}»`) : [];
    return { sw: document.documentElement.scrollWidth, iw: innerWidth, bad: text.match(/\bNaN\b|undefined|\bnull\b|\[object /g), failed: !!v.querySelector('.fail'), len: text.trim().length, small };
  });
  const errs = page._errs.splice(0);
  ok(!errs.length && !m.failed && m.len > 40, `${label}: открылась без ошибок`, errs.join(' | ') || (m.failed ? 'страница не загрузилась' : `текста ${m.len}`));
  ok(m.sw === m.iw, `${label}: нет горизонтальной прокрутки`, `${m.sw} > ${m.iw}`);
  ok(!m.bad, `${label}: в тексте нет NaN / undefined / null`, m.bad && m.bad.join(','));
  if (m.iw < 700) ok(!m.small.length, `${label}: кнопки не ниже 44 px`, m.small.slice(0, 4).join('; '));
  if (shot) { await sleep(1300); await page.screenshot({ path: path.join(SHOTS, `${shot}.png`) }); }   // ждём, пока докрутятся цифры-барабаны
}
/** ждём сообщение-тост; несколько вариантов текста — через «|» */
const toast = async (page, part) => { try { await page.waitForFunction((p) => [...document.querySelectorAll('.toast')].some((t) => p.split('|').some((x) => t.innerText.includes(x))), part, { timeout: 8000 }); return true; } catch { return false; } };
const modalGone = (page) => page.waitForFunction(() => document.querySelector('#modal').hidden, null, { timeout: 8000 }).then(() => true, () => false);
const viewText = (page) => page.evaluate(() => document.querySelector('#view').innerText);
const api = (page, method, p, body) => page.evaluate(async ([m, pp, b]) => { const r = await fetch(`/api/os/${pp}`, { method: m, headers: { 'x-mos': '1', ...(b ? { 'content-type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, d: await r.json().catch(() => null) }; }, [method, p, body]);
const tg = async (p, body) => (await fetch(TG + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();

const PAGES = (ids, owner) => [['#/', 'today'], ['#/leads', 'leads'], [`#/lead/${ids.lead}`, 'lead'], ['#/offers', 'offers'], ['#/schedule', 'schedule'], ['#/jobs', 'jobs'], ['#/new-job', 'new-job'],
  [`#/job/${ids.job}`, 'job'], [`#/job/${ids.job}/photos`, 'job-photos'], [`#/job/${ids.job}/boxes`, 'job-boxes'], [`#/job/${ids.job}/items`, 'job-items'], [`#/job/${ids.job}/extra`, 'job-extra'],
  [`#/job/${ids.job}/materials`, 'job-materials'], [`#/job/${ids.job}/money`, 'job-money'], [`#/job/${ids.job}/log`, 'job-log'], ['#/clients', 'clients'], [`#/client/${ids.client}`, 'client'],
  ['#/finance', 'finance'], ['#/finance/debts', 'finance-debts'], ['#/finance/cash', 'finance-cash'], ...(owner ? [['#/finance/expenses', 'finance-expenses'], ['#/finance/payroll', 'finance-payroll']] : []), ['#/finance/export', 'finance-export'],
  ['#/stock', 'stock'], ['#/staff', 'staff'], ['#/vans', 'vans'], ['#/labels', 'labels'], ['#/incidents', 'incidents'], ['#/reports', 'reports'], ['#/settings', 'settings']];

(async () => {
  const browser = await chromium.launch();
  try {
    /* ---------- 0. данные для проверки ---------- */
    console.log('0. Вход и данные');
    const od = await open(browser, 'owner', false);
    const leads = (await api(od, 'GET', 'crm/leads')).d.leads, jobs = (await api(od, 'GET', 'crm/jobs')).d.jobs, clients = (await api(od, 'GET', 'crm/clients')).d.clients;
    const ids = { lead: leads.find((l) => l.status === 'new' && l.phone)?.id || leads[0].id, job: jobs.find((j) => j.status === 'in_progress')?.id || jobs[0].id, job3: jobs.find((j) => !j.crew)?.id, client: clients.find((c) => Number(c.jobs))?.id || clients[0].id };
    ok(ids.job && ids.lead && ids.client && ids.job3, 'демо-данные на месте (заявка, заказ в работе, заказ без бригады, клиент)', JSON.stringify(ids));

    /* ---------- 1. все страницы, обе ширины, обе роли ---------- */
    for (const [role, phone] of [['owner', false], ['owner', true], ['manager', false], ['manager', true]]) {
      const w = phone ? 'm' : 'd';
      console.log(`1. Страницы: ${role === 'owner' ? 'владелец' : 'менеджер'}, ${phone ? 'iPhone 13 (390 px)' : '1440 px'}`);
      const page = role === 'owner' && !phone ? od : await open(browser, role, phone);
      for (const [hash, name] of PAGES(ids, role === 'owner')) { try { await go(page, hash); await audit(page, `${name} [${role[0]}/${w}]`, role === 'owner' || ['today', 'job', 'reports', 'staff', 'stock', 'finance', 'settings'].includes(name) ? `${name}-${role}-${w}` : null); } catch (e) { ok(false, `${name} [${role[0]}/${w}]: открылась`, e.message); } }
      if (role === 'manager') {
        const nav = await page.evaluate(() => [...document.querySelectorAll('#nav a')].map((a) => a.textContent.trim()).join('|'));
        ok(!/Настройки/.test(nav) && /Деньги/.test(nav) && /Склад/.test(nav), `менеджер [${w}]: в меню нет «Настроек»`, nav);
        await go(page, '#/settings'); ok(/только владелец/.test(await viewText(page)), `менеджер [${w}]: «Настройки» по прямой ссылке закрыты`);
        await go(page, `#/job/${ids.job}`); let t = await viewText(page); ok(!/Прибыль|Себестоимость|Топливо/.test(t) && /План \/ факт/.test(t), `менеджер [${w}]: в заказе нет прибыли и себестоимости`);
        await go(page, '#/reports'); t = await viewText(page); ok(!/Прибыль|прибыл|Себестоимость|Прочие расходы/.test(t) && /Выручка/.test(t), `менеджер [${w}]: в отчётах нет прибыли`);
        await go(page, '#/staff'); t = await viewText(page); ok(!/час \d|по ставкам|Ставка/.test(t), `менеджер [${w}]: у сотрудников не видно ставок`);
        await go(page, '#/stock'); t = await viewText(page); ok(!/Цена|На сумму|Остатки на сумму/.test(t), `менеджер [${w}]: на складе нет закупочных цен`);
        await go(page, '#/finance'); t = await viewText(page); ok(!/Расходы|Зарплата/.test(t) && /Получено за период/.test(t), `менеджер [${w}]: в «Деньгах» нет расходов и зарплаты`);
        await go(page, '#/finance/payroll'); ok(!/ведомость/i.test(await viewText(page)), `менеджер [${w}]: ведомость по прямой ссылке не открывается`);
        await go(page, '#/'); ok(!(await page.$('[data-setup]')), `менеджер [${w}]: нет блока «Что настроить»`);
        page._errs.splice(0);
      } else {
        const nav = await page.evaluate(() => document.querySelectorAll('#nav a').length);
        ok(nav === 14, `владелец [${w}]: в меню 14 разделов`, nav);
      }
      if (phone) {
        const bar = await page.evaluate(() => [...document.querySelectorAll('#tabbar a, #tabbar button')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.innerText.trim().replace(/\s*\d+$/, '')).join('|'));
        ok(bar === 'Сегодня|Заявки|Расписание|Заказы|Ещё', `[${role[0]}/m] нижняя панель: Сегодня · Заявки · Расписание · Заказы · Ещё`, bar);
        await page.click('#tabbar [data-nav-more]'); await sleep(500);
        const more = await page.evaluate(() => ({ open: document.body.classList.contains('side-open'), items: [...document.querySelectorAll('#nav a')].filter((a) => a.getBoundingClientRect().height > 0 && a.getBoundingClientRect().right <= innerWidth + 1).map((a) => a.innerText.trim().replace(/\s*\d+$/, '')) }));
        ok(more.open && more.items.includes('Клиенты') && more.items.includes('Рекламации') && !more.items.includes('Заявки'), `[${role[0]}/m] «Ещё» открывает остальные разделы`, more.items.join(','));
        await page.keyboard.press('Escape');
        await go(page, '#/schedule'); ok(await page.$('.agenda') && !(await page.$('.sc')), `[${role[0]}/m] расписание — список по дням`);
      }
      if (page !== od) await page.context().close();
    }

    /* ---------- 2. исправления ---------- */
    console.log('2. Исправления');
    await go(od, '#/');
    const cardFit = await od.evaluate(() => [...document.querySelectorAll('.crew')].every((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= r.right + 1); }));
    ok(cardFit && await od.$('.crew'), '«Сегодня»: в карточке переезда ничего не вылезает за рамку');
    await go(od, '#/schedule');
    const chips = await od.$$eval('.sc .sb', (l) => l.length);
    ok(chips > 0, 'расписание: в сетке недели есть заказы', chips);
    const buf = await od.screenshot({ fullPage: true, path: path.join(SHOTS, 'schedule-full-d.png') });
    const px = await od.evaluate(async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const r = document.querySelector('.sc__corner').getBoundingClientRect(); return [...x.getImageData(Math.round(r.left + 20), Math.round(r.top + scrollY + 20), 1, 1).data].slice(0, 3).join(','); }, buf.toString('base64'));
    ok(px === '255,255,255', 'расписание: сетка видна и на снимке всей страницы (раньше пропадала)', px);
    const ny = await open(browser, 'owner', false, { timezoneId: 'America/New_York' });
    const clock = await ny.evaluate(() => document.querySelector('.live').innerText.match(/\d\d:\d\d/)[0]);
    const waw = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(new Date());
    const diff = Math.abs((+clock.slice(0, 2) * 60 + +clock.slice(3)) - (+waw.slice(0, 2) * 60 + +waw.slice(3)));
    ok(diff <= 2 || diff >= 1438, 'время — по Варшаве, а не по часам устройства (устройство в Нью-Йорке)', `${clock} против ${waw}`);
    await ny.context().close();

    /* ---------- 3. действия ---------- */
    console.log('3. Действия');
    const R = String(Date.now()).slice(-6);
    // заявка + напоминание
    await od.click('.top [data-act="new-lead"]'); await od.waitForSelector('#modal:not([hidden]) [name=name]');
    await od.fill('#modal [name=name]', `Проверка ${R}`); await od.fill('#modal [name=phone]', `511${R}`); await od.selectOption('#modal [name=cb]', '1'); await od.fill('#modal [name=next_note]', 'Пришлёт видео');
    await od.click('#modal [data-ok]');
    await od.waitForFunction(() => T.cur()?.page === 'lead', null, { timeout: 10000 }); await sleep(500);
    const newLead = await od.evaluate(() => T.cur().args[0]);
    ok(/перезвонить завтра/.test(await viewText(od)), 'заявка добавлена, напоминание «перезвонить завтра» видно');
    await od.click('[data-cb] [data-cbd="0"]'); ok(await toast(od, 'Напомним сегодня'), 'напоминание перенесено на сегодня одним нажатием'); await sleep(600);
    await od.click('.jh__act [data-msg="wa"]'); await od.waitForSelector('#modal:not([hidden]) [data-text]');
    const waHref = async () => od.$eval('#modal [data-wa]', (a) => decodeURIComponent(a.href));
    await od.fill('#modal [data-text]', 'Dzień dobry! Test MELBUS.'); 
    ok((await waHref()).includes('Dzień dobry! Test MELBUS.') && (await waHref()).includes('wa.me/48511'), 'готовый текст клиенту: правка попадает в ссылку WhatsApp');
    await od.click('#modal [data-mx]');
    // перенос заявки
    await go(od, '#/leads');
    ok(/Пора звонить/.test(await viewText(od)), 'в заявках есть фильтр «Пора звонить»');
    await od.click(`[data-lead-move="${newLead}"]`); await od.click('.pop [data-to="contacted"]');
    ok(await toast(od, 'Связались'), 'заявка перенесена в «Связались»'); await sleep(700);
    ok(await od.$(`[data-col="contacted"] [data-lead="${newLead}"]`), 'карточка заявки стоит в новой колонке');
    // причины потери — из справочника
    await od.click(`[data-lead-move="${newLead}"]`); await od.click('.pop [data-to="lost"]'); await od.waitForSelector('#modal:not([hidden]) [data-reason]');
    ok((await od.$$eval('#modal [data-reason]', (l) => l.map((b) => b.innerText).join('|'))).includes('Дорого'), 'причины потери — списком из справочника');
    await od.click('#modal [data-reason="price"]'); ok(await toast(od, 'потерянной'), 'заявка отмечена потерянной с причиной «Дорого»'); await sleep(600);
    // бригада с предупреждением
    await go(od, `#/job/${ids.job3}`);
    await od.click('.jh__act [data-crew]'); await od.waitForSelector('#modal:not([hidden]) .crew-ed__r select');
    const lead0 = await od.evaluate(() => T.S.staff.find((s) => s.role === 'lead').id);
    await od.selectOption('#modal .crew-ed__r:first-child [data-f=staff_id]', lead0); await sleep(200);
    await od.click('#modal [data-ok]');
    ok(await toast(od, 'Бригада сохранена'), 'бригада назначена'); await sleep(700);
    ok((await viewText(od)).includes('Назначено: 1 чел.') || !!(await od.$('.jh__crew .ava')), 'бригада видна в карточке заказа');
    const sameDay = jobs.find((j) => j.id !== ids.job && j.crew && j.date);   // второй заказ того же человека в тот же день → предупреждение
    if (sameDay) {
      await api(od, 'PATCH', `crm/jobs/${ids.job3}`, { date: sameDay.date, window: sameDay.window });
      await go(od, `#/job/${ids.job3}`); await od.click('.jh__act [data-crew]'); await od.waitForSelector('#modal:not([hidden]) .crew-ed__r select');
      await od.selectOption('#modal .crew-ed__r:first-child [data-f=staff_id]', lead0); await od.click('#modal [data-ok]');
      const w = await od.waitForSelector('#modal:not([hidden]) [data-warns] li', { timeout: 8000 }).then(() => true, () => false);
      ok(w && /уже стоит на заказе|занят/.test(await od.$eval('#modal [data-warns]', (e) => e.innerText)), 'назначение бригады: предупреждение о занятом сотруднике показано после сохранения');
      if (w) await od.click('#modal [data-fine]');
    }
    // материалы
    await go(od, `#/job/${ids.job}/materials`);
    ok(/Бригадир сообщил расход/.test(await viewText(od)), 'материалы: предложение списания с числами бригадира');
    await od.fill('[data-mat] [data-mq="k_box_std"]', '11'); await od.click('[data-mat] button[type=submit]');
    ok(await toast(od, 'Склад обновлён'), 'материалы списаны со склада'); await sleep(900);
    ok(/Сохранить изменения/.test(await viewText(od)) && /11 шт/.test(await viewText(od)), 'материалы: «уже списано» показывает новое число');
    // клиент: сообщение прочитано
    await go(od, `#/job/${ids.job}`);
    if (await od.$('[data-seen]')) { await od.click('[data-seen]'); ok(await toast(od, 'прочитанным'), 'сообщение клиента отмечено прочитанным'); await sleep(500); } else ok(false, 'в заказе есть непрочитанное сообщение клиента');
    ok(/Клиент:/.test(await od.$eval('.jh__rt', (e) => e.innerText)), 'в заказе видна заметка клиента для бригады');
    // склад: приход
    await go(od, '#/stock');
    const q0 = await od.evaluate(async () => (await (await fetch('/api/os/crm/stock')).json()).items.find((i) => i.id === 'k_gloves').qty);
    await od.click('[data-mv="in"][data-id="k_gloves"]'); await od.waitForSelector('#modal:not([hidden]) [name=n]');
    await od.fill('#modal [name=n]', '20'); await od.fill('#modal [name=note]', 'Проверка'); await od.click('#modal [data-ok]');
    ok(await toast(od, `теперь ${q0 + 20}`), `склад: приход 20 пар перчаток (${q0} → ${q0 + 20})`); await sleep(700);
    ok(/Перчатки[\s\S]*Приход[\s\S]*\+20/.test(await od.$eval('#view', (e) => e.innerText.split('Последние движения')[1] || '')), 'склад: движение видно в истории');
    await od.click('[data-more="k_tape"]'); await od.click('.pop [data-a="count"]'); await od.waitForSelector('#modal:not([hidden]) [name=n]');
    await od.fill('#modal [name=n]', '30'); await od.click('#modal [data-ok]'); ok(await toast(od, 'теперь 30'), 'склад: пересчёт (инвентаризация) скотча → 30'); await sleep(500);
    // расход
    await go(od, '#/finance/expenses');
    await od.click('[data-exp-add]'); await od.waitForSelector('#modal:not([hidden]) [name=amount]');
    await od.fill('#modal [name=amount]', '123,45'); await od.fill('#modal [name=note]', `Проверка ${R}`); await od.click('#modal [data-ok]');
    ok(await toast(od, '123,45 zł'), 'расход 123,45 zł записан'); await sleep(700);
    ok((await viewText(od)).includes(`Проверка ${R}`), 'расход виден в таблице');
    const nExp = await od.$$eval('[data-exp-del]', (l) => l.length);
    await od.click('[data-exp-del]'); await od.waitForSelector('#modal:not([hidden]) [data-yes]'); await od.click('#modal [data-yes]');
    ok(await toast(od, 'Расход удалён'), 'расход удаляется только после подтверждения'); await sleep(700);
    ok((await od.$$eval('[data-exp-del]', (l) => l.length)) === nExp - 1, 'после удаления расходов в таблице на один меньше');
    // наличные
    await go(od, '#/finance/cash');
    if (await od.$('[data-cash]')) {
      await od.click('[data-cash]'); await od.waitForSelector('#modal:not([hidden]) [name=amount]');
      await od.fill('#modal [name=amount]', '99999'); await od.click('#modal [data-ok]'); await od.waitForSelector('#modal [data-ferr]:not([hidden])');
      ok(/больше, чем есть на руках/.test(await od.$eval('#modal [data-ferr]', (e) => e.innerText)) && (await od.inputValue('#modal [name=amount]')) === '99999', 'наличные: ошибка «больше, чем на руках» по-русски, введённое не пропало');
      await od.fill('#modal [name=amount]', '50'); await od.click('#modal [data-ok]');
      ok(await toast(od, 'Принято 50 zł'), 'наличные: «Принял наличные» 50 zł');
    } else ok(false, 'есть наличные у бригадира (демо-данные)');
    // выгрузки
    await go(od, '#/finance/export');
    const csv = await od.evaluate(async () => Promise.all([...document.querySelectorAll('[data-csv]')].map(async (a) => { const r = await fetch(a.href); const t = await r.text(); return `${a.dataset.csv}:${r.status}:${t.includes(';') ? 'ok' : 'пусто'}`; })));
    ok(csv.length === 5 && csv.every((x) => /:200:ok$/.test(x)), 'выгрузки: 5 таблиц скачиваются', csv.join(' '));
    // выходной
    await go(od, '#/staff');
    if (await od.$('[data-off-ok]')) { await od.click('[data-off-ok]'); ok(await toast(od, 'Согласовано'), 'просьба о выходном согласована'); await sleep(700); ok(/Согласовано/.test(await viewText(od)), 'выходной в списке со статусом «Согласовано»'); } else ok(false, 'есть просьба о выходном (демо-данные)');
    if (await od.$('[data-day]')) {
      await od.click('[data-day]'); await od.waitForSelector('#modal:not([hidden]) [name=at]'); await od.click('#modal [data-ok]');
      ok(await toast(od, 'День закрыт'), 'забытый день закрыт'); await sleep(500);
    } else ok(false, 'есть незакрытый день (демо-данные)');
    await od.click('[data-off]'); await od.waitForSelector('#modal:not([hidden]) [name=from]'); await od.click('#modal [data-ok]');
    ok(await toast(od, 'выходной'), 'сотруднику записан выходной'); await sleep(500);
    await go(od, '#/vans');
    await od.click('[data-ed]'); await od.waitForSelector('#modal:not([hidden]) [name=odometer]'); await od.fill('#modal [name=odometer]', '150000'); await od.click('#modal [data-ok]');
    ok(await toast(od, 'Бус сохранён'), 'бус: одометр сохранён'); await sleep(700);
    ok(/150 000 км/.test(await viewText(od)) && /Техосмотр до/.test(await viewText(od)) && /скоро срок/.test(await viewText(od)), 'бус: одометр, сроки техосмотра и страховки, пометка «скоро срок»');
    // рекламация
    await go(od, '#/incidents');
    await od.click('[data-inc]'); await od.waitForSelector('#modal:not([hidden]) [name=client_text]');
    await od.click('#modal [data-ist="done"]'); await od.fill('#modal [name=client_text]', 'Приносим извинения, мастер приедет в пятницу.'); await od.fill('#modal [name=amount]', '150'); await od.click('#modal [data-ok]');
    ok(await toast(od, 'Рекламация решена'), 'рекламация решена с ответом клиенту и компенсацией'); await sleep(700);
    await od.click('[data-st="done"]'); await sleep(700);
    ok(/мастер приедет в пятницу/.test(await viewText(od)) && /150 zł/.test(await viewText(od)), 'в решённых виден ответ клиенту и компенсация');
    await od.click('.ph [data-add]'); await od.waitForSelector('#modal:not([hidden]) [name=job]');
    await od.fill('#modal [name=job]', ids.job3); await od.fill('#modal [name=text]', `Клиент позвонил: поцарапан пол ${R}`); await od.click('#modal [data-ok]');
    ok(await toast(od, 'Рекламация добавлена'), 'рекламация добавлена вручную'); await sleep(700);
    ok((await viewText(od)).includes(`поцарапан пол ${R}`), 'новая рекламация видна в открытых');
    // клиент
    await go(od, '#/clients');
    await od.fill('[data-cq]', 'Ковальск'); await sleep(900);
    ok(/Анна Ковальская/.test(await od.$eval('#cl', (e) => e.innerText)) && !/Tomasz/.test(await od.$eval('#cl', (e) => e.innerText)), 'клиенты: поиск по имени');
    await od.fill('[data-cq]', ''); await sleep(600);
    await go(od, `#/client/${ids.client}`);
    await od.fill('[data-note] textarea', `Постоянный клиент ${R}`); await od.click('[data-note] button'); ok(await toast(od, 'Заметка сохранена'), 'клиент: заметка сохранена');
    ok(!!(await od.$('[data-forget]')) && /Заказы/.test(await viewText(od)), 'карточка клиента: история и «Забыть клиента» у владельца');
    await od.click('[data-forget]'); await od.waitForSelector('#modal:not([hidden]) [name=sure]'); await od.click('#modal [data-ok]');
    ok(/галочку/.test(await od.$eval('#modal [data-ferr]', (e) => e.innerText)) && /Сотрётся[\s\S]*Останется/.test(await od.$eval('#modal', (e) => e.innerText)), '«Забыть клиента»: объяснено, что сотрётся и что останется; без галочки не стирает');
    await od.click('#modal [data-cancel]');
    // настройки
    await go(od, '#/settings');
    await od.fill('[data-set="capacity"] [name=jobs_per_day]', '3'); await od.click('[data-set="capacity"] button[type=submit]'); ok(await toast(od, 'Сохранено'), 'настройки: число бригад сохранено');
    await od.fill('[data-set="company"] [name=email]', 'не-почта'); await od.click('[data-set="company"] button[type=submit]');
    await od.waitForSelector('[data-set="company"] [data-ferr]:not([hidden])');
    ok(/e-mail/.test(await od.$eval('[data-set="company"] [data-ferr]', (e) => e.innerText)) && (await od.inputValue('[data-set="company"] [name=email]')) === 'не-почта', 'настройки: ошибка в e-mail по-русски, поле не очищено');
    await od.fill('[data-set="company"] [name=email]', 'demo@example.com'); await od.click('[data-set="company"] button[type=submit]'); await toast(od, 'Сохранено');
    ok((await api(od, 'GET', 'crm/settings')).d.settings.capacity.jobs_per_day === 3, 'настройки: значение записано на сервере');
    // Telegram
    await tg('/_reset', {});
    await od.click('[data-tg-connect]'); ok(await toast(od, 'Бот подключён'), 'Telegram: бот подключён (поддельный Telegram)'); await sleep(600);
    const GROUP = -1000000000000 - Number(R);
    const up = await tg('/_update', { update_id: Number(R), my_chat_member: { chat: { id: GROUP, type: 'supergroup', title: `MELBUS команда ${R}` }, new_chat_member: { status: 'member' } } });
    ok(up.status === 200, 'Telegram: бот «добавлен в группу» (обновление доставлено)', JSON.stringify(up));
    let found = false;
    for (let i = 0; i < 8 && !found; i++) { await sleep(700); await od.click('[data-tg-refresh]'); await sleep(900); found = !!(await od.$(`[data-tg-group="${GROUP}"]`)); }
    ok(found, 'Telegram: группа появилась в списке');
    if (found) {
      await od.click(`[data-tg-group="${GROUP}"]`); ok(await toast(od, 'Группа выбрана'), 'Telegram: группа команды выбрана'); await sleep(700);
      await od.click('[data-tg-test]'); ok(await toast(od, 'Проверочное сообщение отправлено'), 'Telegram: проверочное сообщение отправлено'); await sleep(400);
      const sent = (await tg('/_calls')).filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(GROUP));
      ok(sent.length >= 2, 'Telegram: в группу пришло «подключён» и проверочное сообщение', sent.length);
    }
    await od.click('[data-tick]'); ok(await toast(od, 'Готово:|Проверка выполнена'), 'напоминания: «Запустить сейчас» отработало');
    await go(od, '#/'); ok(!(await od.$('[data-setup]')), '«Что настроить» скрыт: всё настроено');
    await audit(od, 'после всех действий [в/d]');

    /* ---------- 4. документы ---------- */
    console.log('4. Документы заказа');
    const docPage = async (job, doc, ctxPage, phone) => {
      const p = await ctxPage.context().newPage(); p._errs = [];
      p.on('pageerror', (e) => p._errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p._errs.push(m.text()); });
      await p.goto(`${B}/team/print.html#job=${job}&doc=${doc}`); await p.waitForFunction(() => document.querySelector('#doc .sheet, #doc .state h1') && !/Открываем/.test(document.querySelector('#doc').innerText), null, { timeout: 10000 }).catch(() => {});
      await sleep(500);
      const m = await p.evaluate(() => ({ t: document.querySelector('#doc').innerText, sw: document.documentElement.scrollWidth, iw: innerWidth, lang: document.documentElement.lang }));
      await p.screenshot({ path: path.join(SHOTS, `print-${doc}-${phone ? 'm' : 'd'}.png`) });
      return { p, ...m };
    };
    let s = await docPage(ids.job, 'sheet', od, false);
    ok(/Лист заказа/.test(s.t) && /Получить с клиента/.test(s.t) && /Клиент:/.test(s.t) && !s.p._errs.length && !/NaN|undefined|null/.test(s.t) && s.sw === s.iw, 'лист заказа открывается: адреса, заметка клиента, бригада, вещи, деньги', s.p._errs.join('|'));
    await s.p.emulateMedia({ media: 'print' }); ok(await s.p.$eval('#bar', (e) => getComputedStyle(e).display === 'none'), 'лист заказа: при печати панель с кнопками скрыта'); await s.p.close();
    s = await docPage(ids.job, 'protocol', od, false); ok(/Протокола ещё нет/.test(s.t), 'протокол до приёмки: понятное объяснение вместо ошибки'); await s.p.close();
    // закончить заказ: бригадир проходит шаги и приёмку с подписью
    const crew = await browser.newContext(); const cp = await crew.newPage(); await cp.goto(`${B}/app/`).catch(() => {});
    const done = await cp.evaluate(async (job) => {
      const call = async (m, p, b, h = {}) => { const r = await fetch(`/api/os/${p}`, { method: m, headers: { 'x-mos': '1', ...(b && !(b instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...h }, body: b ? (b instanceof Blob ? b : JSON.stringify(b)) : undefined }); return r.json().catch(() => ({})); };
      await call('POST', 'auth/login', { phone: '600111222', secret: '1111' });
      const j = (await call('GET', `app/job/${job}`)).job; if (!j) return 'нет заказа';
      const sig = crypto.randomUUID(), img = await (await fetch('data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=')).blob();
      await call('PUT', `app/photo/${sig}?job=${job}&stage=9&kind=signature`, img, { 'content-type': 'image/webp' });
      let k = 0; const E = (type, p) => ({ id: crypto.randomUUID(), type, job, at: new Date(Date.now() - 60000 + (k++) * 1000).toISOString(), p });
      const ev = []; for (const st of j.stages) { if (st.status === 'done' || st.stage >= 9) continue; if (st.status !== 'active') ev.push(E('stage_start', { stage: st.stage })); ev.push(E('stage_done', { stage: st.stage })); }
      ev.push(E('handover', { signature: sig, name: 'Анна', rating: 5, note: 'Спасибо!' }));
      const r = await call('POST', 'app/sync', { events: ev });
      return (r.results || []).every((x) => x.ok) ? 'ok' : JSON.stringify(r).slice(0, 200);
    }, ids.job);
    await crew.close();
    ok(done === 'ok', 'бригадир завершил заказ и приёмку (через приложение)', done);
    s = await docPage(ids.job, 'protocol', od, false);
    ok(/Протокол приёмки/.test(s.t) && /Подпись клиента/.test(s.t) && /Спасибо!/.test(s.t) && !s.p._errs.length && !/NaN|undefined|null/.test(s.t) && s.sw === s.iw, 'протокол приёмки: шаги, оплаты, комментарий и подпись клиента (язык заказа — русский)', s.p._errs.join('|') || s.t.slice(0, 80));
    ok(await s.p.$eval('.sign img', (i) => i.complete && i.naturalWidth > 0).catch(() => false), 'протокол: подпись клиента показана картинкой');
    await s.p.click('#langs [data-l="pl"]'); await sleep(900);
    ok(/Protokół odbioru/.test(await s.p.$eval('#doc', (e) => e.innerText)) && /Podpis klienta/.test(await s.p.$eval('#doc', (e) => e.innerText)), 'протокол переключается на польский'); await s.p.close();
    const om = await open(browser, 'owner', true);
    for (const doc of ['sheet', 'protocol']) { s = await docPage(ids.job, doc, om, true); ok(s.sw === s.iw && !s.p._errs.length && s.t.length > 200, `${doc === 'sheet' ? 'лист заказа' : 'протокол'} на телефоне: без горизонтальной прокрутки`, `${s.sw}>${s.iw} ${s.p._errs.join('|')}`); await s.p.close(); }
    // завершённый заказ: отчёты и карточка у владельца и менеджера
    await go(od, '#/reports'); let t = await viewText(od);
    ok(/Завершённые заказы/.test(t) && t.includes(ids.job) && /Из чего прибыль/.test(t) && /Нормы времени/.test(t) && /мало данных/.test(t), 'отчёты (владелец): завершённый заказ, блок прибыли, нормы времени с «мало данных»');
    await audit(od, 'reports после приёмки [в/d]', 'reports-done-owner-d');
    await go(om, '#/reports'); await audit(om, 'reports после приёмки [в/m]', 'reports-done-owner-m');
    const md = await open(browser, 'manager', false);
    await go(md, '#/reports'); t = await viewText(md);
    ok(t.includes(ids.job) && !/Прибыль|прибыл|Себестоимость|Топливо/.test(t), 'отчёты (менеджер): завершённый заказ без прибыли и себестоимости');
    await audit(md, 'reports после приёмки [м/d]', 'reports-done-manager-d');
    await go(md, `#/job/${ids.job}/money`); await audit(md, 'job-money после приёмки [м/d]');
    await go(md, '#/'); await audit(md, 'today после всех действий [м/d]', 'today-after-manager-d');
    await go(om, '#/'); await audit(om, 'today после всех действий [в/m]', 'today-after-owner-m');
  } catch (e) { ok(false, 'проверка дошла до конца', e.stack || e.message); }
  await browser.close();
  console.log(`\nИТОГО: прошло ${pass}, не прошло ${fail}. Снимки: ${SHOTS}`);
  process.exit(fail ? 1 : 0);
})();
