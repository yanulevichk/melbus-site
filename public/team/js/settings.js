/*
 * Пульт MELBUS — «Настройки» (только владелец): контакты фирмы, задаток, ссылка на отзывы, ставки и топливо, число бригад,
 * Telegram (подключить бота → выбрать группу команды → проверочное сообщение), автоматические напоминания, нормы расхода материалов.
 * Каждый блок сохраняется своей кнопкой (PATCH crm/settings { ключ: значение }); пустое поле — «не задано», данные фирмы не выдумываем.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const dec = (v) => { const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const show = (n) => (n == null ? '' : String(n).replace('.', ','));
  let S = null, TG = null;

  const fld = (name, label, val, o = {}) => `<label class="fld ${o.zl ? 'fld--zl' : ''} ${o.wide ? 'wide' : ''}"><span>${label}</span><input name="${name}" value="${esc(val ?? '')}" ${o.type ? `type="${o.type}"` : ''} ${o.mode ? `inputmode="${o.mode}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} maxlength="${o.max || 120}" autocomplete="off">${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
  const block = (key, title, lead, body, o = {}) => `<section class="card" id="set-${key}"><div class="card__h"><h2>${title}</h2>${o.badge || ''}</div><p class="muted">${lead}</p>
    <form class="form ${o.cols || 'form--2'}" data-set="${key}" novalidate>${body}<p class="ferr wide" data-ferr hidden role="alert"></p><div class="facts wide"><button class="btn btn--tape" type="submit">Сохранить</button></div></form></section>`;

  /* ---------- Telegram ---------- */
  function tgBlock() {
    const t = TG;
    if (!t) return `<section class="card" id="set-tg"><div class="card__h"><h2>Telegram</h2></div>${T.empty('Не получилось узнать состояние бота. Обновите страницу.', 'tg', 'empty--s')}</section>`;
    const bot = t.bot ? `@${t.bot}` : '';
    const hookBad = t.connected && t.webhook && (t.webhook.ok === false || t.webhook.last_error);
    const step = (ok, n, title, text, acts = '') => `<div class="tgs__r ${ok ? 'is-ok' : ''}"><i>${ok ? ico('check') : n}</i><div><b>${title}</b><p>${text}</p>${acts}</div></div>`;
    const groups = t.groups || [];
    const s1 = !t.token ? step(false, 1, 'Бот ещё не подключён к системе', 'Ключ бота хранится в Cloudflare и задаётся один раз. Напишите Claude «подключи бота Telegram» — после этого здесь появится кнопка.')
      : step(t.connected, 1, t.connected ? `Бот подключён${bot ? `: ${esc(bot)}` : ''}` : 'Подключите бота', t.connected ? (hookBad ? 'Telegram сообщил о сбое доставки. Нажмите «Подключить заново».' : 'Бот принимает сообщения и умеет писать сотрудникам и клиентам.') : 'Одна кнопка: система сама свяжет бота с сайтом.',
        `<div class="facts"><button class="btn ${t.connected && !hookBad ? '' : 'btn--tape'}" type="button" data-tg-connect>${ico('tg')}${t.connected ? 'Подключить заново' : 'Подключить бота'}</button></div>`);
    const s2 = t.env_chat ? step(true, 2, 'Группа команды задана в Cloudflare', 'Заявки и сообщения команде уже идут в эту группу — здесь её выбирать не нужно.')
      : step(!!t.chat_id, 2, t.chat_id ? `Группа команды: ${esc(t.chat_title || 'выбрана')}` : 'Выберите группу команды',
        !t.connected ? 'Сначала подключите бота.' : groups.length ? 'Сюда приходят новые заявки, сообщения клиентов, сводка на завтра и всё, что требует внимания.'
          : `Добавьте бота ${esc(bot || '')} в группу Telegram вашей команды и напишите в ней любое сообщение. Потом нажмите «Обновить» — группа появится здесь.`,
        t.connected ? `${groups.length ? `<div class="pick">${groups.map((g) => `<button type="button" class="${String(g.id) === String(t.chat_id) ? 'on' : ''}" data-tg-group="${esc(g.id)}"><span>${esc(g.title || 'Группа без названия')}</span><small>${String(g.id) === String(t.chat_id) ? 'выбрана' : 'выбрать'}</small></button>`).join('')}</div>` : ''}<div class="facts"><button class="btn" type="button" data-tg-refresh>${ico('refresh')}Обновить</button></div>` : '');
    const hasChat = t.env_chat || !!t.chat_id;
    const s3 = step(false, 3, 'Проверка', hasChat ? 'Отправьте проверочное сообщение и посмотрите, пришло ли оно в группу.' : 'Станет доступна, когда выбрана группа.',
      hasChat ? `<div class="facts"><button class="btn" type="button" data-tg-test>${ico('send')}Отправить проверочное сообщение</button></div>` : '');
    return `<section class="card" id="set-tg"><div class="card__h"><h2>Telegram</h2>${t.connected && hasChat ? '<span class="st st--ok">работает</span>' : '<span class="st st--warn">не настроен</span>'}</div>
      <p class="muted">Один бот пишет в группу команды, лично сотрудникам (назначили на заказ, напоминание накануне) и клиентам (бригада выехала, переезд завершён).</p>
      <div class="tgs">${s1}${s2}${s3}</div>
      <p class="hint">Сотрудников, которые получают сообщения в Telegram: <b>${t.staff_linked || 0}</b>. Каждый подключает его сам в приложении бригады — кнопка «Получать заказы в Telegram».</p></section>`;
  }

  /* ---------- автоматические напоминания ---------- */
  const TICK = { offers_expired: 'оферт закрыто по сроку', morning: 'утренняя сводка', remind: 'напоминаний о завтрашних переездах', remind_today: 'напоминаний о сегодняшних переездах', summary: 'сводка на завтра', day_open: 'напоминаний «день не закрыт»', vans: 'сообщений о сроках бусов', stock: 'сообщений «мало на складе»' };
  const tickBlock = () => `<section class="card" id="set-tick"><div class="card__h"><h2>Автоматические напоминания</h2></div>
    <p class="muted">Система сама напоминает о завтрашних переездах, шлёт утреннюю и вечернюю сводку, следит за сроками бусов и складом. Она делает это, пока кто-то из команды открывает Пульт или приложение.</p>
    <dl class="kv kv--tight"><div><dt>Последний запуск</dt><dd data-tick-at>${S.last_tick ? esc(T.dt(S.last_tick)) : 'ещё не было'}</dd></div></dl>
    <div class="facts" style="margin-top:12px"><button class="btn" type="button" data-tick>${ico('refresh')}Запустить сейчас</button></div></section>`;

  /* ---------- нормы расхода ---------- */
  function normsBlock() {
    const n = S.settings.stock_norms || {};
    const items = S.norm_items || [];
    if (!items.length) return '';
    return `<section class="card card--flush" id="set-stock_norms"><div class="card__h card__h--pad"><h2>Нормы расхода материалов</h2></div>
      <p class="muted" style="padding:0 20px;margin:-6px 0 14px">Сколько материала уходит на одну коробку и на одну вещь. По этим числам система предлагает, что списать со склада после заказа, — менеджер может поправить.</p>
      <form data-set="stock_norms" novalidate>${T.tbl([['Материал'], ['На 1 коробку', 'r'], ['На 1 вещь', 'r']], items.map((it) => ({ c: [esc(it.name),
        `<input class="num-in" name="${esc(it.code)}__box" inputmode="decimal" value="${esc(show(n[it.code]?.box))}" placeholder="0" aria-label="${esc(it.name)} — на коробку"><span class="unit">${esc(it.unit)}</span>`,
        `<input class="num-in" name="${esc(it.code)}__item" inputmode="decimal" value="${esc(show(n[it.code]?.item))}" placeholder="0" aria-label="${esc(it.name)} — на вещь"><span class="unit">${esc(it.unit)}</span>`] })))}
        <p class="ferr" data-ferr hidden role="alert" style="margin:12px 20px 0"></p><div class="facts facts--l" style="padding:14px 20px 18px"><button class="btn btn--tape" type="submit">Сохранить нормы</button></div></form></section>`;
  }

  T.page('settings', {
    title: 'Настройки',
    async render() {
      if (!T.isOwner()) return T.ownerOnly('Настройки');
      [S, TG] = await Promise.all([T.api('GET', 'crm/settings'), T.api('GET', 'crm/tg').catch(() => null)]);
      const s = S.settings, c = s.company || {}, p = s.pay || {}, r = s.rates || {}, cap = s.capacity || {};
      const set = S.setup;
      return `${T.head('Только для владельца', 'Настройки')}
      ${set && !set.done ? `<div class="banner banner--info">${ico('info')}<p><b>Ещё не всё настроено.</b> Что осталось — видно на странице <a class="lnk" href="#/" style="color:var(--tape)">«Сегодня»</a>, в блоке «Что настроить».</p></div>` : ''}
      <div class="set">
        ${block('company', 'Контакты фирмы', 'Клиент видит их в своём кабинете: кнопки «Позвонить» и «WhatsApp». Пока поле пустое, кнопки нет.',
          `${fld('name', 'Название', c.name, { max: 80, ph: 'MELBUS' })}${fld('phone', 'Телефон для клиентов', T.phone(c.phone), { type: 'tel', mode: 'tel', ph: '+48 600 000 000' })}
           ${fld('whatsapp', 'Номер WhatsApp', T.phone(c.whatsapp), { type: 'tel', mode: 'tel', ph: '+48 600 000 000' })}${fld('email', 'E-mail', c.email, { type: 'email', ph: 'biuro@example.pl' })}`)}
        ${block('pay', 'Задаток', 'Как клиент платит задаток: перевод на счёт или BLIK на телефон. Без реквизитов клиент видит «Задаток уточнит менеджер».',
          `${fld('account', 'Номер счёта (IBAN)', p.account, { wide: true, max: 40, ph: 'PL00 0000 0000 0000 0000 0000 0000', hint: '26 цифр, «PL» допишется само.' })}
           ${fld('account_name', 'Получатель', p.account_name, { max: 80, ph: 'Название фирмы' })}${fld('blik_phone', 'BLIK на телефон', T.phone(p.blik_phone), { type: 'tel', mode: 'tel', ph: '+48 600 000 000' })}
           ${fld('deposit_pct', 'Задаток, % от цены', p.deposit_pct, { mode: 'numeric', max: 3 })}${fld('deposit_min', 'Но не меньше', T.zlInput(p.deposit_min), { zl: true, mode: 'decimal', max: 10 })}`)}
        ${block('review_url', 'Отзывы', 'После переезда клиенту, который поставил 4 или 5, покажем кнопку «Оставить отзыв в Google».',
          fld('review_url', 'Ссылка на страницу отзывов', s.review_url, { wide: true, max: 300, type: 'url', ph: 'https://g.page/r/…/review' }), { cols: 'form--1' })}
        ${block('rates', 'Ставки и топливо', 'Нужны только для расчёта прибыли заказа. Сотрудники и менеджер этих цифр не видят.',
          `${fld('staff_cost_hour', 'Час работы человека', T.zlInput(r.staff_cost_hour), { zl: true, mode: 'decimal', max: 8, hint: 'Сколько час стоит фирме, с налогами. Личную ставку можно задать в «Сотрудниках».' })}
           ${fld('fuel_km', 'Топливо на 1 км', T.zlInput(r.fuel_km), { zl: true, mode: 'decimal', max: 8, hint: 'Примерно: цена литра × расход на 100 км ÷ 100.' })}
           ${fld('km_per_job_extra', 'Запас километров на заказ', show(r.km_per_job_extra), { mode: 'numeric', max: 4, hint: 'Дорога от базы до клиента и обратно.' })}`)}
        ${block('capacity', 'Сколько бригад работает в день', 'Если заказов на день больше, расписание пометит его красным. 0 — не проверять.',
          fld('jobs_per_day', 'Бригад в день', show(cap.jobs_per_day), { mode: 'numeric', max: 3 }), { cols: 'form--1' })}
        ${tgBlock()}
        ${tickBlock()}
        ${normsBlock()}
      </div>`;
    },
    after() {
      if (!T.isOwner() || !S) return;
      const $ = T.$, $$ = T.$$;
      $$('form[data-set]').forEach((f) => f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const key = f.dataset.set, err = $('[data-ferr]', f), btn = $('button[type=submit]', f);
        const d = Object.fromEntries([...f.elements].filter((x) => x.name).map((x) => [x.name, x.value.trim()]));
        err.hidden = true;
        const bad = (m) => { err.textContent = m; err.hidden = false; };
        let body;
        if (key === 'company') body = { company: d };
        else if (key === 'review_url') body = { review_url: d.review_url };
        else if (key === 'pay') {
          const pct = dec(d.deposit_pct), min = T.parseZl(d.deposit_min);
          if (Number.isNaN(pct) || pct > 100) return bad('Задаток в процентах — число от 0 до 100.');
          if (Number.isNaN(min)) return bad('Минимальный задаток — сумма цифрами, например 200.');
          body = { pay: { account: d.account.replace(/\s/g, '').toUpperCase(), account_name: d.account_name, blik_phone: d.blik_phone, ...(pct != null ? { deposit_pct: Math.round(pct) } : {}), ...(min != null ? { deposit_min: min } : {}) } };
        } else if (key === 'rates') {
          const a = T.parseZl(d.staff_cost_hour), b = T.parseZl(d.fuel_km), c = dec(d.km_per_job_extra);
          if ([a, b, c].some(Number.isNaN)) return bad('Введите числа цифрами, например 40 или 0,60.');
          body = { rates: { ...(a != null ? { staff_cost_hour: a } : {}), ...(b != null ? { fuel_km: b } : {}), ...(c != null ? { km_per_job_extra: Math.round(c) } : {}) } };
        } else if (key === 'capacity') {
          const n = dec(d.jobs_per_day);
          if (Number.isNaN(n) || n > 100) return bad('Число бригад — от 0 до 100.');
          body = { capacity: { jobs_per_day: Math.round(n || 0) } };
        } else if (key === 'stock_norms') {
          const norms = {};
          for (const it of S.norm_items || []) {
            const b = dec(d[`${it.code}__box`]), i = dec(d[`${it.code}__item`]);
            if (Number.isNaN(b) || Number.isNaN(i)) return bad(`«${it.name}»: введите число, например 0,05.`);
            norms[it.code] = { box: b || 0, item: i || 0 };
          }
          body = { stock_norms: norms };
        }
        btn.disabled = true; const label = btn.textContent; btn.textContent = 'Сохраняем…';
        try { const r = await T.api('PATCH', 'crm/settings', body); if (r.settings) S.settings = r.settings; T.toast('Сохранено'); }
        catch (e2) { bad(T.errText(e2)); }
        finally { btn.disabled = false; btn.textContent = label; }
      }));
      const reTg = async (msg) => { try { TG = await T.api('GET', 'crm/tg'); } catch { /* оставим прежнее */ } const el = $('#set-tg'); if (el) { el.outerHTML = tgBlock(); bindTg(); } if (msg) T.toast(msg); };
      const bindTg = () => {
        $('[data-tg-connect]')?.addEventListener('click', async (e) => { if (await T.act(e.currentTarget, () => T.api('POST', 'crm/tg/connect', {}))) reTg('Бот подключён. Теперь выберите группу команды.'); });
        $('[data-tg-refresh]')?.addEventListener('click', async (e) => { e.currentTarget.disabled = true; await reTg(); T.toast((TG?.groups || []).length ? 'Список групп обновлён' : 'Групп пока нет: добавьте бота в группу и напишите в ней сообщение'); });
        $$('[data-tg-group]').forEach((b) => b.addEventListener('click', async () => { if (await T.act(b, () => T.api('POST', 'crm/tg/group', { chat_id: /^-?\d+$/.test(b.dataset.tgGroup) ? Number(b.dataset.tgGroup) : b.dataset.tgGroup }))) reTg('Группа выбрана — в неё ушло сообщение «MELBUS OS подключён»'); }));
        $('[data-tg-test]')?.addEventListener('click', (e) => T.act(e.currentTarget, () => T.api('POST', 'crm/tg/test', {}), 'Проверочное сообщение отправлено — посмотрите в группе'));
      };
      bindTg();
      $('[data-tick]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const r = await T.api('POST', 'crm/tick', {});
          const done = Object.entries(r.ran || {}).filter(([k, v]) => TICK[k] && v > 0).map(([k, v]) => `${TICK[k]}${v > 1 ? ` — ${v}` : ''}`);
          const failed = Object.values(r.ran || {}).some((v) => v < 0);
          $('[data-tick-at]').textContent = T.dt(r.now || new Date().toISOString());
          T.toast(failed ? 'Часть напоминаний отправить не получилось — попробуйте ещё раз через минуту' : done.length ? `Готово: ${esc(done.join(', '))}` : 'Проверка выполнена — новых сообщений сейчас нет', { bad: failed });
        } catch (e2) { T.fail(e2); } finally { btn.disabled = false; }
      });
    },
  });
})();
