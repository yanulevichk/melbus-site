/*
 * Пульт MELBUS — «Рекламации» (#/incidents): всё, что пошло не так — от бригады (происшествие в приложении), от клиента (рекламация
 * из кабинета) и внесённое в офисе. Статус: новая → в работе → решена; внутренняя заметка «чем закончилось», компенсация и ответ клиенту
 * (его клиент видит в своём кабинете). T.openIncident(id) открывает карточку с любой страницы.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  let st = 'open', list = [];
  const media = (id, thumb) => `/api/os/media/${enc(id)}${thumb ? '?thumb=1' : ''}`;
  const SEV = { 1: 'мелочь', 2: 'заметно', 3: 'серьёзно' };
  const FILTERS = [['open', 'Открытые'], ['new', 'Новые'], ['work', 'В работе'], ['done', 'Решённые'], ['all', 'Все']];
  const from = (x) => `${T.INC_SRC[x.source] || 'Бригада'}${x.reported_by_name ? `: ${x.reported_by_name}` : x.source === 'client' && x.client ? `: ${x.client}` : ''}`;

  function card(x, done) {
    const photos = x.photos || [];
    const inn = T.formModal({
      title: `${esc(T.incident(x.kind))}${x.severity >= 3 ? ' · серьёзно' : ''}`, wide: true, cols: 'form--2', submit: 'Сохранить',
      sub: `${esc(from(x))} · ${esc(T.dt(x.reported_at))} · заказ <a class="lnk mono" href="#/job/${enc(x.job_id)}">${esc(x.job_id)}</a>${x.client ? ` · ${esc(x.client)}` : ''}${x.phone ? ` · <a class="lnk" href="${T.tel(x.phone)}">${esc(T.phone(x.phone))}</a>` : ''}`,
      body: `<div class="wide quote">${esc(x.text || 'Без описания')}<small>${x.source === 'client' ? 'Так написал клиент' : x.source === 'crew' ? 'Сообщение бригады' : 'Записано в офисе'}${x.box_code ? ` · коробка ${esc(x.box_code)}` : ''}</small></div>
        ${photos.length ? `<div class="wide thumbs">${photos.map((p, i) => `<button class="thumb" type="button" data-iph="${i}" aria-label="Открыть фото ${i + 1}"><img src="${media(p, true)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${media(p)}'"></button>`).join('')}</div>` : ''}
        <div class="wide seg" role="group" aria-label="Статус">${Object.entries(T.INC_ST).map(([k, [t]]) => `<button type="button" data-ist="${k}" class="${k === x.status ? 'on' : ''}" aria-pressed="${k === x.status}">${t}</button>`).join('')}</div><input type="hidden" name="status" value="${esc(x.status)}">
        <label class="fld"><span>Что случилось</span><select name="kind">${(T.S.meta?.incidents || []).map((k) => `<option value="${esc(k.id)}" ${k.id === x.kind ? 'selected' : ''}>${esc(MOS.t(k.t, 'ru'))}</option>`).join('')}</select></label>
        <label class="fld"><span>Насколько серьёзно</span><select name="severity">${[1, 2, 3].map((n) => `<option value="${n}" ${n === Number(x.severity) ? 'selected' : ''}>${SEV[n]}</option>`).join('')}</select></label>
        <label class="fld wide"><span>Ответ клиенту</span><textarea name="client_text" rows="3" maxlength="1000" placeholder="Клиент увидит этот текст в своём кабинете. Пишите на его языке.">${esc(x.client_text || '')}</textarea><small>Виден клиенту рядом с его рекламацией. Пусто — клиент видит только статус.</small></label>
        <label class="fld wide"><span>Чем закончилось (только для нас)</span><textarea name="resolution" rows="2" maxlength="1000" placeholder="Например: заменили фасад за свой счёт, клиент доволен">${esc(x.resolution || '')}</textarea></label>
        <label class="fld fld--zl"><span>Компенсация клиенту</span><input name="amount" inputmode="decimal" value="${T.zlInput(x.amount || '')}" placeholder="0"></label>`,
      onSubmit: async (d) => {
        const amount = T.parseZl(d.amount);
        if (Number.isNaN(amount)) T.bad('Компенсация — сумма цифрами, например 150.');
        if (d.status === 'done' && !d.resolution && !d.client_text) T.bad('Напишите, чем закончилось, — или ответ клиенту. Иначе потом не вспомнить.');
        await T.api('PATCH', `crm/incidents/${enc(x.id)}`, { status: d.status, kind: d.kind, severity: Number(d.severity), client_text: d.client_text, resolution: d.resolution, amount: amount || 0 });
        T.toast(d.status === 'done' ? 'Рекламация решена' : 'Сохранено'); T.counts(); (done || T.refresh)();
      },
    });
    T.$$('[data-ist]', inn).forEach((b) => b.addEventListener('click', () => { T.$('[name=status]', inn).value = b.dataset.ist; T.$$('[data-ist]', inn).forEach((y) => { y.classList.toggle('on', y === b); y.setAttribute('aria-pressed', y === b); }); }));
    T.$$('[data-iph]', inn).forEach((b) => b.addEventListener('click', () => T.lightbox(photos.map((p, i) => ({ src: media(p), cap: `Фото ${i + 1} к рекламации`, meta: x.job_id })), +b.dataset.iph)));
  }
  /** карточка рекламации по id — с «Сегодня» и из заказа */
  T.openIncident = async (id, done) => {
    try { const x = (await T.api('GET', 'crm/incidents')).incidents.find((i) => i.id === id); if (x) card(x, done); else T.toast('Запись не найдена — возможно, её уже закрыли', { bad: true }); }
    catch (e) { T.fail(e); }
  };

  function add(job) {
    T.formModal({
      title: 'Новая рекламация', cols: 'form--2', submit: 'Добавить', sub: 'Клиент позвонил с претензией или вы заметили проблему сами.',
      body: `<label class="fld"><span>Номер заказа</span><input name="job" maxlength="20" required value="${esc(job || '')}" placeholder="MB-2612-001" autocomplete="off"></label>
        <label class="fld"><span>Кто сообщил</span><select name="source"><option value="client">Клиент — по телефону или в переписке</option><option value="office">Заметили сами</option></select></label>
        <label class="fld"><span>Что случилось</span><select name="kind">${(T.S.meta?.incidents || []).map((k) => `<option value="${esc(k.id)}">${esc(MOS.t(k.t, 'ru'))}</option>`).join('')}</select></label>
        <label class="fld"><span>Насколько серьёзно</span><select name="severity">${[1, 2, 3].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${SEV[n]}</option>`).join('')}</select></label>
        <label class="fld wide"><span>Описание</span><textarea name="text" rows="3" maxlength="1000" required placeholder="Что именно произошло, со слов клиента"></textarea></label>`,
      onSubmit: async (d) => {
        if (!d.job) T.bad('Укажите номер заказа.');
        if ((d.text || '').length < 5) T.bad('Опишите, что случилось, — хотя бы пару слов.');
        await T.api('POST', 'crm/incidents', { job: d.job.toUpperCase(), text: d.text, kind: d.kind, severity: Number(d.severity), source: d.source });
        T.toast('Рекламация добавлена'); T.counts();
        if (T.cur()?.page === 'incidents') { st = 'open'; T.refresh(); } else T.refresh();
      },
    });
  }
  T.addIncident = add;

  T.page('incidents', {
    title: 'Рекламации',
    live: 90000,
    async render() {
      const all = (await T.api('GET', 'crm/incidents')).incidents;
      const n = (k) => (k === 'all' ? all.length : k === 'open' ? all.filter((x) => x.status !== 'done').length : all.filter((x) => x.status === k).length);
      list = all.filter((x) => (st === 'all' ? true : st === 'open' ? x.status !== 'done' : x.status === st));
      return `${T.head('Происшествия и претензии клиентов', 'Рекламации', `<button class="btn btn--tape" type="button" data-add>${ico('plus')}Добавить</button>`)}
      <div class="tools"><div class="chips">${FILTERS.map(([k, t]) => `<button class="chip ${k === st ? 'on' : ''}" type="button" data-st="${k}">${t} <em>${n(k)}</em></button>`).join('')}</div></div>
      ${list.length ? `<div class="inc-list">${list.map((x) => `<article class="inc-c inc-c--${esc(x.status)}" data-inc="${esc(x.id)}" tabindex="0" role="button">
          <header><b>${esc(T.incident(x.kind))}${x.severity >= 3 ? ' · серьёзно' : ''}</b><span class="tags">${T.incSt(x.status)}${(x.photos || []).length ? `<span class="st st--mute">${ico('cam', 'i--in')} ${x.photos.length}</span>` : ''}${Number(x.amount) ? `<span class="st st--warn">компенсация ${T.zl(x.amount)}</span>` : ''}</span></header>
          <p>${esc(x.text || 'Без описания')}</p>
          ${x.client_text ? `<small>Ответ клиенту: ${esc(x.client_text)}</small>` : x.source === 'client' && x.status !== 'done' ? '<small class="warn-t">Клиент ждёт ответа</small>' : ''}
          <small>${esc(from(x))} · ${esc(T.dt(x.reported_at))} · <span class="mono">${esc(x.job_id)}</span>${x.client && x.source !== 'client' ? ` · ${esc(x.client)}` : ''}${x.resolved_at ? ` · решена ${esc(T.dt(x.resolved_at))}` : ''}</small></article>`).join('')}</div>`
        : T.empty(all.length ? 'В этом списке пусто. Посмотрите другие — кнопки выше.' : 'Рекламаций нет. Если клиент пожалуется или бригада сообщит о происшествии, запись появится здесь и на «Сегодня».', 'check')}`;
    },
    after() {
      T.$('[data-add]')?.addEventListener('click', () => add());
      T.$$('[data-st]').forEach((b) => b.addEventListener('click', () => { st = b.dataset.st; T.refresh(); }));
      const open = (el) => card(list.find((x) => x.id === el.dataset.inc));
      T.$$('[data-inc]').forEach((el) => { el.addEventListener('click', () => open(el)); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(el); }); });
    },
  });
})();
