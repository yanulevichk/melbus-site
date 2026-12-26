/*
 * Пульт MELBUS — заявки (канбан с перетаскиванием), карточка заявки (#/lead/<id>), оферты (#/offers), новая заявка.
 * «Сделать оферту» открывает форму сайта в режиме менеджера — тот же адрес, что в Telegram (server/move.ts → teamFormUrl):
 * /ru/ceny/?team=1&id=<заявка>&lang=&name=&phone=&date=&s=<список вещей JSON>. Вход в Пульт заменяет пароль команды.
 */
(() => {
  'use strict';
  const { esc, ico } = T;

  /* ---------- ссылка на форму оферты (как teamFormUrl на сервере) ---------- */
  const int = (v, min, max, def) => (Number.isInteger(v) && v >= min && v <= max ? v : def);
  const COND = ['ok', 'whole', 'fix', 'drop'], DATE_K = [-0.1, -0.05, 0, 0.1];
  /** то же, что cleanMove() на сервере, без каталога вещей (варианты по умолчанию форма подставит сама) */
  function cleanMove(m) {
    m = m && typeof m === 'object' ? m : {};
    const end = (e) => { e = e && typeof e === 'object' ? e : {}; return { place: typeof e.place === 'string' ? e.place.trim().slice(0, 120) : '', floor: int(e.floor, 0, 30, 0), lift: e.lift === true, door: int(e.door, 0, 2, 0), house: int(e.house, 0, 2, 0) }; };
    const list = (Array.isArray(m.list) ? m.list : []).slice(0, 150).filter((x) => x && typeof x.id === 'string').map((x) => {
      const sel = {};
      if (x.sel && typeof x.sel === 'object') for (const [k, v] of Object.entries(x.sel)) if (Number.isInteger(v) && v >= 0 && v < 20) sel[k] = v;
      return { id: x.id, n: int(x.n, 1, 50, 1), sel, asm: typeof x.asm === 'boolean' ? x.asm : undefined, cond: COND.includes(x.cond) ? x.cond : 'ok' };
    });
    const extras = {};
    if (m.extras && typeof m.extras === 'object') for (const [k, v] of Object.entries(m.extras)) { const n = int(v, 0, 50, 0); if (n) extras[k] = n; }
    return {
      level: int(m.level, 1, 3, 3), hours: int(m.hours, 2, 12, 2), from: end(m.from), to: end(m.to), list, boxes: int(m.boxes, 0, 150, 0), extras,
      unpack: m.unpack === true, ahead: m.ahead === true, kitchen: m.kitchen === true, dateK: DATE_K.includes(m.dateK) ? m.dateK : 0,
      pay: m.pay === 'hourly' ? 'hourly' : 'fixed', asmAll: m.asmAll === true, mode: m.mode === 'video' ? 'video' : 'list',
    };
  }
  T.offerFormUrl = (l) => {
    const q = new URLSearchParams({ team: '1', id: l.id });
    q.set('lang', l.lang || 'pl');
    if (l.name) q.set('name', l.name);
    if (l.phone) q.set('phone', l.phone);
    if (l.wish_date) q.set('date', l.wish_date);
    q.set('s', JSON.stringify(cleanMove(l.move)));
    return `${location.origin}/ru/ceny/?${q}`;
  };

  /* ---------- общие действия с заявкой ---------- */
  const patch = (id, body) => T.api('PATCH', `crm/leads/${encodeURIComponent(id)}`, body);
  T.askLost = (id, done) => {
    const inn = T.formModal({
      title: 'Почему заявка потеряна?',
      sub: 'Причина попадёт в отчёт — так видно, что улучшать.',
      body: `<div class="reasons">${(T.S.meta?.lost || []).filter((r) => r.id !== 'other').map((r) => `<button class="btn" type="button" data-reason="${esc(r.id)}">${esc(MOS.t(r.t, 'ru'))}</button>`).join('')}</div>
        <input type="hidden" name="rid">
        <label class="fld"><span>Другое — своими словами</span><input name="reason" maxlength="300" placeholder="Например: нашли машину у знакомых"></label>`,
      submit: 'Отметить потерянной', danger: true,
      onSubmit: async (d) => { const why = d.rid || d.reason; if (!why) T.bad('Выберите причину или напишите свою.'); await patch(id, { status: 'lost', lost_reason: why, next_at: '' }); T.toast('Заявка отмечена потерянной'); T.counts(); done?.(); },
    });
    T.$$('[data-reason]', inn).forEach((b) => b.addEventListener('click', () => { T.$('[name=rid]', inn).value = b.dataset.reason; T.$('form', inn).requestSubmit(); }));
  };

  /* ---------- когда перезвонить ---------- */
  const CB = [[0, 'Сегодня'], [1, 'Завтра'], [3, 'Через 3 дня'], [7, 'Через неделю']];
  T.cbChip = (l) => {
    if (!l.next_at) return '';
    const d = T.daysTo(l.next_at);
    return `<span class="cb ${d < 0 ? 'cb--late' : d === 0 ? 'cb--due' : ''}" title="${esc(l.next_note || '')}">${ico('bell')}${d < 0 ? `звонок ${T.inDays(d)}` : `перезвонить ${d === 0 ? 'сегодня' : d === 1 ? 'завтра' : T.day(l.next_at, false)}`}${l.next_note ? `<span>· ${esc(l.next_note)}</span>` : ''}</span>`;
  };
  const cbSave = (id, next_at, next_note) => patch(id, { next_at, ...(next_note !== undefined ? { next_note } : {}) });
  const cbMsg = (d) => (d ? `Напомним ${T.rel(d) || T.day(d, false)}` : 'Напоминание снято');
  /** быстрый перенос звонка из любого списка */
  T.callbackPop = (anchor, l, done) => T.pop(anchor, `<p class="pop__h"><b>${esc(l.name || 'Заявка')}</b>Когда перезвонить</p>
    ${CB.map(([n, t]) => `<button type="button" data-cbd="${n}">${t}</button>`).join('')}
    <label>В другой день<input type="date" data-cbdate min="${esc(T.S.today)}"></label>
    ${l.next_at ? '<button type="button" data-cbd="x">Позвонил — снять напоминание</button>' : ''}`, (p) => {
    const go = async (d) => { T.closePop(); if (await T.act(null, () => cbSave(l.id, d), cbMsg(d))) (done || T.refresh)(); };
    T.$$('[data-cbd]', p).forEach((b) => b.addEventListener('click', () => go(b.dataset.cbd === 'x' ? '' : T.addDays(T.S.today, +b.dataset.cbd))));
    T.$('[data-cbdate]', p).addEventListener('change', (e) => { if (e.target.value) go(e.target.value); });
  });

  /** заказ без оферты: клиент согласился по телефону */
  T.leadJob = (l) => {
    const est = l.estimate || null, lvl = l.move?.level || 2;
    T.formModal({
      title: 'Заказ без оферты',
      sub: 'Клиент согласился по телефону. Заказ появится в расписании, бригаду назначите потом. Ссылку на кабинет клиента скопируете в заказе.',
      cols: 'form--2',
      body: `<div class="wide radios" role="radiogroup" aria-label="Пакет">${(T.S.meta?.levels || []).map((x) => `<label><input type="radio" name="level" value="${x.id}" ${x.id === lvl ? 'checked' : ''}><b>${esc(MOS.t(x.t, 'ru'))}</b>${x.id === 1 ? 'грузит клиент' : x.id === 2 ? 'вещи упакованы' : 'упаковка и сборка'}</label>`).join('')}</div>
        <label class="fld"><span>Дата</span><input name="date" type="date" value="${esc(l.wish_date || '')}"></label>
        <label class="fld"><span>Время приезда</span><input name="window" maxlength="40" placeholder="8:00–9:00" list="windows"></label>
        <label class="fld fld--zl"><span>Цена (с VAT)</span><input name="price" inputmode="decimal" value="${T.zlInput(est)}" placeholder="${est ? '' : 'по форме клиента'}"></label>
        <label class="fld fld--zl"><span>Задаток</span><input name="deposit" inputmode="decimal" placeholder="0"></label>
        <label class="fld wide"><span>Заметки для бригады</span><textarea name="notes" rows="2" maxlength="2000">${esc(l.note || '')}</textarea></label>
        ${windowsList()}
        <p class="wide muted">${est ? `По форме клиента — ${T.zl(est)}.` : l.move ? 'Пустая цена — посчитаем по форме клиента.' : 'Клиент не заполнял форму — укажите цену.'}</p>`,
      submit: 'Создать заказ',
      onSubmit: async (d) => {
        const price = T.parseZl(d.price), deposit = T.parseZl(d.deposit);
        if (Number.isNaN(price) || Number.isNaN(deposit)) T.bad('Сумма — только цифры, например 1890 или 1890,50.');
        if (price == null && !l.move) T.bad('Укажите цену: формы клиента нет, посчитать не из чего.');
        if (price != null && deposit != null && deposit > price) T.bad('Задаток больше цены.');
        const body = { level: Number(d.level) || lvl, date: d.date || null, window: d.window || null, notes: d.notes };
        if (price != null) body.price = price;
        if (deposit != null) body.deposit = deposit;
        const r = await T.api('POST', `crm/leads/${encodeURIComponent(l.id)}/job`, body);
        T.toast(`Заказ <b>${esc(r.id)}</b> создан`, { href: `#/job/${encodeURIComponent(r.id)}` });
        T.counts();
        location.hash = `#/job/${encodeURIComponent(r.id)}`;
      },
    });
  };
  const windowsList = () => `<datalist id="windows">${['7:00–8:00', '8:00–9:00', '9:00–10:00', '10:00–11:00', '12:00–13:00', '14:00–15:00', '16:00–17:00'].map((w) => `<option value="${w}">`).join('')}</datalist>`;
  T.windowsList = windowsList;

  /** перенос заявки в другой статус (перетаскивание, меню «⋯», кнопки на карточке) */
  async function moveLead(l, to, after) {
    if (!l || l.status === to) return;
    if (to === 'lost') { T.askLost(l.id, after); return; }
    if (to === 'won') {
      const inn = T.modal(`<h3>Клиент согласился?</h3><p class="muted">Можно сразу создать заказ (без ссылки-оферты) — он попадёт в расписание. Или только отметить заявку принятой.</p>
        <div class="facts"><button class="btn" type="button" data-only>Только отметить</button><button class="btn btn--tape" type="button" data-job>Создать заказ</button></div>`, { focus: false });
      T.$('[data-only]', inn).onclick = async () => { T.closeModal(); if (await T.act(null, () => patch(l.id, { status: 'won' }), `<b>${esc(l.name || l.id)}</b> · Принята`)) after?.(); };
      T.$('[data-job]', inn).onclick = async () => {
        T.closeModal();
        try { const full = l.move !== undefined ? l : (await T.api('GET', `crm/leads/${encodeURIComponent(l.id)}`)).lead; T.leadJob(full); } catch (e) { T.fail(e); }
      };
      return;
    }
    if (await T.act(null, () => patch(l.id, { status: to }), `<b>${esc(l.name || l.id)}</b> · ${T.leadSt(to)}`)) { T.counts(); after?.(); }
  }
  T.moveLead = moveLead;

  /* ---------- новая заявка (звонок, WhatsApp, Instagram…) ---------- */
  T.newLead = () => T.formModal({
    title: 'Новая заявка',
    sub: 'Клиент позвонил или написал. Заявки с сайта приходят сами.',
    cols: 'form--2',
    body: `<label class="fld"><span>Имя</span><input name="name" maxlength="80" autocomplete="off"></label>
      <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" placeholder="+48 600 000 000"></label>
      <label class="fld"><span>Откуда</span><select name="source">${['phone', 'whatsapp', 'instagram', 'facebook', 'referral', 'other'].map((s) => `<option value="${s}">${T.SRC[s]}</option>`).join('')}</select></label>
      <label class="fld"><span>Язык клиента</span><select name="lang">${Object.entries(T.LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="fld"><span>Желаемая дата</span><input name="wish_date" type="date"></label>
      <label class="fld"><span>Маршрут</span><input name="route" maxlength="200" placeholder="Mokotów → Bemowo"></label>
      <label class="fld wide"><span>Заметка</span><textarea name="note" rows="3" maxlength="2000" placeholder="Что везём, этажи, пожелания"></textarea></label>
      <label class="fld"><span>Когда перезвонить</span><select name="cb"><option value="">Не напоминать</option>${CB.map(([n, t]) => `<option value="${n}">${t}</option>`).join('')}</select></label>
      <label class="fld"><span>О чём напомнить</span><input name="next_note" maxlength="200" placeholder="Например: пришлёт видео"></label>`,
    submit: 'Добавить',
    onSubmit: async (d) => {
      if (!d.name && !d.phone) T.bad('Укажите имя или телефон.');
      const r = await T.api('POST', 'crm/leads', { name: d.name, phone: d.phone, source: d.source, lang: d.lang, wish_date: d.wish_date || null, route: d.route, note: d.note,
        ...(d.cb !== '' ? { next_at: T.addDays(T.S.today, +d.cb), next_note: d.next_note } : {}) });
      T.toast(`Заявка <b>${esc(d.name || d.phone)}</b> добавлена`);
      T.counts();
      location.hash = `#/lead/${encodeURIComponent(r.id)}`;
    },
  });

  /* ---------- канбан ---------- */
  let leads = [], srcF = 'all', qF = '';
  const isDue = (l) => !!l.next_at && l.next_at <= T.S.today && !['won', 'lost'].includes(l.status);
  const match = (l) => (srcF === 'all' || (srcF === 'due' ? isDue(l) : l.source === srcF)) && (!qF || [l.name, l.phone, l.id, l.route, l.note].some((x) => String(x || '').toLowerCase().includes(qF)));
  function card(l, i) {
    const [a, b] = (l.route || '').split(' → ');
    return `<article class="lc ${l.status === 'lost' ? 'is-lost' : ''}" data-lead="${esc(l.id)}" tabindex="0" style="--i:${Math.min(i, 12)}">
      <div class="lc__top"><span class="src src--${esc(l.source)}">${esc(T.SRC[l.source] || l.source)}</span>${T.lang(l.lang)}</div>
      <button class="lc__more" type="button" data-lead-move="${esc(l.id)}" aria-label="Перенести заявку">${ico('dots')}</button>
      <b class="lc__name">${esc(l.name || T.phone(l.phone) || l.id)}</b>
      ${l.route ? `<p class="lc__rt">${T.route(a, b)}</p>` : ''}
      <div class="lc__meta">${l.estimate ? `<span>≈ ${T.zl(l.estimate)}</span>` : ''}${l.wish_date ? `<span title="Желаемая дата">${ico('schedule')}${T.dm(l.wish_date)}</span>` : ''}<span class="muted" title="Заявка пришла ${esc(T.dtFull(l.created_at))}">${ico('clock')}${T.dt(l.created_at)}</span></div>
      ${['won', 'lost'].includes(l.status) ? '' : T.cbChip(l)}
      ${l.note && l.status !== 'lost' ? `<p class="lc__note">${esc(l.note)}</p>` : ''}
      ${l.lost_reason ? `<p class="lc__reason">${esc(T.lostReason(l.lost_reason))}</p>` : ''}
      ${Number(l.client_jobs) ? `<span class="lc__tag">${ico('star')}уже был клиентом: ${l.client_jobs} ${T.plural(l.client_jobs, 'заказ', 'заказа', 'заказов')}</span>` : ''}
      ${l.offers ? `<span class="lc__tag">${ico('offers')}Оферта · ${esc((T.OFFER_ST[l.offer_status] || [l.offer_status || ''])[0])}</span>` : ''}
    </article>`;
  }
  function board() {
    const list = leads.filter(match);
    return T.LEAD_ST.map(([k, t]) => {
      const ls = list.filter((l) => l.status === k);
      const sum = ls.reduce((a, l) => a + (Number(l.estimate) || 0), 0);
      return `<section class="kb__col kb__col--${k}" data-col="${k}" aria-label="${t}"><header><b>${t}</b><span>${ls.length}</span><small>${sum ? '≈ ' + T.zl(sum) : ''}</small></header>
        <div class="kb__list">${ls.map(card).join('') || `<p class="kb__empty">${k === 'new' && !leads.length ? 'Заявок пока нет' : 'Перетащите сюда'}</p>`}</div></section>`;
    }).join('');
  }
  T.page('leads', {
    title: 'Заявки',
    live: 60000,
    async render() {
      leads = (await T.api('GET', 'crm/leads')).leads;
      const srcs = ['all', ...Object.keys(T.SRC).filter((s) => leads.some((l) => l.source === s))];
      const due = leads.filter(isDue).length;
      if (srcF === 'due' && !due) srcF = 'all';
      return `${T.head('Все каналы в одной ленте', 'Заявки', `<button class="btn btn--tape" type="button" data-act="new-lead">${ico('plus')}Новая заявка</button>`)}
      <div class="tools"><label class="sf">${ico('search')}<input data-lq type="search" placeholder="Имя, телефон, номер, район" value="${esc(qF)}" aria-label="Найти заявку"></label>
        <div class="chips">${srcs.map((s) => `<button class="chip ${s === srcF ? 'on' : ''}" type="button" data-src="${s}">${s === 'all' ? 'Все' : esc(T.SRC[s])} <em>${s === 'all' ? leads.length : leads.filter((l) => l.source === s).length}</em></button>`).join('')}${due ? `<button class="chip ${srcF === 'due' ? 'on' : ''}" type="button" data-src="due">${ico('bell')}Пора звонить <em>${due}</em></button>` : ''}</div></div>
      <p class="hint">Перетащите карточку в другую колонку мышью. На телефоне — кнопка ${ico('dots', 'i--in')} на карточке. Клик — карточка заявки.</p>
      <div class="kb" id="kb">${board()}</div>`;
    },
    after() {
      const kb = T.$('#kb');
      const by = (id) => leads.find((l) => l.id === id);
      T.dnd(kb, { item: '.lc', target: '.kb__col', onDrop: (el, col) => moveLead(by(el.dataset.lead), col.dataset.col, T.refresh), onClick: (el) => { location.hash = `#/lead/${encodeURIComponent(el.dataset.lead)}`; } });
      kb.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.lc')) location.hash = `#/lead/${encodeURIComponent(e.target.dataset.lead)}`; });
      kb.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lead-move]'); if (!b) return;
        const l = by(b.dataset.leadMove);
        T.pop(b, `<p class="pop__h">Перенести в</p>${T.LEAD_ST.map(([k, t]) => `<button type="button" ${k === l.status ? 'disabled' : ''} data-to="${k}">${t}</button>`).join('')}<button type="button" data-cbopen>Когда перезвонить…</button><a class="pop__a" href="#/lead/${encodeURIComponent(l.id)}">Открыть заявку</a>`, (p) => {
          T.$('[data-cbopen]', p).addEventListener('click', () => T.callbackPop(b, l));
          T.$$('[data-to]', p).forEach((x) => x.addEventListener('click', () => { T.closePop(); moveLead(l, x.dataset.to, T.refresh); }));
        });
      });
      T.$$('[data-src]').forEach((b) => b.addEventListener('click', () => { srcF = b.dataset.src; T.$$('[data-src]').forEach((x) => x.classList.toggle('on', x === b)); kb.innerHTML = board(); }));
      const q = T.$('[data-lq]');
      q.addEventListener('input', () => { qF = q.value.trim().toLowerCase(); kb.innerHTML = board(); });
    },
  });

  /* ---------- карточка заявки ---------- */
  let lead = null;
  const LINE_PRICE = /^💰/;
  T.page('lead', {
    title: () => (lead ? `${lead.name || lead.id} — заявка` : 'Заявка'),
    async render([id]) {
      lead = (await T.api('GET', `crm/leads/${encodeURIComponent(id)}`)).lead;
      const l = lead;
      let vids = [];
      try { vids = JSON.parse(l.videos_json || '[]'); } catch { vids = []; }
      vids = (Array.isArray(vids) ? vids : []).map((v) => (typeof v === 'string' ? v : v && v.url)).filter((v) => typeof v === 'string' && /^https?:\/\//.test(v));
      const [a, b] = (l.route || '').split(' → ');
      const lines = l.lines || [];
      const lv = l.move?.level;
      const won = l.status === 'won', lost = l.status === 'lost', st = l.client_stats || {};
      return `<div class="jh">
        <div class="jh__top"><a href="#/leads" class="back">${ico('back')}Заявки</a><div class="jh__st"><span class="src src--${esc(l.source)}">${esc(T.SRC[l.source] || l.source)}</span>${T.lang(l.lang)}</div></div>
        <div class="jh__main">
          <div><p class="jh__id"><span class="mono">${esc(l.id)}</span>${lv ? ' · ' + T.pkg(lv) : ''} · создана ${esc(T.dt(l.created_at))}</p><h1 class="tl">${esc(l.name || T.phone(l.phone) || 'Без имени')}</h1>
            <p class="jh__when">${l.phone ? `<a class="lnk" href="${T.tel(l.phone)}">${esc(T.phone(l.phone))}</a>` : 'телефона нет'}${l.email ? ` · <a class="lnk" href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ''} · ${esc(T.LANGS[l.lang] || l.lang)}</p></div>
          <div class="jh__price"><small>Расчёт формы · с VAT</small><b data-drum>${l.estimate ? T.zl(l.estimate) : '—'}</b><span>${l.wish_date ? `переезд ${esc(T.day(l.wish_date))}` : 'дата не указана'}</span></div>
        </div>
        <div class="seg ${lost ? 'seg--lost' : ''}" role="group" aria-label="Статус заявки">${T.LEAD_ST.map(([k, t]) => `<button type="button" data-st="${k}" class="${k === l.status ? 'on' : ''}" aria-pressed="${k === l.status}">${t}</button>`).join('')}</div>
        ${lost && l.lost_reason ? `<p class="bad-t">Причина: ${esc(T.lostReason(l.lost_reason))}</p>` : ''}
        ${st.jobs || st.leads ? `<p><a class="lc__tag" href="#/client/${encodeURIComponent(l.client_id)}">${ico('star')}${st.jobs ? `Уже был клиентом: ${st.jobs} ${T.plural(st.jobs, 'заказ', 'заказа', 'заказов')}${st.jobs_done ? `, выполнено ${st.jobs_done}` : ''}` : `Обращался раньше: ещё ${st.leads} ${T.plural(st.leads, 'заявка', 'заявки', 'заявок')}`} — открыть историю</a></p>` : ''}
        <div class="jh__act">
          <a class="btn btn--tape" href="${esc(T.offerFormUrl(l))}" data-offer-link>${ico('offers')}Сделать оферту</a>
          ${won ? '' : `<button class="btn" type="button" data-job>${ico('jobs')}Заказ без оферты</button>`}
          ${T.contactBtns(l.phone, { lead: l.id })}
          <button class="btn" type="button" data-client>${ico('edit')}Клиент</button>
          ${lost ? '' : `<button class="btn btn--bad" type="button" data-lost>${ico('x')}Потеряна</button>`}
        </div>
      </div>
      <div class="cols cols--job">
        <div class="stack">
          <section class="card"><div class="card__h"><h2>Что везём</h2>${l.move?.mode === 'video' ? '<span class="st st--live">по видео</span>' : ''}</div>
            ${lines.length ? `<ul class="lines">${lines.map((s) => `<li class="${LINE_PRICE.test(s) ? 'is-price' : ''}">${esc(s)}</li>`).join('')}</ul>` : T.empty('Клиент не заполнял форму на сайте. Посчитайте в форме — кнопка «Сделать оферту».', 'offers', 'empty--s')}</section>
          <section class="card card--flush"><div class="card__h card__h--pad"><h2>Оферты</h2><span class="cnt">${l.offers.length}</span></div>
            ${l.offers.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Оферта</th><th class="r">Сумма</th><th>Переезд</th><th>До</th><th></th></tr></thead><tbody>
              ${l.offers.map((o) => `<tr><td>${T.offerSt(o)}<br><small class="muted">${o.accepted_at ? `принята ${esc(T.dt(o.accepted_at))}` : o.viewed_at ? `открыта ${esc(T.dt(o.viewed_at))}` : 'клиент ещё не открыл'}</small></td><td class="r"><b>${T.zl(o.total)}</b><br><small class="muted">${esc(T.level(o.level))}${o.pay === 'hourly' ? ', по часам' : ''} · задаток ${T.zl(o.deposit)}</small></td><td class="nowrap">${o.date ? esc(T.dm(o.date)) : '—'}${o.window ? `<br><small class="muted">${esc(o.window)}</small>` : ''}</td><td class="nowrap">${esc(T.dm(T.ymd(new Date(o.valid_until))))}</td>
                <td class="r nowrap">${o.url ? `<button class="btn btn--s" type="button" data-copy="${esc(o.url)}" data-copy-msg="Ссылка на оферту скопирована" aria-label="Скопировать ссылку на оферту">${ico('copy')}</button> <a class="btn btn--s" href="${esc(o.url)}" target="_blank" rel="noopener" aria-label="Открыть оферту">${ico('ext')}</a>` : ''}</td></tr>`).join('')}</tbody></table></div>`
              : `<div class="card__h--pad" style="padding-bottom:18px">${T.empty('Оферт ещё нет. «Сделать оферту» — откроется форма с вещами клиента; после «Создать оферту» ссылка появится здесь.', 'offers', 'empty--s')}</div>`}</section>
          <section class="card"><div class="card__h"><h2>Журнал</h2></div>
            ${l.events.length ? `<ul class="tl-ev">${l.events.map((e) => `<li><time>${esc(T.dt(e.at_server))}</time>${e.actor === 'client' ? T.ava('Клиент', 'ava--s ava--cl') : T.ava(T.staffBy(e.actor)?.name || 'M', 'ava--s ' + (T.staffBy(e.actor) ? '' : 'ava--sys'))}<p>${T.who(e.actor === 'client' ? 'Клиент' : T.staffBy(e.actor)?.name || 'Система', T.eventText(e))}</p></li>`).join('')}</ul>` : T.empty('Событий нет.', 'clock', 'empty--s')}</section>
        </div>
        <div class="stack">
          <section class="card"><div class="card__h"><h2>Маршрут и дата</h2></div>
            ${l.route ? `<p style="margin-bottom:14px">${T.route(a, b)}</p>` : '<p class="muted" style="margin-bottom:14px">Маршрут не указан.</p>'}
            <form class="tools" data-wish style="margin:0"><label class="fld" style="flex:1 1 180px"><span>Желаемая дата переезда</span><input type="date" name="wish" value="${esc(l.wish_date || '')}"></label><button class="btn" type="submit" style="align-self:end">Сохранить</button></form></section>
          ${won || lost ? '' : `<section class="card" id="cb"><div class="card__h"><h2>Когда перезвонить</h2>${T.cbChip({ ...l, next_note: '' }) || '<span class="muted">напоминания нет</span>'}</div>
            <form data-cb><div class="presets">${CB.map(([n, t]) => `<button class="chip ${l.next_at === T.addDays(T.S.today, n) ? 'on' : ''}" type="button" data-cbd="${n}">${t}</button>`).join('')}<input type="date" name="next_at" value="${esc(l.next_at || '')}" aria-label="Другая дата"></div>
              <label class="fld" style="margin-top:12px"><span>О чём напомнить</span><input name="next_note" maxlength="200" value="${esc(l.next_note || '')}" placeholder="Например: обещал прислать видео"></label>
              <div class="facts" style="margin-top:12px">${l.next_at ? '<button class="btn" type="button" data-cb-clear>Снять напоминание</button>' : ''}<button class="btn" type="submit">Сохранить</button></div></form>
            <p class="hint">В этот день заявка появится на «Сегодня» в списке «Сделать сегодня» и в утренней сводке в Telegram.</p></section>`}
          <section class="card note-ed"><div class="card__h"><h2>Заметка</h2></div>
            <form data-note><textarea name="note" maxlength="2000" aria-label="Заметка к заявке" placeholder="Что важно знать: этажи, пожелания, когда перезвонить">${esc(l.note || '')}</textarea><footer><button class="btn" type="submit">Сохранить заметку</button></footer></form></section>
          <section class="card"><div class="card__h"><h2>Видео клиента</h2>${vids.length ? `<span class="cnt">${vids.length}</span>` : ''}</div>
            ${vids.length ? `<div class="vids">${vids.map((v, i) => `<a class="btn" href="${esc(v)}" target="_blank" rel="noopener">${ico('video')}Видео ${i + 1}</a>`).join('')}</div><p class="hint">Ссылки действуют 60 дней.</p>`
              : `<p class="muted">Видео нет.${l.phone ? ' Попросите снять квартиру — например, в WhatsApp.' : ''}</p>${l.phone ? `<p style="margin-top:12px"><a class="btn btn--s" target="_blank" rel="noopener" href="${esc(T.wa(l.phone, ASK_VIDEO[l.lang] || ASK_VIDEO.pl))}">${ico('chat')}Попросить видео в WhatsApp</a></p>` : ''}`}</section>
          ${l.jobs.length ? `<section class="card"><div class="card__h"><h2>Заказы</h2></div><ul class="next">${l.jobs.map((j) => `<li data-go="#/job/${encodeURIComponent(j.id)}" tabindex="0"><span class="next__d"><b>${j.date ? T.dnum(j.date) : '—'}</b>${j.date ? T.wd(j.date) : ''}</span><div><p class="mono">${esc(j.id)}</p><small>${j.date ? esc(T.day(j.date)) : 'без даты'}</small></div>${T.jobSt(j.status)}</li>`).join('')}</ul></section>` : ''}
        </div>
      </div>`;
    },
    after() {
      const l = lead; if (!l) return;
      T.$$('.seg [data-st]').forEach((b) => b.addEventListener('click', () => moveLead(l, b.dataset.st, T.refresh)));
      T.$('[data-job]')?.addEventListener('click', () => T.leadJob(l));
      T.$('[data-lost]')?.addEventListener('click', () => T.askLost(l.id, T.refresh));
      T.$('[data-client]')?.addEventListener('click', () => T.formModal({
        title: 'Клиент', cols: 'form--2',
        body: `<label class="fld"><span>Имя</span><input name="name" maxlength="80" value="${esc(l.name || '')}"></label>
          <label class="fld"><span>Телефон</span><input name="phone" type="tel" value="${esc(T.phone(l.phone) || '')}"></label>
          <label class="fld"><span>E-mail</span><input name="email" type="email" maxlength="120" value="${esc(l.email || '')}"></label>
          <label class="fld"><span>Язык (сообщения, оферта)</span><select name="lang">${Object.entries(T.LANGS).map(([k, v]) => `<option value="${k}" ${k === l.lang ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`,
        onSubmit: async (d) => { await patch(l.id, { client: d }); T.toast('Клиент сохранён'); T.refresh(); },
      }));
      const cbf = T.$('[data-cb]');
      if (cbf) {
        const save = async (d, btn) => { if (await T.act(btn, () => cbSave(l.id, d, cbf.next_note.value.trim()), cbMsg(d))) T.refresh(); };
        T.$$('[data-cbd]', cbf).forEach((b) => b.addEventListener('click', () => save(T.addDays(T.S.today, +b.dataset.cbd), b)));
        cbf.next_at.addEventListener('change', () => { if (cbf.next_at.value) save(cbf.next_at.value, null); });
        cbf.addEventListener('submit', (e) => { e.preventDefault(); if (!cbf.next_at.value && cbf.next_note.value.trim()) { T.toast('Выберите день, когда перезвонить', { bad: true }); return; } save(cbf.next_at.value || '', T.$('button[type=submit]', cbf)); });
        T.$('[data-cb-clear]', cbf)?.addEventListener('click', (e) => save('', e.currentTarget));
      }
      T.$('[data-wish]')?.addEventListener('submit', async (e) => { e.preventDefault(); const btn = T.$('button', e.target); if (await T.act(btn, () => patch(l.id, { wish_date: e.target.wish.value || null }), 'Дата сохранена')) T.refresh(); });
      T.$('[data-note]')?.addEventListener('submit', async (e) => { e.preventDefault(); const btn = T.$('button', e.target); await T.act(btn, () => patch(l.id, { note: e.target.note.value }), 'Заметка сохранена'); });
    },
  });
  const ASK_VIDEO = {
    pl: 'Dzień dobry! Tu MELBUS. Prosimy o krótkie wideo mieszkania (każdy pokój, szafy, balkon) — w ciągu 2 godzin wyślemy cenę, która się nie zmieni.',
    en: 'Hello! MELBUS here. Please send a short video of your flat (every room, wardrobes, balcony) — within 2 hours we’ll send a price that won’t change.',
    ru: 'Здравствуйте! Это MELBUS. Пришлите, пожалуйста, короткое видео квартиры (все комнаты, шкафы, балкон) — в течение 2 часов пришлём цену, которая не изменится.',
    uk: 'Вітаємо! Це MELBUS. Надішліть, будь ласка, коротке відео квартири (усі кімнати, шафи, балкон) — протягом 2 годин надішлемо ціну, яка не зміниться.',
  };

  /* ---------- оферты ---------- */
  let offers = [], ofF = 'all';
  T.page('offers', {
    title: 'Оферты',
    live: 60000,
    async render() {
      offers = (await T.api('GET', 'crm/offers')).offers;
      const keys = ['all', 'sent', 'viewed', 'accepted', 'declined', 'expired'];
      const cnt = (k) => (k === 'all' ? offers.length : offers.filter((o) => T.offerStatus(o) === k).length);
      const list = offers.filter((o) => ofF === 'all' || T.offerStatus(o) === ofF);
      const soon = (o) => ['sent', 'viewed'].includes(T.offerStatus(o)) && Date.parse(o.valid_until) - Date.now() < 2 * 864e5;
      return `${T.head('Ссылки с фиксированной ценой', 'Оферты')}
      <div class="tools"><div class="chips">${keys.map((k) => `<button class="chip ${k === ofF ? 'on' : ''}" type="button" data-of="${k}">${k === 'all' ? 'Все' : T.OFFER_ST[k][0]} <em>${cnt(k)}</em></button>`).join('')}</div></div>
      ${list.length ? `<div class="card card--flush"><div class="tw"><table class="tbl"><thead><tr><th>Клиент</th><th>Пакет</th><th class="r">Сумма</th><th class="r">Задаток</th><th>Переезд</th><th>Статус</th><th>Открыта</th><th>Действует до</th><th>Создана</th><th></th></tr></thead><tbody>
        ${list.map((o) => `<tr data-go="#/lead/${encodeURIComponent(o.lead_id || o.id)}" class="${soon(o) ? 'is-hot' : ''}"><td><b>${esc(o.name || '—')}</b><br><small class="muted mono">${esc(o.id)}</small></td><td>${T.pkg(o.level)}${o.pay === 'hourly' ? ' <small class="muted">по часам</small>' : ''}</td><td class="r"><b>${T.zl(o.total)}</b></td><td class="r">${T.zl(o.deposit)}</td>
          <td>${o.date ? esc(T.day(o.date, false)) : '—'}</td><td>${T.offerSt(o)}${soon(o) ? ' <span class="st st--warn">скоро истекает</span>' : ''}</td><td>${o.viewed_at ? esc(T.dt(o.viewed_at)) : '—'}</td><td>${esc(T.dm(T.ymd(new Date(o.valid_until))))}</td><td>${esc(T.dt(o.created_at))}</td>
          <td class="r nowrap">${o.url ? `<button class="btn btn--s" type="button" data-copy="${esc(o.url)}" data-copy-msg="Ссылка на оферту скопирована" aria-label="Скопировать ссылку">${ico('copy')}</button> ` : ''}${o.job_id ? `<a class="btn btn--s" href="#/job/${encodeURIComponent(o.job_id)}">${esc(o.job_id)}</a>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`
        : T.empty(offers.length ? 'В этом статусе оферт нет.' : 'Оферт пока нет. Откройте заявку и нажмите «Сделать оферту».', 'offers')}`;
    },
    after() { T.$$('[data-of]').forEach((b) => b.addEventListener('click', () => { ofF = b.dataset.of; T.refresh(); })); },
  });
})();
