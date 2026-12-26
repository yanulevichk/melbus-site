/*
 * Пульт MELBUS — расписание: неделя × бусы и люди (crm/schedule), заказы без бригады и без даты; клик по заказу — бригада, перенос даты.
 * Этап 2: выходные и отпуска в строках людей, перегруз дня (заказов больше, чем бригад в «Настройках»), на телефоне — список по дням.
 *
 * Почему вид (сетка или список) выбирает программа, а не CSS: раньше на странице лежали оба вида и медиа-запрос прятал лишний.
 * У блока есть анимация появления из прозрачности; каждый раз, когда браузер заново «показывал» сетку (поворот экрана, снимок
 * всей страницы — он на миг пересчитывает её под другую ширину), анимация начиналась сначала, и сетку ловили невидимой: пустой
 * блок на 900 px при том, что заказы в ответе сервера были. Теперь на странице всегда один вид, прятать и показывать нечего.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  let wk = null, S = null, bound = false;
  const phone = matchMedia('(max-width: 760px)');
  let asList = phone.matches, mqT = null;
  phone.addEventListener('change', () => { clearTimeout(mqT); mqT = setTimeout(() => { if (phone.matches !== asList && T.cur()?.page === 'schedule') T.refresh(); }, 250); });

  const chip = (j, crewN) => `<button type="button" class="sb lv-${Number(j.level) || 2} ${j.status === 'booked' ? 'is-unpaid' : ''} ${j.status === 'in_progress' ? 'is-live' : ''}" data-sj="${esc(j.id)}" title="${esc(`${j.id} · ${j.client || ''}`)}">
    <span class="sb__t">${esc(j.window || '—')}</span><b>${esc(j.id)}</b><span class="sb__c">${esc(j.client || '')}</span>
    <span class="sb__m">${crewN}/${j.crew_size || '?'} чел.${j.status === 'booked' ? ' · без задатка' : ''}</span></button>`;

  T.page('schedule', {
    title: 'Расписание',
    live: 60000,
    async render() {
      const t = T.S.today || T.ymd();
      if (!wk) wk = T.weekStart(t);
      asList = phone.matches;
      const days = Array.from({ length: 7 }, (_, i) => T.addDays(wk, i));
      const [s] = await Promise.all([T.api('GET', `crm/schedule?from=${days[0]}&to=${days[6]}`), T.dir()]);
      S = s;
      const asg = new Map();
      s.assignments.forEach((a) => { if (!asg.has(a.job_id)) asg.set(a.job_id, []); asg.get(a.job_id).push(a); });
      const jobsOn = (d) => s.jobs.filter((j) => j.date === d);
      const cap = Number(s.capacity) || 0;
      const over = (d) => (s.days || []).find((x) => x.date === d)?.over || (cap > 0 && jobsOn(d).length > cap);
      const offOn = (id, d) => (s.off || []).find((o) => o.staff_id === id && o.status !== 'no' && o.from_date <= d && o.to_date >= d);
      const offTag = (o) => (o ? `<span class="sc__off ${o.status === 'asked' ? 'is-asked' : ''}" title="${o.status === 'asked' ? 'Просьба ещё не согласована' : 'Согласовано'}">${esc(T.offKind(o.kind).toLowerCase())}${o.status === 'asked' ? ' · просит' : ''}</span>` : '');
      // люди: бригада + все, кто назначен на этой неделе (даже если не из бригады)
      const staffRows = [...s.staff];
      s.assignments.forEach((a) => { if (!staffRows.some((x) => x.id === a.staff_id)) { const x = T.staffBy(a.staff_id); staffRows.push(x ? { id: x.id, name: x.name, role: x.role } : { id: a.staff_id, name: '…', role: a.role }); } });
      const vanRows = [...s.vans];
      s.assignments.forEach((a) => { if (a.van_id && !vanRows.some((v) => v.id === a.van_id)) { const v = T.vanBy(a.van_id); vanRows.push(v || { id: a.van_id, name: 'Бус', plate: '' }); } });
      const cell = (kind, id, d) => {
        const js = jobsOn(d).filter((j) => { const a = asg.get(j.id) || []; return kind === 'none' ? !a.length : a.some((x) => (kind === 'van' ? x.van_id === id : x.staff_id === id)); });
        const off = kind === 'staff' ? offOn(id, d) : null;
        const clash = kind !== 'none' && (js.length > 1 || (off && js.length > 0 && off.status === 'ok'));
        return `<div class="sc__cell ${d === t ? 'is-today' : ''} ${clash ? 'is-clash' : ''}">${offTag(off)}${js.map((j) => chip(j, (asg.get(j.id) || []).length)).join('')}${js.length > 1 ? '<span class="sc__warn">два заказа в один день</span>' : off && js.length && off.status === 'ok' ? '<span class="sc__warn">заказ в выходной</span>' : ''}</div>`;
      };
      const need = (d) => jobsOn(d).reduce((a, j) => a + (Number(j.crew_size) || 0), 0);
      const have = (d) => new Set(s.assignments.filter((a) => s.jobs.some((j) => j.id === a.job_id && j.date === d)).map((a) => a.staff_id)).size;
      const short = days.filter((d) => need(d) > have(d)), overDays = days.filter(over);
      const noCrew = s.jobs.filter((j) => !(asg.get(j.id) || []).length);
      const mon = (d) => T.dm(d).split(' ')[1];
      const label = `${T.dnum(days[0])} ${mon(days[0]) !== mon(days[6]) ? mon(days[0]) + ' ' : ''}– ${T.dm(days[6])}`;
      const lv = T.S.meta?.levels || [];
      const LC = { 1: 'var(--steel)', 2: 'var(--deep)', 3: 'var(--tape)' };
      const dayInfo = (d) => (jobsOn(d).length ? `${jobsOn(d).length} ${T.plural(jobsOn(d).length, 'заказ', 'заказа', 'заказов')} · люди ${have(d)}/${need(d)}` : 'свободно');
      const overNote = `заказов больше, чем бригад (${cap})`;
      const banners = `${!s.jobs.length ? `<div class="banner banner--ok">${ico('check')}<p>На этой неделе заказов нет.</p></div>`
        : short.length ? `<div class="banner banner--warn">${ico('alert')}<p>${short.map((d) => `<b>${esc(T.day(d, false))}:</b> нужно ${need(d)} чел., назначено ${have(d)}`).join(' · ')}</p></div>`
          : `<div class="banner banner--ok">${ico('check')}<p>Людей хватает на все заказы недели.</p></div>`}
        ${overDays.length ? `<div class="banner banner--warn">${ico('alert')}<p>${overDays.map((d) => `<b>${esc(T.day(d, false))}:</b> ${overNote}`).join(' · ')}</p></div>` : ''}`;
      const grid = () => `<div class="sc"><div class="sc__grid">
        <div class="sc__corner"></div>${days.map((d) => `<div class="sc__day ${d === t ? 'is-today' : ''} ${over(d) ? 'is-over' : ''}"><b>${esc(T.wd(d))} ${T.dnum(d)}</b><span class="${need(d) > have(d) ? 'bad' : ''}">${dayInfo(d)}</span>${over(d) ? `<em>${overNote}</em>` : ''}</div>`).join('')}
        ${noCrew.length ? `<div class="sc__grp">Без бригады</div><div class="sc__row"><b class="warn-t">Не назначено</b><small>${noCrew.length} ${T.plural(noCrew.length, 'заказ', 'заказа', 'заказов')}</small></div>${days.map((d) => cell('none', '', d)).join('')}` : ''}
        <div class="sc__grp">Бусы</div>
        ${vanRows.length ? vanRows.map((v) => `<div class="sc__row"><b>${esc(v.name)}</b><small class="mono">${esc(v.plate || '')}</small></div>${days.map((d) => cell('van', v.id, d)).join('')}`).join('') : '<div class="sc__row"><small>Бусов нет — добавьте в «Бусы»</small></div>' + days.map(() => '<div class="sc__cell"></div>').join('')}
        <div class="sc__grp">Люди</div>
        ${staffRows.length ? staffRows.map((p) => `<div class="sc__row"><b>${esc(p.name)}</b><small>${esc(T.role(p.role))}</small></div>${days.map((d) => cell('staff', p.id, d)).join('')}`).join('') : '<div class="sc__row"><small>Бригады нет — добавьте в «Сотрудники»</small></div>' + days.map(() => '<div class="sc__cell"></div>').join('')}
      </div></div>`;
      const list = () => `<div class="agenda">${days.map((d) => {
        const js = jobsOn(d), offs = (s.off || []).filter((o) => o.status !== 'no' && o.from_date <= d && o.to_date >= d);
        return `<section class="agenda__d ${d === t ? 'is-today' : ''} ${over(d) ? 'is-over' : ''}"><header><b>${esc(T.day(d))}</b><span class="${need(d) > have(d) ? 'bad-t' : ''}">${js.length ? `люди ${have(d)}/${need(d)}` : 'свободно'}</span></header>
        ${over(d) ? `<p class="bad-t">${overNote}</p>` : ''}
        ${js.map((j) => { const a = asg.get(j.id) || []; return `<div class="agenda__j" data-sj="${esc(j.id)}" tabindex="0" role="button"><b>${esc(j.window || 'время не задано')} · ${esc(j.client || '')}</b><small><span class="mono">${esc(j.id)}</span> · ${esc(T.level(j.level))}${j.status === 'booked' ? ' · <span class="warn-t">без задатка</span>' : ''}</small><small>${a.length ? esc(a.map((x) => T.staffBy(x.staff_id)?.name || '…').join(', ')) : '<span class="warn-t">бригада не назначена</span>'}${[...new Set(a.filter((x) => x.van_id).map((x) => T.vanBy(x.van_id)?.name))].filter(Boolean).map((n) => ' · ' + esc(n)).join('')}</small></div>`; }).join('')}
        ${offs.length ? `<p>${offs.map((o) => `${esc(T.staffBy(o.staff_id)?.name || 'Сотрудник')} — ${esc(T.offKind(o.kind).toLowerCase())}${o.status === 'asked' ? ' (просит)' : ''}`).join(' · ')}</p>` : ''}</section>`; }).join('')}</div>`;
      return `${T.head(`Неделя ${esc(label)}`, 'Расписание', `<div class="wk"><button class="ib" type="button" data-wk="-1" aria-label="Предыдущая неделя">${ico('left')}</button><span>${esc(label)}</span><button class="ib" type="button" data-wk="1" aria-label="Следующая неделя">${ico('right')}</button></div>${wk !== T.weekStart(t) ? '<button class="btn btn--s" type="button" data-wk="0">Эта неделя</button>' : ''}
        ${asList ? '' : `<div class="legend">${lv.map((x) => `<span style="--c:${LC[x.id]}"><i></i>${esc(MOS.t(x.t, 'ru'))}</span>`).join('')}</div>`}`)}
      ${banners}
      <p class="hint">${asList ? 'Нажмите на заказ — назначить бригаду и бусы или перенести дату.' : 'Клик по заказу — назначить бригаду и бусы или перенести дату. Пунктир — задаток ещё не получен.'}${cap ? '' : T.isOwner() ? ' Чтобы видеть перегруженные дни, укажите число бригад в <a class="lnk" href="#/settings">«Настройках»</a>.' : ''}</p>
      ${asList ? list() : grid()}
      <section class="card"><div class="card__h"><h2>Без даты</h2>${s.unscheduled.length ? `<span class="cnt">${s.unscheduled.length}</span>` : ''}</div>
        ${s.unscheduled.length ? `<ul class="next">${s.unscheduled.map((j) => `<li data-sj="${esc(j.id)}" data-nodate tabindex="0"><span class="next__d"><b>?</b>дата</span><div><p><span class="mono">${esc(j.id)}</span> · ${esc(j.client || '')}</p><small>${esc(T.level(j.level))} · создан ${esc(T.dt(j.created_at))}</small></div><span class="btn btn--s">Назначить дату</span></li>`).join('')}</ul>`
          : T.empty('Все заказы с датой. Новый заказ без даты появится здесь — нажмите на него, чтобы назначить день.', 'check', 'empty--s')}</section>`;
    },
    after() {
      T.$$('[data-wk]').forEach((b) => b.addEventListener('click', () => { const n = +b.dataset.wk; wk = n ? T.addDays(wk, 7 * n) : T.weekStart(T.S.today || T.ymd()); T.refresh(); }));
      if (!bound) {
        bound = true;
        T.$('#view').addEventListener('click', onPick);
        T.$('#view').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('[data-sj]')) onPick(e); });
      }
    },
  });

  function onPick(e) {
    const el = e.target.closest('[data-sj]');
    if (!el || T.cur()?.page !== 'schedule') return;
    const id = el.dataset.sj, j = S.jobs.find((x) => x.id === id) || S.unscheduled.find((x) => x.id === id) || { id };
    T.pop(el, `<p class="pop__h"><b>${esc(j.id)} · ${esc(j.client || '')}</b>${j.date ? esc(T.day(j.date)) : 'без даты'}${j.window ? ' · ' + esc(j.window) : ''}${j.addr_from ? `<br>${esc(j.addr_from)} → ${esc(j.addr_to || '')}` : ''}</p>
      <a class="pop__a" href="#/job/${enc(j.id)}">Открыть заказ</a><button type="button" data-pcrew>Бригада и бусы</button>
      <label>Перенести на дату<input type="date" data-pdate value="${esc(j.date || '')}"></label><button class="btn btn--tape btn--s" type="button" data-pmove>Перенести</button>`, (p) => {
      T.$('[data-pcrew]', p).addEventListener('click', () => { T.closePop(); T.crewModal(j.id); });
      T.$('[data-pmove]', p).addEventListener('click', async (ev) => {
        const d = T.$('[data-pdate]', p).value;
        if (!d) { T.toast('Выберите дату', { bad: true }); return; }
        if (await T.act(ev.currentTarget, () => T.api('PATCH', `crm/jobs/${enc(j.id)}`, { date: d }), `${esc(j.id)} → ${esc(T.day(d))}. Бригаде сообщение уйдёт само, клиенту сообщите сами.`)) { T.closePop(); if (d < wk || d > T.addDays(wk, 6)) wk = T.weekStart(d); T.refresh(); }
      });
    });
  }
})();
