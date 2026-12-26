/*
 * Пульт MELBUS — «Клиенты»: список с поиском (#/clients, crm/clients?q=) и карточка клиента с историей заявок и заказов (#/client/<id>),
 * правка (имя, телефон, e-mail, язык, заметка), «Забыть клиента» (RODO) — только владелец, с объяснением, что сотрётся и что останется.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  let q = '', list = [], client = null;
  const gone = (c) => !!c.forgotten_at;

  const table = () => (list.length ? `<div class="card card--flush">${T.tbl([['Клиент'], ['Телефон'], ['Язык'], ['Заявок', 'r'], ['Заказов', 'r'], ['Сумма', 'r'], ['Последний переезд']], list.map((c) => ({ a: `data-go="#/client/${enc(c.id)}" tabindex="0" class="${gone(c) ? 'is-dim' : ''}"`, c: [
    `${esc(c.name || 'Без имени')}${gone(c) ? ' <span class="st st--mute">данные удалены</span>' : ''}`, c.phone ? esc(T.phone(c.phone)) : '—', esc(T.LANGS[c.lang] || c.lang || '—'), String(c.leads || 0),
    `${c.jobs || 0}${Number(c.jobs_done) ? ` <small class="muted">выполнено ${c.jobs_done}</small>` : ''}`, Number(c.sum) ? `<b>${T.zl(c.sum)}</b>` : '—', c.last_date ? esc(T.day(c.last_date, false)) : '—'] })))}</div>`
    : T.empty(q ? 'Никого не нашли. Проверьте имя или телефон — или создайте заявку кнопкой «Заявка» вверху.' : 'Клиентов пока нет. Они появятся сами с первой заявкой — с сайта или добавленной вручную.', 'clients'));

  T.page('clients', {
    title: 'Клиенты',
    async render() {
      list = (await T.api('GET', `crm/clients${q ? `?q=${enc(q)}` : ''}`)).clients;
      const again = list.filter((c) => Number(c.jobs) > 1).length;
      return `${T.head(list.length ? `${list.length} ${T.plural(list.length, 'клиент', 'клиента', 'клиентов')}${again ? ` · ${again} ${T.plural(again, 'вернулся', 'вернулись', 'вернулись')} повторно` : ''}` : 'Все, кто оставлял заявку', 'Клиенты')}
      <div class="tools"><label class="sf">${ico('search')}<input data-cq type="search" placeholder="Имя, телефон или e-mail" value="${esc(q)}" aria-label="Найти клиента"></label></div>
      <div id="cl">${table()}</div>`;
    },
    after() {
      let t = null, my = 0;
      T.$('[data-cq]').addEventListener('input', (e) => {
        q = e.target.value.trim(); clearTimeout(t);
        t = setTimeout(async () => { const n = ++my; try { const r = await T.api('GET', `crm/clients${q ? `?q=${enc(q)}` : ''}`); if (n === my) { list = r.clients; T.$('#cl').innerHTML = table(); } } catch (e2) { T.fail(e2); } }, 250);
      });
    },
  });

  function edit(c) {
    T.formModal({
      title: 'Клиент', cols: 'form--2',
      body: `<label class="fld"><span>Имя</span><input name="name" maxlength="80" value="${esc(c.name || '')}"></label>
        <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" value="${esc(T.phone(c.phone) || '')}"></label>
        <label class="fld"><span>E-mail</span><input name="email" type="email" maxlength="120" value="${esc(c.email || '')}"></label>
        <label class="fld"><span>Язык сообщений</span><select name="lang">${Object.entries(T.LANGS).map(([k, v]) => `<option value="${k}" ${k === c.lang ? 'selected' : ''}>${v}</option>`).join('')}</select><small>На этом языке — оферта, кабинет и сообщения.</small></label>`,
      onSubmit: async (d) => { await T.api('PATCH', `crm/clients/${enc(c.id)}`, d); T.toast('Клиент сохранён'); T.refresh(); },
    });
  }

  function forget(c) {
    T.formModal({
      title: `Забыть клиента ${esc(c.name || '')}?`, danger: true, submit: 'Стереть данные навсегда',
      sub: 'Так делают, когда клиент просит удалить его данные (RODO). Вернуть их будет нельзя.',
      body: `<div><b>Сотрётся</b><ul class="ul"><li>имя, телефон, e-mail, NIP и все заметки о клиенте;</li><li>точные адреса, заметки о подъезде и домофоне;</li><li>все фото его заказов и видео заявок;</li><li>подписи, тексты его сообщений и рекламаций, привязка Telegram.</li></ul></div>
        <div><b>Останется</b><ul class="ul"><li>заказы без имени — «Клиент удалён»;</li><li>районы, список вещей, суммы и оплаты — они нужны для учёта.</li></ul></div>
        <label class="chk"><input type="checkbox" name="sure">Я понимаю, что данные не вернуть</label>`,
      onSubmit: async (d) => {
        if (!d.sure) T.bad('Поставьте галочку — это защита от случайного нажатия.');
        const r = await T.api('POST', `crm/clients/${enc(c.id)}/forget`, {});
        T.toast(`Данные клиента стёрты. Удалено фото: ${r.photos || 0}, видео: ${r.videos || 0}`);
        location.hash = '#/clients';
      },
    });
  }

  T.page('client', {
    title: () => (client ? `${client.name || 'Клиент'} — клиент` : 'Клиент'),
    async render([id]) {
      client = (await T.api('GET', `crm/clients/${enc(id)}`)).client;
      const c = client, jobs = c.jobs_list || [], leads = c.leads_list || [], dead = gone(c);
      const ref = jobs[0] ? { job: jobs[0].id } : leads[0] ? { lead: leads[0].id } : null;
      return `<div class="jh">
        <div class="jh__top"><a href="#/clients" class="back">${ico('back')}Клиенты</a><div class="jh__st">${dead ? '<span class="st st--mute">данные удалены</span>' : T.lang(c.lang)}${Number(c.jobs) > 1 ? '<span class="st st--ok">постоянный клиент</span>' : ''}</div></div>
        <div class="jh__main"><div><p class="jh__id">Клиент с ${esc(T.dmy(T.ymd(new Date(c.created_at))))}</p><h1 class="tl">${esc(c.name || 'Без имени')}</h1>
          <p class="jh__when">${c.phone ? `<a class="lnk" href="${T.tel(c.phone)}">${esc(T.phone(c.phone))}</a>` : 'телефона нет'}${c.email ? ` · <a class="lnk" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${c.nip ? ` · NIP ${esc(c.nip)}` : ''}${dead ? '' : ` · ${esc(T.LANGS[c.lang] || c.lang || '')}`}</p></div>
          <div class="jh__price"><small>Выполненные заказы</small><b>${T.zl(c.sum)}</b><span>${c.jobs_done || 0} из ${c.jobs || 0} ${T.plural(c.jobs || 0, 'заказа', 'заказов', 'заказов')}</span></div></div>
        ${dead ? '' : `<div class="jh__act">${ref ? T.contactBtns(c.phone, ref) : c.phone ? `<a class="btn" href="${T.tel(c.phone)}">${ico('phone')}Позвонить</a>` : ''}<button class="btn" type="button" data-edit>${ico('edit')}Изменить</button></div>`}
      </div>
      <div class="cols cols--job"><div class="stack">
        <section class="card"><div class="card__h"><h2>Заказы</h2><span class="cnt ${jobs.length ? '' : 'cnt--ok'}">${jobs.length}</span></div>
          ${jobs.length ? `<ul class="next">${jobs.map((j) => `<li data-go="#/job/${enc(j.id)}" tabindex="0"><span class="next__d"><b>${j.date ? T.dnum(j.date) : '—'}</b>${j.date ? T.wd(j.date) : ''}</span><div><p><span class="mono">${esc(j.id)}</span> · ${esc(T.level(j.level))}${j.rating ? ` · ★ ${j.rating}` : ''}</p><small>${j.date ? esc(T.dmy(j.date)) : 'без даты'}${j.addr_from ? ` · ${esc(j.addr_from)} → ${esc(j.addr_to || '')}` : ''}</small></div><b class="next__p">${T.zl(Number(j.price) + Number(j.extras_total || 0))}<small>${esc((T.JOB_ST[j.status] || [j.status])[0])}</small></b></li>`).join('')}</ul>`
            : T.empty('Заказов ещё не было. Когда клиент примет оферту, заказ появится здесь.', 'jobs', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Заявки</h2><span class="cnt ${leads.length ? '' : 'cnt--ok'}">${leads.length}</span></div>
          ${leads.length ? `<ul class="next">${leads.map((l) => `<li data-go="#/lead/${enc(l.id)}" tabindex="0"><span class="next__d"><b>${T.dnum(T.ymd(new Date(l.created_at)))}</b>${T.wd(T.ymd(new Date(l.created_at)))}</span><div><p>${esc(T.leadSt(l.status))}${l.lost_reason ? ` — ${esc(T.lostReason(l.lost_reason))}` : ''}</p><small><span class="src src--${esc(l.source)}">${esc(T.SRC[l.source] || l.source)}</span>${l.route ? ` · ${esc(l.route)}` : ''}${l.wish_date ? ` · переезд ${esc(T.dm(l.wish_date))}` : ''}</small></div><b class="next__p">${l.estimate ? '≈ ' + T.zl(l.estimate) : ''}</b></li>`).join('')}</ul>`
            : T.empty('Заявок нет.', 'leads', 'empty--s')}</section>
      </div><div class="stack">
        ${dead ? `<section class="card">${T.empty(`Данные этого клиента стёрты ${esc(T.dmy(T.ymd(new Date(c.forgotten_at))))} по его просьбе. Заказы и суммы оставлены для учёта.`, 'shield', 'empty--s')}</section>`
          : `<section class="card note-ed"><div class="card__h"><h2>Заметка о клиенте</h2></div><form data-note><textarea name="note" maxlength="2000" aria-label="Заметка о клиенте" placeholder="Что стоит помнить: как удобнее связаться, что было в прошлый раз">${esc(c.note || '')}</textarea><footer><button class="btn" type="submit">Сохранить заметку</button></footer></form></section>
          ${T.isOwner() ? `<section class="danger"><h2>Забыть клиента (RODO)</h2><p class="muted">Если клиент попросил удалить его данные. Имя, телефон, адреса, фото и переписка сотрутся; заказы и суммы останутся для учёта.</p><button class="btn btn--bad" type="button" data-forget>${ico('trash')}Забыть клиента…</button></section>` : ''}`}
      </div></div>`;
    },
    after() {
      const c = client; if (!c) return;
      T.$('[data-edit]')?.addEventListener('click', () => edit(c));
      T.$('[data-forget]')?.addEventListener('click', () => forget(c));
      T.$('[data-note]')?.addEventListener('submit', async (e) => { e.preventDefault(); await T.act(T.$('button', e.target), () => T.api('PATCH', `crm/clients/${enc(c.id)}`, { note: e.target.note.value }), 'Заметка сохранена'); });
    },
  });
})();
