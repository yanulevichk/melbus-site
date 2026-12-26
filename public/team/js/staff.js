/* Пульт MELBUS — сотрудники (часы за месяц, заказы, согласие на фиксацию времени, PIN бригады; этап 2: просьбы о выходных, выходные и отпуска,
 * «день не закрыт» → «Закрыть день», Telegram подключён или нет, ставка — только владельцу) и бусы (техосмотр, страховка OC, одометр, сервис). */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const isCrew = (r) => T.CREW_ROLES.includes(r);
  let staff = [], offAll = [], per = 'month', rate0 = 4000;

  /** PIN показываем один раз — крупно, с напоминанием, что больше его не увидеть */
  function showPin(name, pin, phone) {
    const inn = T.modal(`<h3>PIN для ${esc(name)}</h3>
      <div class="pin"><b>${esc(pin)}</b><small>Вход в приложение бригады: телефон ${esc(T.phone(phone))} + этот PIN</small></div>
      <p class="warn-t">Запишите или передайте сотруднику сейчас. Больше этот PIN показан не будет — потом можно только выдать новый.</p>
      <div class="facts"><button class="btn" type="button" data-copy="${esc(pin)}" data-copy-msg="PIN скопирован">${ico('copy')}Скопировать</button>${phone ? `<a class="btn" target="_blank" rel="noopener" href="${esc(T.wa(phone, `MELBUS: приложение бригады ${location.origin}/app/ — вход: ваш телефон и PIN ${pin}`))}">${ico('chat')}Отправить в WhatsApp</a>` : ''}<button class="btn btn--tape" type="button" data-done>Записал(а)</button></div>`, { focus: false });
    T.$('[data-done]', inn).onclick = T.closeModal;
  }

  const roleOpts = (cur) => (T.S.meta?.roles || []).filter((r) => r.id !== 'owner' || T.S.me?.role === 'owner').map((r) => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(MOS.t(r.t, 'ru'))}</option>`).join('');
  const langOpts = (cur) => Object.entries(T.LANGS).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${v}</option>`).join('');

  function addStaff() {
    const inn = T.formModal({
      title: 'Новый сотрудник', cols: 'form--2',
      sub: 'Бригаде PIN выдаётся сам и показывается один раз. Менеджеру задайте пароль для входа в Пульт.',
      body: `<label class="fld"><span>Имя и фамилия</span><input name="name" maxlength="60" required autocomplete="off"></label>
        <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" placeholder="+48 600 000 000" required></label>
        <label class="fld"><span>Роль</span><select name="role">${roleOpts('mover')}</select></label>
        <label class="fld"><span>Язык приложения</span><select name="lang">${langOpts('uk')}</select></label>
        ${T.isOwner() ? `<label class="fld fld--zl"><span>Ставка за час</span><input name="cost" inputmode="decimal" placeholder="${T.zlInput(rate0)}"><small>Сколько час работы стоит фирме, с налогами. Пусто — общая ставка из «Настроек».</small></label>` : ''}
        <label class="fld" data-pass hidden><span>Пароль для Пульта</span><input name="secret" type="password" autocomplete="new-password" minlength="8"><small>Не короче 8 знаков. Сообщите его лично.</small></label>`,
      submit: 'Добавить',
      onSubmit: async (d) => {
        const cost = T.parseZl(d.cost);
        if (!d.name) T.bad('Укажите имя.');
        if (!d.phone) T.bad('Укажите телефон.');
        if (Number.isNaN(cost)) T.bad('Ставка — цифрами, например 40.');
        if (!isCrew(d.role) && (d.secret || '').length < 8) T.bad('Для входа в Пульт нужен пароль не короче 8 знаков.');
        const r = await T.api('POST', 'crm/staff', { name: d.name, phone: d.phone, role: d.role, lang: d.lang, ...(cost != null ? { cost_hour: cost } : {}), ...(isCrew(d.role) ? {} : { secret: d.secret }) });
        T.S.dirAt = 0;
        T.closeModal();
        if (r.pin) showPin(d.name, r.pin, d.phone); else T.toast(`${esc(d.name)} добавлен(а)`);
        T.refresh();
        return false;
      },
    });
    const role = T.$('[name=role]', inn), pass = T.$('[data-pass]', inn);
    role.addEventListener('change', () => { pass.hidden = isCrew(role.value); });
  }

  function editStaff(s) {
    T.formModal({
      title: s.name, cols: 'form--2',
      body: `<label class="fld"><span>Имя и фамилия</span><input name="name" maxlength="60" value="${esc(s.name)}" required></label>
        <label class="fld"><span>Телефон</span><input name="phone" type="tel" value="${esc(T.phone(s.phone))}" required></label>
        <label class="fld"><span>Роль</span><select name="role" ${s.role === 'owner' && T.S.me?.role !== 'owner' ? 'disabled' : ''}>${roleOpts(s.role)}</select></label>
        <label class="fld"><span>Язык приложения</span><select name="lang">${langOpts(s.lang)}</select></label>
        ${T.has(s, 'cost_hour') ? `<label class="fld fld--zl"><span>Ставка за час</span><input name="cost" inputmode="decimal" value="${T.zlInput(s.cost_hour)}"><small>Сколько час работы стоит фирме, с налогами.</small></label>` : ''}`,
      onSubmit: async (d) => {
        const b = {};
        if (d.name !== s.name) b.name = d.name;
        if (d.phone.replace(/\s/g, '') !== String(s.phone || '').replace(/\s/g, '')) b.phone = d.phone;
        if (d.role && d.role !== s.role) b.role = d.role;
        if (d.lang !== s.lang) b.lang = d.lang;
        const cost = T.has(s, 'cost_hour') ? T.parseZl(d.cost) : null;
        if (Number.isNaN(cost)) T.bad('Ставка — цифрами, например 40.');
        if (cost != null && cost !== Number(s.cost_hour)) b.cost_hour = cost;
        if (!Object.keys(b).length) return;
        await T.api('PATCH', `crm/staff/${enc(s.id)}`, b);
        T.S.dirAt = 0; T.toast('Сохранено'); T.refresh();
      },
    });
  }

  async function newSecret(s) {
    if (isCrew(s.role)) {
      if (!(await T.confirm({ title: `Новый PIN для ${esc(s.name)}?`, text: 'Старый PIN перестанет работать, приложение на его телефоне попросит войти заново.', ok: 'Выдать новый PIN' }))) return;
      try { const r = await T.api('POST', `crm/staff/${enc(s.id)}/secret`, {}); if (r.pin) showPin(s.name, r.pin, s.phone); T.refresh(); } catch (e) { T.fail(e); }
      return;
    }
    T.formModal({
      title: `Новый пароль — ${esc(s.name)}`, sub: s.id === T.S.me?.id ? 'Ваш новый пароль для входа в Пульт.' : 'Все входы сотрудника закроются; войдёт с новым паролем.',
      body: '<label class="fld"><span>Пароль</span><input name="secret" type="password" autocomplete="new-password" minlength="8" required><small>Не короче 8 знаков.</small></label>',
      submit: 'Сохранить пароль',
      onSubmit: async (d) => { if ((d.secret || '').length < 8) T.bad('Пароль — не короче 8 знаков.'); await T.api('POST', `crm/staff/${enc(s.id)}/secret`, { secret: d.secret }); T.toast('Пароль изменён'); },
    });
  }

  /* ---------- выходные и отпуска, незакрытый день ---------- */
  /** согласовать или отказать: сотруднику уйдёт сообщение в Telegram, если он его подключил */
  T.offDecide = async (id, status, btn, done) => { if (await T.act(btn, () => T.api('PATCH', `crm/off/${enc(id)}`, { status }), status === 'ok' ? 'Согласовано — сотрудник получит сообщение' : status === 'no' ? 'Отказано — сотрудник получит сообщение' : 'Сохранено')) (done || T.refresh)(); };
  T.offModal = (s) => T.formModal({
    title: `Выходной или отпуск — ${esc(s.name)}`, cols: 'form--2', sub: 'В эти дни расписание предупредит, если поставить сотрудника на заказ.',
    body: `<label class="fld"><span>С какого дня</span><input name="from" type="date" required value="${esc(T.S.today)}"></label>
      <label class="fld"><span>По какой день</span><input name="to" type="date" value="${esc(T.S.today)}"><small>Один день — та же дата.</small></label>
      <label class="fld"><span>Что это</span><select name="kind">${(T.S.meta?.off_kinds || []).map((k) => `<option value="${esc(k.id)}">${esc(MOS.t(k.t, 'ru'))}</option>`).join('')}</select></label>
      <label class="fld"><span>Заметка</span><input name="note" maxlength="200" placeholder="необязательно"></label>`,
    submit: 'Записать',
    onSubmit: async (d) => {
      if (!d.from) T.bad('Выберите первый день.');
      if (d.to && d.to < d.from) T.bad('Последний день раньше первого.');
      await T.api('POST', `crm/staff/${enc(s.id)}/off`, { from: d.from, to: d.to || d.from, kind: d.kind, note: d.note });
      T.toast(`${esc(s.name)}: ${esc(T.offKind(d.kind).toLowerCase())} ${esc(T.span(d.from, d.to || d.from))}`); T.refresh();
    },
  });
  /** закрыть забытый день: время конца — не позже 16 часов от начала и не в будущем */
  T.closeDay = (s, done) => {
    const since = s.open_since || s.since, max = Math.min(Date.now(), Date.parse(since) + 16 * 3.6e6), def = Math.min(Date.now(), Date.parse(since) + 9 * 3.6e6);
    T.formModal({
      title: `Закрыть день — ${esc(s.name)}`, sub: `День начат ${esc(T.dt(since))} и не закончен: сотрудник забыл нажать «Закончил день». Часы пока считаются с запасом.`,
      body: `<label class="fld"><span>Когда он закончил работу</span><input name="at" type="datetime-local" required value="${esc(T.toLocalInput(new Date(def).toISOString()))}" min="${esc(T.toLocalInput(since))}" max="${esc(T.toLocalInput(new Date(max).toISOString()))}"><small>Время по Варшаве. Не позже ${esc(T.dt(new Date(max).toISOString()))}.</small></label>`,
      submit: 'Закрыть день',
      onSubmit: async (d) => {
        const at = T.fromLocalInput(d.at);
        if (!at) T.bad('Укажите дату и время.');
        await T.api('POST', `crm/staff/${enc(s.staff_id || s.id)}/day_end`, { at });
        T.toast(`День закрыт: ${esc(s.name)} закончил в ${esc(T.time(at))}`); (done || T.refresh)();
      },
    });
  };

  const offLine = (o) => `${esc(T.offKind(o.kind).toLowerCase())} ${esc(T.span(o.from_date, o.to_date))}${o.status === 'asked' ? ' — просит' : ''}`;
  function card(s, i) {
    const crew = isCrew(s.role), mon = s.monitoring_ok ? T.dmy(T.ymd(new Date(s.monitoring_ok))) : null;
    const offs = (s.off || []).filter((o) => o.status !== 'no');
    return `<article class="sf-c ${s.active ? '' : 'is-off'}" style="--i:${Math.min(i, 12)}"><header>${T.ava(s.name, 'ava--l')}<div><b>${esc(s.name)}</b><small>${esc(T.role(s.role))} · ${esc(T.LANGS[s.lang] || s.lang)}</small></div>${s.active ? (s.id === T.S.me?.id ? '<span class="st st--live">это вы</span>' : '') : '<span class="st st--mute">отключён</span>'}</header>
      <div class="sf-c__h"><span><b>${T.hours(s.hours)}</b> ${per === 'month' ? 'в этом месяце' : 'в прошлом месяце'}</span><span><b>${s.jobs}</b> ${T.plural(s.jobs, 'заказ', 'заказа', 'заказов')}</span></div>
      <div class="bar"><i style="--p:${Math.min(1, (Number(s.hours) || 0) / 168).toFixed(3)}"></i></div>
      ${s.day_open ? `<p class="banner banner--warn" style="margin:0;padding:8px 10px;font-size:13px">${ico('clock')}<span style="flex:1;min-width:0">День не закрыт: начат ${esc(T.dt(s.open_since))}</span><button class="btn btn--s" type="button" data-day="${esc(s.id)}">Закрыть день</button></p>` : Number(s.open_days) ? `<p class="sf-c__m warn-t">Незакрытых дней за период: ${s.open_days} — часы посчитаны с запасом</p>` : ''}
      ${offs.length ? `<p class="tags">${offs.map((o) => `<span class="st st--${o.status === 'asked' ? 'warn' : 'mute'}">${offLine(o)}</span>`).join('')}</p>` : ''}
      <p class="sf-c__m">${crew ? (mon ? `${ico('shield', 'i--in')} Уведомление о фиксации времени подписано ${esc(mon)}` : `${ico('alert', 'i--in')} Уведомление ещё не подписано — при первом входе в приложение`) : 'Вход в Пульт по паролю'}${T.has(s, 'cost_hour') ? ` · час ${T.zl(s.cost_hour)}` : ''}${s.has_secret ? '' : ' · <span class="warn-t">нет PIN или пароля</span>'}</p>
      <p class="sf-c__m">${ico('tg', 'i--in')} ${s.tg ? 'Telegram подключён — сообщения о заказах приходят сами' : crew ? 'Telegram не подключён — подключает сам в приложении' : 'Telegram не подключён'}</p>
      <footer><a href="${T.tel(s.phone)}" class="lnk">${esc(T.phone(s.phone))}</a><div class="acts">
        ${crew && s.active ? `<button class="btn btn--s" type="button" data-off="${esc(s.id)}">${ico('cal')}Выходной</button>` : ''}
        <button class="btn btn--s" type="button" data-ed="${esc(s.id)}">${ico('edit')}Изменить</button>
        <button class="btn btn--s" type="button" data-smore="${esc(s.id)}" aria-label="Ещё: ${crew ? 'новый PIN' : 'пароль'}, отключить">${ico('dots')}</button></div></footer></article>`;
  }

  T.page('staff', {
    title: 'Сотрудники',
    async render() {
      const t = T.S.today || T.ymd();
      const from = per === 'month' ? T.monthStart(t) : T.monthStart(T.addDays(T.monthStart(t), -1));
      const to = per === 'month' ? t : T.monthEnd(from);
      const [st, of, set] = await Promise.all([T.api('GET', `crm/staff?from=${from}&to=${to}`), T.api('GET', `crm/off?from=${T.addDays(t, -14)}`).catch(() => ({ off: [] })), T.isOwner() ? T.api('GET', 'crm/settings').catch(() => null) : null]);
      staff = st.staff; offAll = of.off || [];
      rate0 = set?.settings?.rates?.staff_cost_hour ?? 4000;
      T.S.staff = staff; T.S.dirAt = Date.now();
      const act = staff.filter((s) => s.active), off = staff.filter((s) => !s.active);
      const crew = act.filter((s) => isCrew(s.role));
      const h = crew.reduce((a, s) => a + Number(s.hours || 0), 0), cost = crew.reduce((a, s) => a + Number(s.hours || 0) * Number(s.cost_hour || 0), 0);
      const mName = MONTHS[Number(from.slice(5, 7)) - 1];
      const asked = offAll.filter((o) => o.status === 'asked'), rest = offAll.filter((o) => o.status !== 'asked');
      return `${T.head(`${mName[0].toUpperCase() + mName.slice(1)}: бригада ${T.hours(h)}${T.isOwner() ? ` · по ставкам ${T.zl(cost)}` : ''}`, 'Сотрудники', `<div class="chips"><button class="chip ${per === 'month' ? 'on' : ''}" type="button" data-per="month">Этот месяц</button><button class="chip ${per === 'prev' ? 'on' : ''}" type="button" data-per="prev">Прошлый</button></div><button class="btn btn--tape" type="button" data-add>${ico('plus')}Сотрудник</button>`)}
      ${asked.length ? `<section class="card" style="margin-bottom:20px"><div class="card__h"><h2>Просят выходной</h2><span class="cnt">${asked.length}</span></div>
        <ul class="alerts">${asked.map((o, i) => `<li class="al al--warn" style="--i:${i}"><span class="al__ic">${ico('cal')}</span><div><b>${esc(o.name)} · ${esc(T.span(o.from_date, o.to_date))}</b><p>${esc(T.offKind(o.kind))}${o.note ? ` · ${esc(o.note)}` : ''} · попросил ${esc(T.dt(o.created_at))}</p></div>
          <div class="acts"><button class="btn btn--s btn--tape" type="button" data-off-ok="${esc(o.id)}">Согласовать</button><button class="btn btn--s" type="button" data-off-no="${esc(o.id)}">Отказать</button></div></li>`).join('')}</ul></section>` : ''}
      ${act.length ? `<div class="staff">${act.map(card).join('')}</div>` : T.empty('Сотрудников нет. Нажмите «Сотрудник» — каждый получит PIN для приложения бригады.', 'staff')}
      <p class="hint">Часы — по отметкам «начал день / закончил день» в приложении, без перерывов. Координаты берутся только в момент отметки (сотрудник подписывает уведомление, Kodeks pracy art. 22³).</p>
      <section class="card card--flush" style="margin-top:20px"><div class="card__h card__h--pad"><h2>Выходные и отпуска</h2><span class="muted">за две недели и вперёд</span></div>
        ${rest.length ? T.tbl([['Сотрудник'], ['Когда'], ['Что'], ['Заметка', 'wrap'], ['Решение'], ['', 'r', '']], rest.map((o) => ({ c: [esc(o.name), esc(T.span(o.from_date, o.to_date)), esc(T.offKind(o.kind)), esc(o.note || ''), `<span class="st st--${T.OFF_ST[o.status]?.[1] || 'mute'}">${T.OFF_ST[o.status]?.[0] || ''}</span>`,
          o.status === 'ok' && o.to_date >= t ? `<button class="btn btn--s" type="button" data-off-no="${esc(o.id)}" data-cancel>Отменить</button>` : ''] })))
          : `<div style="padding:0 20px 18px">${T.empty('Выходных и отпусков нет. Сотрудник просит их в приложении, или внесите сами — кнопка «Выходной» на карточке.', 'cal', 'empty--s')}</div>`}</section>
      ${off.length ? `<section class="card" style="margin-top:20px"><div class="card__h"><h2>Отключены</h2><span class="cnt">${off.length}</span></div><div class="staff" style="margin:0">${off.map(card).join('')}</div></section>` : ''}`;
    },
    after() {
      const by = (id) => staff.find((s) => s.id === id);
      T.$('[data-add]')?.addEventListener('click', addStaff);
      T.$$('[data-per]').forEach((b) => b.addEventListener('click', () => { per = b.dataset.per; T.refresh(); }));
      T.$$('[data-ed]').forEach((b) => b.addEventListener('click', () => editStaff(by(b.dataset.ed))));
      T.$$('[data-off]').forEach((b) => b.addEventListener('click', () => T.offModal(by(b.dataset.off))));
      T.$$('[data-day]').forEach((b) => b.addEventListener('click', () => T.closeDay(by(b.dataset.day))));
      T.$$('[data-off-ok]').forEach((b) => b.addEventListener('click', () => T.offDecide(b.dataset.offOk, 'ok', b)));
      T.$$('[data-off-no]').forEach((b) => b.addEventListener('click', async () => {
        if (b.hasAttribute('data-cancel') && !(await T.confirm({ title: 'Отменить выходной?', text: 'Сотрудник получит сообщение, что выходной не согласован, и снова будет доступен в расписании.', ok: 'Отменить выходной', no: 'Оставить' }))) return;
        T.offDecide(b.dataset.offNo, 'no', b);
      }));
      T.$$('[data-smore]').forEach((b) => b.addEventListener('click', () => {
        const s = by(b.dataset.smore), can = s.id !== T.S.me?.id && (s.role !== 'owner' || T.isOwner());
        T.pop(b, `<p class="pop__h"><b>${esc(s.name)}</b></p><button type="button" data-a="sec">${isCrew(s.role) ? 'Выдать новый PIN' : 'Сменить пароль'}</button>${can ? `<button type="button" data-a="act">${s.active ? 'Отключить' : 'Включить снова'}</button>` : ''}`, (p) => {
          T.$('[data-a=sec]', p).addEventListener('click', () => { T.closePop(); newSecret(s); });
          T.$('[data-a=act]', p)?.addEventListener('click', async () => {
            T.closePop();
            if (s.active && !(await T.confirm({ title: `Отключить ${esc(s.name)}?`, text: 'Все входы сотрудника закроются сразу. В расписании и отчётах он останется.', ok: 'Отключить', danger: true }))) return;
            if (await T.act(null, () => T.api('PATCH', `crm/staff/${enc(s.id)}`, { active: !s.active }), s.active ? `${esc(s.name)} отключён(а)` : `${esc(s.name)} снова работает`)) { T.S.dirAt = 0; T.refresh(); }
          });
        });
      }));
    },
  });

  /* ---------- бусы: техосмотр, страховка, одометр ---------- */
  let vans = [];
  function vanForm(v) {
    T.formModal({
      title: v ? `${esc(v.name)} · ${esc(v.plate)}` : 'Новый бус', cols: 'form--2',
      body: `<label class="fld"><span>Название</span><input name="name" maxlength="40" value="${esc(v?.name || `Бус ${vans.length + 1}`)}" required></label>
        <label class="fld"><span>Номер</span><input name="plate" maxlength="20" value="${esc(v?.plate || '')}" placeholder="WX 1234A" required style="text-transform:uppercase"></label>
        <label class="fld"><span>Модель</span><input name="model" maxlength="60" value="${esc(v?.model || 'Fiat Ducato L3H2')}"></label>
        <label class="fld"><span>Объём, м³</span><input name="volume_m3" inputmode="decimal" value="${esc(v?.volume_m3 ?? 13)}"></label>
        <label class="fld"><span>Техосмотр действует до</span><input name="insp_until" type="date" value="${esc(v?.insp_until || '')}"><small>За 14 дней система напомнит.</small></label>
        <label class="fld"><span>Страховка OC действует до</span><input name="oc_until" type="date" value="${esc(v?.oc_until || '')}"></label>
        <label class="fld"><span>Одометр, км</span><input name="odometer" inputmode="numeric" value="${esc(v?.odometer ?? '')}" placeholder="например 148200"><small>Обновляется сам при проверке буса в приложении.</small></label>
        <label class="fld"><span>Сервис: что и когда</span><input name="service_note" maxlength="300" value="${esc(v?.service_note || '')}" placeholder="Замена масла на 150 000 км"></label>
        <label class="fld wide"><span>Заметки</span><input name="notes" maxlength="500" value="${esc(v?.notes || '')}" placeholder="Особенности буса"></label>
        ${v ? `<label class="chk wide"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}>В работе (выключить — не предлагать в расписании)</label>` : ''}`,
      onSubmit: async (d) => {
        if (!d.name) T.bad('Укажите название.');
        if (!d.plate) T.bad('Укажите номер буса.');
        const odo = d.odometer === '' ? null : Number(d.odometer.replace(/\s/g, ''));
        if (odo != null && !(Number.isFinite(odo) && odo >= 0)) T.bad('Одометр — число километров, например 148200.');
        const b = { name: d.name, plate: d.plate, model: d.model, volume_m3: Number(String(d.volume_m3).replace(',', '.')) || 13, notes: d.notes, insp_until: d.insp_until || null, oc_until: d.oc_until || null, service_note: d.service_note, ...(odo != null ? { odometer: Math.round(odo) } : {}), ...(v ? { active: d.active } : {}) };
        if (v) await T.api('PATCH', `crm/vans/${enc(v.id)}`, b); else await T.api('POST', 'crm/vans', b);
        T.S.dirAt = 0; T.toast(v ? 'Бус сохранён' : 'Бус добавлен'); T.refresh();
      },
    });
  }
  const due = (v, kind, date) => { if (!date) return '<span class="warn-t">не указано</span>'; const d = (v.due || []).find((x) => x.kind === kind); return d ? `<span class="${d.days < 0 ? 'bad-t' : 'warn-t'}">${esc(T.dmy(date))} · ${T.inDays(d.days)}</span>` : esc(T.dmy(date)); };
  T.page('vans', {
    title: 'Бусы',
    async render() {
      vans = (await T.api('GET', 'crm/vans')).vans;
      T.S.vans = vans;
      const act = vans.filter((v) => v.active), attn = act.filter((v) => v.attn);
      return `${T.head(act.length ? `${act.length} ${T.plural(act.length, 'бус', 'буса', 'бусов')} в работе · ${T.num(act.reduce((a, v) => a + Number(v.volume_m3 || 0), 0))} м³` : 'Парк MELBUS', 'Бусы', `<button class="btn btn--tape" type="button" data-add>${ico('plus')}Бус</button>`)}
      ${attn.length ? `<div class="banner banner--warn">${ico('alert')}<p>${attn.map((v) => `<b>${esc(v.name)}:</b> ${(v.due || []).map((d) => `${T.VAN_DUE[d.kind] || ''} — ${T.inDays(d.days)}`).join(', ')}`).join(' · ')}</p></div>` : ''}
      ${vans.length ? `<div class="vans">${vans.map((v, i) => `<article class="vn ${v.active ? '' : 'is-off'}" style="--i:${i}"><div class="vn__img"><img src="/img/site/van-side.webp" alt="" loading="lazy"></div><div class="vn__b">
        <header><b>${esc(v.name)}</b><span class="plate">${esc(v.plate)}</span></header>
        <p class="tags">${v.active ? '<span class="st st--ok">в работе</span>' : '<span class="st st--mute">не в работе</span>'}${v.attn ? '<span class="st st--warn">скоро срок</span>' : ''}</p>
        <dl class="kv kv--tight"><div><dt>Техосмотр до</dt><dd>${due(v, 'insp', v.insp_until)}</dd></div><div><dt>Страховка OC до</dt><dd>${due(v, 'oc', v.oc_until)}</dd></div>
          <div><dt>Одометр</dt><dd>${v.odometer != null ? `${T.num(v.odometer)} км` : '—'}</dd></div><div><dt>Модель</dt><dd>${esc(v.model || '—')}</dd></div><div><dt>Объём</dt><dd>${T.num(v.volume_m3)} м³</dd></div></dl>
        ${v.service_note ? `<p class="muted">${ico('wrench', 'i--in')} ${esc(v.service_note)}</p>` : ''}${v.notes ? `<p class="muted">${esc(v.notes)}</p>` : ''}
        <button class="btn btn--s" type="button" data-ed="${esc(v.id)}">${ico('edit')}Изменить</button></div></article>`).join('')}</div>`
        : T.empty('Бусов нет. Нажмите «Бус» — тогда их можно назначать на заказы и следить за сроками техосмотра и страховки.', 'vans')}`;
    },
    after() {
      T.$('[data-add]')?.addEventListener('click', () => vanForm(null));
      T.$$('[data-ed]').forEach((b) => b.addEventListener('click', () => vanForm(vans.find((v) => v.id === b.dataset.ed))));
    },
  });
})();
