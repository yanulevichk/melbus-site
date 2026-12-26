/* Пульт MELBUS — сотрудники (часы за месяц, заказы, согласие на фиксацию времени, PIN бригады) и бусы. */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const isCrew = (r) => T.CREW_ROLES.includes(r);
  let staff = [], per = 'month', rate0 = 4000;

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

  function card(s, i) {
    const crew = isCrew(s.role), mon = s.monitoring_ok ? T.dmy(T.ymd(new Date(s.monitoring_ok))) : null;
    return `<article class="sf-c ${s.active ? '' : 'is-off'}" style="--i:${Math.min(i, 12)}"><header>${T.ava(s.name, 'ava--l')}<div><b>${esc(s.name)}</b><small>${esc(T.role(s.role))} · ${esc(T.LANGS[s.lang] || s.lang)}</small></div>${s.active ? (s.id === T.S.me?.id ? '<span class="st st--live">это вы</span>' : '') : '<span class="st st--mute">отключён</span>'}</header>
      <div class="sf-c__h"><span><b>${T.hours(s.hours)}</b> ${per === 'month' ? 'в этом месяце' : 'в прошлом месяце'}</span><span><b>${s.jobs}</b> ${T.plural(s.jobs, 'заказ', 'заказа', 'заказов')}</span></div>
      <div class="bar"><i style="--p:${Math.min(1, (Number(s.hours) || 0) / 168).toFixed(3)}"></i></div>
      <p class="sf-c__m">${crew ? (mon ? `${ico('shield', 'i--in')} Уведомление о фиксации времени подписано ${esc(mon)}` : `${ico('alert', 'i--in')} Уведомление ещё не подписано — при первом входе в приложение`) : 'Вход в Пульт по паролю'} ${T.has(s, 'cost_hour') ? `· час ${T.zl(s.cost_hour)}` : ''}${s.has_secret ? '' : ' · <span class="warn-t">нет PIN/пароля</span>'}</p>
      <footer><a href="${T.tel(s.phone)}" class="lnk">${esc(T.phone(s.phone))}</a><div class="acts">
        <button class="btn btn--s" type="button" data-sec="${esc(s.id)}">${ico('key')}${crew ? 'Новый PIN' : 'Пароль'}</button>
        <button class="btn btn--s" type="button" data-ed="${esc(s.id)}">${ico('edit')}Изменить</button>
        ${s.id !== T.S.me?.id && (s.role !== 'owner' || T.S.me?.role === 'owner') ? `<button class="btn btn--s ${s.active ? 'btn--bad' : ''}" type="button" data-act-st="${esc(s.id)}">${s.active ? 'Отключить' : 'Включить'}</button>` : ''}</div></footer></article>`;
  }

  T.page('staff', {
    title: 'Сотрудники',
    async render() {
      const t = T.S.today || T.ymd();
      const from = per === 'month' ? T.monthStart(t) : T.monthStart(T.addDays(T.monthStart(t), -1));
      const to = per === 'month' ? t : T.monthEnd(from);
      staff = (await T.api('GET', `crm/staff?from=${from}&to=${to}`)).staff;
      T.S.staff = staff; T.S.dirAt = Date.now();
      const act = staff.filter((s) => s.active), off = staff.filter((s) => !s.active);
      const crew = act.filter((s) => isCrew(s.role));
      const h = crew.reduce((a, s) => a + Number(s.hours || 0), 0), cost = crew.reduce((a, s) => a + Number(s.hours || 0) * Number(s.cost_hour || 0), 0);
      const mName = MONTHS[Number(from.slice(5, 7)) - 1];
      return `${T.head(`${mName[0].toUpperCase() + mName.slice(1)}: бригада ${T.hours(h)}${T.isOwner() ? ` · по ставкам ${T.zl(cost)}` : ''}`, 'Сотрудники', `<div class="chips"><button class="chip ${per === 'month' ? 'on' : ''}" type="button" data-per="month">Этот месяц</button><button class="chip ${per === 'prev' ? 'on' : ''}" type="button" data-per="prev">Прошлый</button></div><button class="btn btn--tape" type="button" data-add>${ico('plus')}Сотрудник</button>`)}
      ${act.length ? `<div class="staff">${act.map(card).join('')}</div>` : T.empty('Сотрудников нет. Добавьте бригаду — каждый получит PIN для приложения.', 'staff')}
      <p class="hint">Часы — по отметкам «начал день / закончил день» в приложении, без перерывов. Координаты берутся только в момент отметки (сотрудник подписывает уведомление, Kodeks pracy art. 22³).</p>
      ${off.length ? `<section class="card" style="margin-top:20px"><div class="card__h"><h2>Отключены</h2><span class="cnt">${off.length}</span></div><div class="staff" style="margin:0">${off.map(card).join('')}</div></section>` : ''}`;
    },
    after() {
      const by = (id) => staff.find((s) => s.id === id);
      T.$('[data-add]')?.addEventListener('click', addStaff);
      T.$$('[data-per]').forEach((b) => b.addEventListener('click', () => { per = b.dataset.per; T.refresh(); }));
      T.$$('[data-ed]').forEach((b) => b.addEventListener('click', () => editStaff(by(b.dataset.ed))));
      T.$$('[data-sec]').forEach((b) => b.addEventListener('click', () => newSecret(by(b.dataset.sec))));
      T.$$('[data-act-st]').forEach((b) => b.addEventListener('click', async () => {
        const s = by(b.dataset.actSt);
        if (s.active && !(await T.confirm({ title: `Отключить ${esc(s.name)}?`, text: 'Все входы сотрудника закроются сразу. В расписании и отчётах он останется.', ok: 'Отключить', danger: true }))) return;
        if (await T.act(b, () => T.api('PATCH', `crm/staff/${enc(s.id)}`, { active: !s.active }), s.active ? `${esc(s.name)} отключён(а)` : `${esc(s.name)} снова работает`)) { T.S.dirAt = 0; T.refresh(); }
      }));
    },
  });

  /* ---------- бусы ---------- */
  let vans = [];
  function vanForm(v) {
    T.formModal({
      title: v ? `${esc(v.name)} · ${esc(v.plate)}` : 'Новый бус', cols: 'form--2',
      body: `<label class="fld"><span>Название</span><input name="name" maxlength="40" value="${esc(v?.name || `Бус ${vans.length + 1}`)}" required></label>
        <label class="fld"><span>Номер</span><input name="plate" maxlength="20" value="${esc(v?.plate || '')}" placeholder="WX 1234A" required style="text-transform:uppercase"></label>
        <label class="fld"><span>Модель</span><input name="model" maxlength="60" value="${esc(v?.model || 'Fiat Ducato L3H2')}"></label>
        <label class="fld"><span>Объём, м³</span><input name="volume_m3" inputmode="decimal" value="${esc(v?.volume_m3 ?? 13)}"></label>
        <label class="fld wide"><span>Заметки</span><input name="notes" maxlength="500" value="${esc(v?.notes || '')}" placeholder="ТО, страховка, особенности"></label>
        ${v ? `<label class="chk wide"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}>В работе (выключить — не предлагать в расписании)</label>` : ''}`,
      onSubmit: async (d) => {
        if (!d.name) T.bad('Укажите название.');
        if (!d.plate) T.bad('Укажите номер буса.');
        const b = { name: d.name, plate: d.plate, model: d.model, volume_m3: Number(String(d.volume_m3).replace(',', '.')) || 13, notes: d.notes, ...(v ? { active: d.active } : {}) };
        if (v) await T.api('PATCH', `crm/vans/${enc(v.id)}`, b); else await T.api('POST', 'crm/vans', b);
        T.S.dirAt = 0; T.toast(v ? 'Бус сохранён' : 'Бус добавлен'); T.refresh();
      },
    });
  }
  T.page('vans', {
    title: 'Бусы',
    async render() {
      vans = (await T.api('GET', 'crm/vans')).vans;
      T.S.vans = vans;
      const act = vans.filter((v) => v.active);
      return `${T.head(act.length ? `${act.length} ${T.plural(act.length, 'бус', 'буса', 'бусов')} в работе · ${T.num(act.reduce((a, v) => a + Number(v.volume_m3 || 0), 0))} м³` : 'Парк MELBUS', 'Бусы', `<button class="btn btn--tape" type="button" data-add>${ico('plus')}Бус</button>`)}
      ${vans.length ? `<div class="vans">${vans.map((v, i) => `<article class="vn ${v.active ? '' : 'is-off'}" style="--i:${i}"><div class="vn__img"><img src="/img/site/van-side.webp" alt="" loading="lazy"></div><div class="vn__b">
        <header><b>${esc(v.name)}</b><span class="plate">${esc(v.plate)}</span></header>
        <p>${v.active ? '<span class="st st--ok">в работе</span>' : '<span class="st st--mute">не в работе</span>'}</p>
        <dl class="kv kv--tight"><div><dt>Модель</dt><dd>${esc(v.model || '—')}</dd></div><div><dt>Объём</dt><dd>${T.num(v.volume_m3)} м³</dd></div></dl>
        ${v.notes ? `<p class="muted">${esc(v.notes)}</p>` : ''}
        <button class="btn btn--s" type="button" data-ed="${esc(v.id)}">${ico('edit')}Изменить</button></div></article>`).join('')}</div>`
        : T.empty('Бусов нет. Добавьте их — тогда бусы можно назначать на заказы в расписании.', 'vans')}`;
    },
    after() {
      T.$('[data-add]')?.addEventListener('click', () => vanForm(null));
      T.$$('[data-ed]').forEach((b) => b.addEventListener('click', () => vanForm(vans.find((v) => v.id === b.dataset.ed))));
    },
  });
})();
