/*
 * Пульт MELBUS — «Сегодня» (crm/dash): «Что настроить» (первый запуск, владелец), «Сделать сегодня» (перезвонить, оферты без ответа,
 * завтрашние заказы без бригады или задатка, заявки без движения), «Требует внимания» (нет бригады, нет задатка, сроки буса, склад,
 * рекламации, незакрытый день, просьбы о выходных, нехватка снаряжения, наличные), сообщения клиентов, переезды дня, ближайшие 7 дней.
 * У каждой строки — действие в одно касание.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const MON_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
  let D = null;

  function jobCard(j, i) {
    const all = Number(j.st_all) || 0, done = Number(j.st_done) || 0;
    const active = j.st_active ? T.stageName(j.st_active) : '';
    const stage = j.status === 'done' || j.status === 'closed' ? 'Готово' : active || (done ? `Шаг ${done + 1} из ${all}` : 'Ждёт выезда');
    const live = !!active && j.status === 'in_progress';
    const boxes = Number(j.boxes) || 0, loaded = Number(j.boxes_loaded) || 0;
    const det = boxes ? `<b>${loaded}</b> из ${boxes} ${T.plural(boxes, 'коробки', 'коробок', 'коробок')} в бусе` : '';
    const crew = (j.crew || '').split(', ').filter(Boolean);
    return `<article class="crew ${!done && !live ? 'is-wait' : ''}" data-go="#/job/${enc(j.id)}" tabindex="0" style="--i:${i}">
      <header><b>${esc(j.window || 'время не задано')}</b>${T.jobSt(j.status)}</header>
      <p class="crew__job"><span class="mono">${esc(j.id)}</span> · ${esc(j.client || '')}</p>
      <p>${T.route(j.addr_from, j.addr_to)}</p>
      <div class="crew__now"><span class="stg ${live ? 'stg--live' : ''}">${esc(stage)}</span><span class="crew__det">${det}</span></div>
      <div class="bar" title="Шагов готово: ${done} из ${all}"><i style="--p:${all ? (done / all).toFixed(3) : 0}"></i></div>
      <footer><span>${crew.length ? esc(crew.join(', ')) : '<span class="warn-t">бригада не назначена</span>'}</span><span class="nowrap">${T.zl(Number(j.price) + Number(j.extras_total || 0))}</span></footer>
    </article>`;
  }

  const row = (a, i) => `<li class="al al--${a.kind || 'info'}" style="--i:${Math.min(i, 8)}" ${a.key ? `data-row="${a.key}"` : ''}><span class="al__ic">${ico(a.icon)}</span><div><b>${a.t}</b>${a.d ? `<p>${a.d}</p>` : ''}</div><div class="acts">${a.acts || ''}</div></li>`;
  const btn = (label, attrs, cls = '') => `<button class="btn btn--s ${cls}" type="button" ${attrs}>${label}</button>`;
  const link = (label, href) => `<a class="btn btn--s" href="${href}">${label}</a>`;
  const call = (phone) => (phone ? `<a class="btn btn--s" href="${T.tel(phone)}" aria-label="Позвонить">${ico('phone')}Позвонить</a>` : '');

  /* ---------- «Что настроить» ---------- */
  const SETUP = [['phone', 'Телефон фирмы', 'Клиент увидит кнопку «Позвонить» в своём кабинете', '#/settings'], ['telegram', 'Telegram', 'Заявки и сводки — в группу команды', '#/settings'],
    ['staff', 'Сотрудники', 'Бригада получит PIN для приложения', '#/staff'], ['vans', 'Бусы', 'Номера, техосмотр и страховка', '#/vans'], ['stock', 'Склад', 'Сколько коробок, скотча и плёнки есть сейчас', '#/stock']];
  const setup = (s) => (s && !s.done ? `<section class="card" style="margin-bottom:20px" data-setup><div class="card__h"><h2>Что настроить</h2><span class="muted">готово ${SETUP.filter(([k]) => s[k]).length} из ${SETUP.length}</span></div>
    <ul class="setup">${SETUP.map(([k, t, d, h]) => `<li><a href="${h}" class="${s[k] ? 'is-ok' : ''}"><i>${s[k] ? ico('check') : ''}</i><b>${t}</b><small>${s[k] ? 'готово' : d}</small></a></li>`).join('')}</ul></section>` : '');

  /* ---------- «Сделать сегодня» ---------- */
  function todo(t) {
    const rows = [];
    (t.leads || []).forEach((l) => { const late = l.next_at < t.today; rows.push({ kind: late ? 'dmg' : 'warn', icon: 'bell', key: `cb-${l.id}`, t: `Перезвонить: ${esc(l.name || T.phone(l.phone) || 'клиент')}${late ? ` <small>· ${T.inDays(T.daysTo(l.next_at))}</small>` : ''}`,
      d: esc([l.next_note, l.route].filter(Boolean).join(' · ') || 'Заметки нет'), acts: `${call(l.phone)}${btn('Перенести', `data-cb="${esc(l.id)}"`)}${link('Заявка', `#/lead/${enc(l.id)}`)}` }); });
    (t.offers || []).forEach((o) => rows.push({ kind: 'warn', icon: 'offers', t: `Оферта без ответа: ${esc(o.name || 'клиент')}`, d: `${T.zl(o.total)} · отправлена ${esc(T.dt(o.created_at))} · ${o.viewed_at ? 'клиент открывал' : 'клиент ещё не открыл'} · действует до ${esc(T.dm(T.ymd(new Date(o.valid_until))))}`,
      acts: `${call(o.phone)}${o.lead_id ? `${btn(`${ico('chat')}Написать`, `data-msg="wa" data-lead="${esc(o.lead_id)}" data-tpl="offer"`)}${link('Заявка', `#/lead/${enc(o.lead_id)}`)}` : ''}` }));
    (t.tomorrow || []).forEach((j) => rows.push({ kind: 'warn', icon: 'schedule', t: `Завтра: ${esc(j.client || '')} · ${esc(j.window || 'время не задано')}`, d: `<span class="mono">${esc(j.id)}</span> · ${[j.no_crew ? 'бригада не назначена' : '', j.no_deposit ? 'задаток не получен' : ''].filter(Boolean).join(', ')}`,
      acts: `${j.no_crew ? btn('Назначить бригаду', `data-crew="${esc(j.id)}"`, 'btn--tape') : ''}${j.no_deposit ? btn('Задаток получен', `data-dep="${esc(j.id)}"`) : ''}${link('Заказ', `#/job/${enc(j.id)}`)}` }));
    (t.stale || []).forEach((l) => rows.push({ kind: 'info', icon: 'clock', t: `Заявка без движения: ${esc(l.name || T.phone(l.phone) || 'клиент')}`, d: `${esc(T.leadSt(l.status))} · последний раз ${esc(T.dt(l.updated_at || l.created_at))}`,
      acts: `${call(l.phone)}${btn('Напомнить', `data-cb="${esc(l.id)}"`)}${link('Заявка', `#/lead/${enc(l.id)}`)}` }));
    return rows;
  }

  /* ---------- «Требует внимания» ---------- */
  function attention(d) {
    const a = d.attention || {}, rows = [], tm = new Set((d.todo?.tomorrow || []).map((j) => j.id));
    const claims = new Set((a.claims || []).map((x) => x.id));
    (a.claims || []).forEach((x) => rows.push({ kind: 'dmg', icon: 'incidents', t: `Рекламация: ${esc(x.client || '')}`, d: `${esc(x.text || '')} · <span class="mono">${esc(x.job_id)}</span> · ${esc(T.dt(x.reported_at))}`, acts: `${btn('Разобрать', `data-inc="${esc(x.id)}"`, 'btn--tape')}${link('Заказ', `#/job/${enc(x.job_id)}`)}` }));
    (d.incidents || []).filter((x) => !claims.has(x.id)).forEach((x) => rows.push({ kind: x.kind === 'damage' || x.severity >= 3 ? 'dmg' : 'warn', icon: 'alert', t: `${esc(T.incident(x.kind))}${x.severity >= 3 ? ' · серьёзно' : ''}`,
      d: `${x.text ? esc(x.text) + ' · ' : ''}<span class="mono">${esc(x.job_id)}</span> · ${esc(T.dt(x.reported_at))}`, acts: `${btn('Разобрать', `data-inc="${esc(x.id)}"`)}${link('Заказ', `#/job/${enc(x.job_id)}`)}` }));
    (d.no_crew || []).filter((x) => !tm.has(x.id)).forEach((x) => rows.push({ kind: 'warn', icon: 'staff', t: 'Нет бригады', d: `<span class="mono">${esc(x.id)}</span> · ${esc(x.client || '')} · ${esc(T.day(x.date))}${x.window ? ', ' + esc(x.window) : ''}`, acts: btn('Назначить', `data-crew="${esc(x.id)}"`, 'btn--tape') }));
    (a.no_deposit || []).filter((x) => !tm.has(x.id)).forEach((x) => rows.push({ kind: 'warn', icon: 'finance', t: `Нет задатка: ${esc(x.client || '')}`, d: `${T.zl(x.deposit)} · <span class="mono">${esc(x.id)}</span> · переезд ${esc(T.day(x.date))}`,
      acts: `${btn(`${ico('chat')}Написать`, `data-msg="wa" data-job="${esc(x.id)}" data-tpl="confirm"`)}${btn('Задаток получен', `data-dep="${esc(x.id)}"`)}` }));
    (a.open_days || []).forEach((x) => rows.push({ kind: 'warn', icon: 'clock', t: `День не закрыт: ${esc(x.name)}`, d: `начат ${esc(T.dt(x.since))} — забыл нажать «Закончил день»`, acts: btn('Закрыть день', `data-day="${esc(x.staff_id)}"`) }));
    (a.off_asked || []).forEach((x) => rows.push({ kind: 'info', icon: 'cal', t: `Просит ${esc(T.offKind(x.kind).toLowerCase())}: ${esc(x.name)}`, d: `${esc(T.span(x.from_date, x.to_date))}${x.note ? ` · ${esc(x.note)}` : ''}`,
      acts: `${btn('Согласовать', `data-off-ok="${esc(x.id)}"`, 'btn--tape')}${btn('Отказать', `data-off-no="${esc(x.id)}"`)}` }));
    (a.cash || []).forEach((x) => rows.push({ kind: 'info', icon: 'cash', t: `Наличные у бригадира: ${esc(x.name)}`, d: `на руках ${T.zlc(x.left)}`, acts: btn('Принял наличные', `data-cash="${esc(x.staff_id)}"`) }));
    (a.van_kit || []).forEach((x) => rows.push({ kind: 'warn', icon: 'vans', t: `${esc(x.name)}: не хватает снаряжения`, d: `${esc((x.missing || []).map((m) => MOS.t(m.t, 'ru')).join(', '))}${x.note ? ` · «${esc(x.note)}»` : ''} · проверял ${esc(x.by_name || '')}, ${esc(T.dt(x.at))}`, acts: link('Бусы', '#/vans') }));
    (a.vans || []).forEach((x) => rows.push({ kind: x.days < 0 ? 'dmg' : 'warn', icon: 'vans', t: `${esc(x.name)}: ${T.VAN_DUE[x.kind] || 'срок'} — ${T.inDays(x.days)}`, d: `до ${esc(T.dmy(x.date))} · ${esc(x.plate || '')}`, acts: link('Бусы', '#/vans') }));
    if ((a.stock_low || []).length) rows.push({ kind: 'warn', icon: 'stock', t: `Заканчивается на складе: ${a.stock_low.length} ${T.plural(a.stock_low.length, 'позиция', 'позиции', 'позиций')}`, d: esc(a.stock_low.slice(0, 4).map((s) => `${s.name} — ${T.num(s.qty)} ${s.unit || ''} (минимум ${T.num(s.min_qty)})`).join(' · ')), acts: link('Склад', '#/stock') });
    return rows;
  }

  const msgList = (ms) => `<ul class="inc-l">${ms.map((m) => `<li><header><b>${esc(m.client || 'Клиент')} · ${esc((T.MSG_KIND[m.kind] || 'Сообщение').toLowerCase())}${m.kind === 'reschedule' && m.date ? ` на ${esc(T.day(m.date, false))}` : ''}</b><small>${esc(T.dt(m.at))}</small></header>${m.text ? `<p>${esc(m.text)}</p>` : ''}
    <div class="facts facts--l">${m.seen_at ? `<small>Прочитано${m.seen_by_name ? ` — ${esc(m.seen_by_name)}` : ''}</small>` : btn(`${ico('check')}Прочитано`, `data-seen="${esc(m.id)}"`)}${link(`Заказ ${esc(m.job_id)}`, `#/job/${enc(m.job_id)}`)}</div></li>`).join('')}</ul>`;
  async function allMsgs() {
    let ms;
    try { ms = (await T.api('GET', 'crm/msgs')).msgs; } catch (e) { T.fail(e); return; }
    const inn = T.modal(`<h3>Сообщения клиентов</h3>${ms.length ? msgList(ms) : T.empty('Клиенты ещё ничего не писали. Сообщения приходят из кабинета клиента.', 'chat', 'empty--s')}`, { wide: true, focus: false });
    T.$$('[data-seen]', inn).forEach((b) => b.addEventListener('click', async () => { if (await T.act(b, () => T.api('POST', `crm/msgs/${enc(b.dataset.seen)}/seen`, {}), 'Отмечено прочитанным')) { b.replaceWith(Object.assign(document.createElement('small'), { textContent: 'Прочитано' })); T.refresh(); } }));
  }

  T.page('today', {
    title: 'Сегодня',
    live: 45000,
    async render() {
      const t0 = T.S.today || T.ymd();
      const [d, up, nl] = await Promise.all([T.api('GET', 'crm/dash'), T.api('GET', `crm/jobs?from=${T.addDays(t0, 1)}&to=${T.addDays(t0, 7)}`), T.api('GET', 'crm/leads?status=new')]);
      D = d; T.S.today = d.today || t0; T.setCounts(d);
      const L = d.leads || {}, inWork = (L.contacted || 0) + (L.video || 0) + (L.offer_sent || 0);
      const going = d.jobs.filter((j) => j.status === 'in_progress').length;
      const month = MON_IN[Number(T.S.today.slice(5, 7)) - 1];
      const kpi = [
        ['Новые заявки', L.new || 0, inWork ? `ещё ${inWork} в работе` : 'ответьте в течение часа', '#/leads', (L.new || 0) > 0],
        ['Оферты ждут ответа', d.offers_open || 0, 'отправлены, срок не истёк', '#/offers'],
        ['Переезды сегодня', d.jobs.length, d.jobs.length ? `${going} ${T.plural(going, 'идёт', 'идут', 'идут')} сейчас` : 'сегодня без выездов', '#/jobs'],
        [`Выполнено в ${month}`, T.zl(d.month?.sold), `${d.month?.n || 0} ${T.plural(d.month?.n || 0, 'заказ', 'заказа', 'заказов')} · получено ${T.zl(d.month?.paid)}`, T.isOwner() ? '#/reports' : '#/finance'],
      ];
      const td = todo(d.todo || {}), at = attention(d), ms = d.attention?.client_msgs || [];
      const upJobs = up.jobs.filter((j) => j.status !== 'cancelled').slice(0, 8);
      const newLeads = nl.leads.slice(0, 6);
      return `${T.head(T.dayLong(T.S.today), 'Сегодня', `<span class="live"><i></i>обновляется само · ${T.time(new Date().toISOString())}</span>`)}
      <div class="kpis">${kpi.map(([t, v, s, h, hot], i) => `<a class="kpi ${hot ? 'kpi--warn' : ''}" href="${h}" style="--i:${i}"><span>${t}</span><b data-drum>${esc(String(v))}</b><small>${esc(s)}</small></a>`).join('')}</div>
      ${setup(d.setup)}
      <div class="cols cols--half">
        <section class="card" data-todo><div class="card__h"><h2>Сделать сегодня</h2><span class="cnt ${td.length ? '' : 'cnt--ok'}">${td.length}</span></div>
          ${td.length ? `<ul class="alerts">${td.map(row).join('')}</ul>` : T.empty('На сегодня дел нет: никому не обещали перезвонить, оферты свежие, завтрашние заказы готовы.', 'check', 'empty--s')}</section>
        <section class="card" data-attn><div class="card__h"><h2>Требует внимания</h2><span class="cnt ${at.length ? '' : 'cnt--ok'}">${at.length}</span></div>
          ${at.length ? `<ul class="alerts">${at.map(row).join('')}</ul>` : T.empty('Всё спокойно: бригады назначены, задатки получены, склад и бусы в порядке.', 'check', 'empty--s')}</section>
      </div>
      <div class="cols cols--today">
        <section class="card"><div class="card__h"><h2>Переезды сегодня</h2><a href="#/schedule" class="lnk">Расписание</a></div>
          ${d.jobs.length ? `<div class="crews">${d.jobs.map(jobCard).join('')}</div>` : T.empty('Сегодня переездов нет. Ближайшие — ниже и в расписании.', 'schedule')}</section>
        <section class="card" data-msgs><div class="card__h"><h2>Сообщения клиентов</h2><div class="acts">${ms.length ? `<span class="cnt">${ms.length}</span>` : ''}<button class="lnk" type="button" data-all-msgs>Все сообщения</button></div></div>
          ${ms.length ? msgList(ms) : T.empty('Новых сообщений нет. Клиент пишет из своего кабинета — вопрос, перенос или отмена.', 'chat', 'empty--s')}</section>
      </div>
      <div class="cols">
        <section class="card"><div class="card__h"><h2>Ближайшие 7 дней</h2><a href="#/jobs" class="lnk">Все заказы</a></div>
          ${upJobs.length ? `<ul class="next">${upJobs.map((j) => { const n = j.crew ? j.crew.split(',').length : 0; return `<li data-go="#/job/${enc(j.id)}" tabindex="0"><span class="next__d"><b>${j.date ? T.dnum(j.date) : '—'}</b>${j.date ? T.wd(j.date) : ''}</span><div><p><span class="mono">${esc(j.id)}</span> · ${esc(j.client || '')}</p><small>${esc(j.window || 'время не задано')} · ${esc(T.level(j.level))} · ${n ? `${n} чел.` : '<span class="warn-t">без бригады</span>'}</small></div><b class="next__p">${T.zl(Number(j.price) + Number(j.extras_total || 0))}${j.status === 'booked' ? '<small class="warn-t">без задатка</small>' : ''}</b></li>`; }).join('')}</ul>`
            : T.empty('На неделю вперёд заказов нет. Разберите заявки — новые заказы появятся здесь.', 'jobs', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Новые заявки</h2><a href="#/leads" class="lnk">Все заявки</a></div>
          ${newLeads.length ? `<ul class="next">${newLeads.map((l) => `<li data-go="#/lead/${enc(l.id)}" tabindex="0"><span class="next__d"><b>${T.dnum(T.ymd(new Date(l.created_at)))}</b>${T.wd(T.ymd(new Date(l.created_at)))}</span><div><p>${esc(l.name || T.phone(l.phone) || l.id)}</p><small><span class="src src--${esc(l.source)}">${esc(T.SRC[l.source] || l.source)}</span> · ${T.ago(l.created_at)}${l.wish_date ? ` · переезд ${T.dm(l.wish_date)}` : ''}</small></div><b class="next__p">${l.estimate ? '≈ ' + T.zl(l.estimate) : ''}</b></li>`).join('')}</ul>`
            : T.empty('Новых заявок нет — все разобраны. Заявку по звонку добавьте кнопкой «Заявка» вверху.', 'leads', 'empty--s')}</section>
      </div>`;
    },
    after() {
      const d = D; if (!d) return;
      const $$ = T.$$, a = d.attention || {};
      const lead = (id) => [...(d.todo?.leads || []), ...(d.todo?.stale || [])].find((l) => l.id === id) || { id };
      $$('[data-crew]').forEach((b) => b.addEventListener('click', () => T.crewModal(b.dataset.crew)));
      $$('[data-dep]').forEach((b) => b.addEventListener('click', () => T.payModal(b.dataset.dep)));
      $$('[data-cb]').forEach((b) => b.addEventListener('click', () => T.callbackPop(b, lead(b.dataset.cb))));
      $$('[data-inc]').forEach((b) => b.addEventListener('click', () => T.openIncident(b.dataset.inc)));
      $$('[data-day]').forEach((b) => b.addEventListener('click', () => T.closeDay((a.open_days || []).find((x) => x.staff_id === b.dataset.day))));
      $$('[data-off-ok]').forEach((b) => b.addEventListener('click', () => T.offDecide(b.dataset.offOk, 'ok', b)));
      $$('[data-off-no]').forEach((b) => b.addEventListener('click', () => T.offDecide(b.dataset.offNo, 'no', b)));
      $$('[data-cash]').forEach((b) => b.addEventListener('click', () => T.cashModal((a.cash || []).find((x) => x.staff_id === b.dataset.cash))));
      $$('#view [data-seen]').forEach((b) => b.addEventListener('click', async () => { if (await T.act(b, () => T.api('POST', `crm/msgs/${enc(b.dataset.seen)}/seen`, {}), 'Отмечено прочитанным')) T.refresh(); }));
      T.$('[data-all-msgs]')?.addEventListener('click', allMsgs);
    },
  });
})();
