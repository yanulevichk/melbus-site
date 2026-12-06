/* Пульт MELBUS — «Сегодня»: переезды дня с шагами и коробками, тревоги, новые заявки, открытые оферты, деньги месяца. */
(() => {
  'use strict';
  const { esc, ico } = T;
  const MON_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];

  function jobCard(j, i) {
    const all = Number(j.st_all) || 0, done = Number(j.st_done) || 0;
    const active = j.st_active ? T.stageName(j.st_active) : '';
    const stage = j.status === 'done' || j.status === 'closed' ? 'Готово' : active || (done ? `Шаг ${done + 1} из ${all}` : 'Ждёт выезда');
    const live = !!active && j.status === 'in_progress';
    const boxes = Number(j.boxes) || 0, loaded = Number(j.boxes_loaded) || 0;
    const det = boxes ? `<b>${loaded}</b> из ${boxes} ${T.plural(boxes, 'коробки', 'коробок', 'коробок')} в бусе` : '';
    const crew = (j.crew || '').split(', ').filter(Boolean);
    return `<article class="crew ${!done && !live ? 'is-wait' : ''}" data-go="#/job/${encodeURIComponent(j.id)}" tabindex="0" style="--i:${i}">
      <header><b>${esc(j.window || 'время не задано')}</b>${T.jobSt(j.status)}</header>
      <p class="crew__job"><span class="mono">${esc(j.id)}</span> · ${esc(j.client || '')}</p>
      <p>${T.route(j.addr_from, j.addr_to)}</p>
      <div class="crew__now"><span class="stg ${live ? 'stg--live' : ''}">${esc(stage)}</span><span class="crew__det">${det}</span></div>
      <div class="bar" title="Шагов готово: ${done} из ${all}"><i style="--p:${all ? (done / all).toFixed(3) : 0}"></i></div>
      <footer><span>${crew.length ? esc(crew.join(', ')) : '<span class="warn-t">бригада не назначена</span>'}</span><span class="nowrap">${T.zl(Number(j.price) + Number(j.extras_total || 0))}</span></footer>
    </article>`;
  }

  T.page('today', {
    title: 'Сегодня',
    live: 45000,
    async render() {
      const t0 = T.S.today || T.ymd();
      const [d, up, nl] = await Promise.all([
        T.api('GET', 'crm/dash'),
        T.api('GET', `crm/jobs?from=${T.addDays(t0, 1)}&to=${T.addDays(t0, 7)}`),
        T.api('GET', 'crm/leads?status=new'),
      ]);
      T.S.today = d.today || t0;
      const L = d.leads || {}, inWork = (L.contacted || 0) + (L.video || 0) + (L.offer_sent || 0);
      const going = d.jobs.filter((j) => j.status === 'in_progress').length;
      const month = MON_IN[Number(T.S.today.slice(5, 7)) - 1];
      const kpi = [
        ['Новые заявки', L.new || 0, inWork ? `ещё ${inWork} в работе` : 'ответьте в течение часа', '#/leads', (L.new || 0) > 0],
        ['Оферты ждут ответа', d.offers_open || 0, 'отправлены, срок не истёк', '#/offers'],
        ['Переезды сегодня', d.jobs.length, d.jobs.length ? `${going} ${T.plural(going, 'идёт', 'идут', 'идут')} сейчас` : 'сегодня без выездов', '#/jobs'],
        [`Выполнено в ${month}`, T.zl(d.month?.sold), `${d.month?.n || 0} ${T.plural(d.month?.n || 0, 'заказ', 'заказа', 'заказов')} · получено ${T.zl(d.month?.paid)}`, '#/reports'],
      ];
      const alerts = [
        ...d.incidents.map((x) => ({ kind: x.kind === 'damage' || x.severity >= 3 ? 'dmg' : 'warn', icon: 'alert',
          t: `${T.incident(x.kind)}${x.severity >= 3 ? ' · серьёзно' : ''}`, d: `${x.job_id} · ${T.day(x.date)}${x.text ? ` · ${x.text}` : ''} · ${T.dt(x.reported_at)}`,
          acts: `<a class="btn btn--s" href="#/job/${encodeURIComponent(x.job_id)}">Заказ</a><button class="btn btn--s" type="button" data-resolve="${esc(x.id)}">Решено</button>` })),
        ...d.no_crew.map((x) => ({ kind: 'warn', icon: 'staff', t: 'Нет бригады', d: `${x.id} · ${x.client || ''} · ${T.day(x.date)}${x.window ? ', ' + x.window : ''}`,
          acts: `<button class="btn btn--s" type="button" data-crew="${esc(x.id)}">Назначить</button>` })),
      ];
      const upJobs = up.jobs.filter((j) => j.status !== 'cancelled').slice(0, 8);
      const newLeads = nl.leads.slice(0, 6);
      return `${T.head(T.dayLong(T.S.today), 'Сегодня', `<span class="live"><i></i>обновляется само · ${T.time(new Date().toISOString())}</span>`)}
      <div class="kpis">${kpi.map(([t, v, s, h, hot], i) => `<a class="kpi ${hot ? 'kpi--warn' : ''}" href="${h}" style="--i:${i}"><span>${t}</span><b data-drum>${esc(String(v))}</b><small>${esc(s)}</small></a>`).join('')}</div>
      <div class="cols cols--today">
        <section class="card"><div class="card__h"><h2>Переезды сегодня</h2><a href="#/schedule" class="lnk">Расписание</a></div>
          ${d.jobs.length ? `<div class="crews">${d.jobs.map(jobCard).join('')}</div>` : T.empty('Сегодня переездов нет. Ближайшие — справа внизу и в расписании.', 'schedule')}</section>
        <section class="card"><div class="card__h"><h2>Требует внимания</h2>${alerts.length ? `<span class="cnt">${alerts.length}</span>` : '<span class="cnt cnt--ok">0</span>'}</div>
          ${alerts.length ? `<ul class="alerts">${alerts.map((a, i) => `<li class="al al--${a.kind}" style="--i:${i}"><span class="al__ic">${ico(a.icon)}</span><div><b>${esc(a.t)}</b><p>${esc(a.d)}</p></div><div class="acts">${a.acts}</div></li>`).join('')}</ul>`
            : T.empty('Всё спокойно: нет происшествий, у всех заказов на неделю есть бригада.', 'check', 'empty--s')}</section>
      </div>
      <div class="cols">
        <section class="card"><div class="card__h"><h2>Ближайшие 7 дней</h2><a href="#/jobs" class="lnk">Все заказы</a></div>
          ${upJobs.length ? `<ul class="next">${upJobs.map((j) => { const n = j.crew ? j.crew.split(',').length : 0; return `<li data-go="#/job/${encodeURIComponent(j.id)}" tabindex="0"><span class="next__d"><b>${j.date ? T.dnum(j.date) : '—'}</b>${j.date ? T.wd(j.date) : ''}</span><div><p><span class="mono">${esc(j.id)}</span> · ${esc(j.client || '')}</p><small>${esc(j.window || 'время не задано')} · ${esc(T.level(j.level))} · ${n ? `${n} чел.` : '<span class="warn-t">без бригады</span>'}</small></div><b class="next__p">${T.zl(Number(j.price) + Number(j.extras_total || 0))}${j.status === 'booked' ? '<small class="warn-t">без задатка</small>' : ''}</b></li>`; }).join('')}</ul>`
            : T.empty('На неделю вперёд заказов нет.', 'jobs', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Новые заявки</h2><a href="#/leads" class="lnk">Все заявки</a></div>
          ${newLeads.length ? `<ul class="next">${newLeads.map((l) => `<li data-go="#/lead/${encodeURIComponent(l.id)}" tabindex="0"><span class="next__d"><b>${T.dnum(T.ymd(new Date(l.created_at)))}</b>${T.wd(T.ymd(new Date(l.created_at)))}</span><div><p>${esc(l.name || T.phone(l.phone) || l.id)}</p><small><span class="src src--${esc(l.source)}">${esc(T.SRC[l.source] || l.source)}</span> · ${T.ago(l.created_at)}${l.wish_date ? ` · переезд ${T.dm(l.wish_date)}` : ''}</small></div><b class="next__p">${l.estimate ? '≈ ' + T.zl(l.estimate) : ''}</b></li>`).join('')}</ul>`
            : T.empty('Новых заявок нет — все разобраны.', 'leads', 'empty--s')}</section>
      </div>`;
    },
    after() {
      T.$$('[data-resolve]').forEach((b) => b.addEventListener('click', () => T.resolveIncident(b.dataset.resolve)));
      T.$$('[data-crew]').forEach((b) => b.addEventListener('click', () => T.crewModal(b.dataset.crew)));
    },
  });

  /** происшествие решено: как решили — в журнал */
  T.resolveIncident = (id) => T.formModal({
    title: 'Происшествие решено',
    sub: 'Коротко: как решили с клиентом. Это останется в заказе.',
    body: '<label class="fld"><span>Как решили</span><textarea name="resolution" rows="3" placeholder="Например: заменили фасад, клиент доволен"></textarea></label>',
    submit: 'Отметить решённым',
    onSubmit: async (d) => { await T.api('PATCH', `crm/incidents/${encodeURIComponent(id)}`, { resolution: d.resolution, resolved: true }); T.toast('Происшествие закрыто'); T.refresh(); },
  });
})();
