/* Пульт MELBUS — заказы: список с периодом, статусом и поиском (#/jobs) и новый заказ вручную (#/new-job). */
(() => {
  'use strict';
  const { esc, ico } = T;

  /** бригада из списка заказов: «staff:role:van,…» → имена */
  T.crewOf = (s) => String(s || '').split(',').filter(Boolean).map((x) => { const [staff, role, van] = x.split(':'); return { staff, role, van, name: T.staffBy(staff)?.name || '…' }; });

  const F = { period: 'upcoming', from: '', to: '', status: '', q: '' };
  const PERIODS = [['upcoming', 'Предстоящие'], ['today', 'Сегодня'], ['week', '7 дней'], ['past', 'Прошедшие'], ['nodate', 'Без даты'], ['all', 'Все']];
  function query() {
    const t = T.S.today || T.ymd(), q = new URLSearchParams();
    if (F.period === 'upcoming') q.set('from', t);
    else if (F.period === 'today') { q.set('from', t); q.set('to', t); }
    else if (F.period === 'week') { q.set('from', t); q.set('to', T.addDays(t, 6)); }
    else if (F.period === 'past') q.set('to', T.addDays(t, -1));
    else if (F.period === 'nodate') q.set('nodate', '1');
    else if (F.period === 'custom') { if (F.from) q.set('from', F.from); if (F.to) q.set('to', F.to); }
    if (F.status) q.set('status', F.status);
    if (F.q) q.set('q', F.q);
    return q.toString();
  }
  function table(jobs) {
    if (F.period === 'past') jobs = [...jobs].reverse();
    if (!jobs.length) return T.empty(F.q || F.status || F.period !== 'all' ? 'По этим условиям заказов нет. Измените период или статус.' : 'Заказов пока нет. Они появятся, когда клиент примет оферту, или создайте заказ вручную.', 'jobs');
    const sum = jobs.reduce((a, j) => a + Number(j.price) + Number(j.extras_total || 0), 0);
    return `<div class="card card--flush"><div class="tw"><table class="tbl"><thead><tr><th>Заказ</th><th>Дата</th><th>Клиент</th><th>Пакет</th><th>Маршрут</th><th>Бригада</th><th class="r">Цена</th><th class="r">Оплачено</th><th>Статус</th><th>Шаги</th></tr></thead><tbody>
      ${jobs.map((j) => { const crew = T.crewOf(j.crew), total = Number(j.price) + Number(j.extras_total || 0), all = Number(j.st_all) || 0, done = Number(j.st_done) || 0; return `<tr data-go="#/job/${encodeURIComponent(j.id)}" tabindex="0">
        <td class="mono">${esc(j.id)}</td><td>${j.date ? esc(T.day(j.date)) : '<span class="warn-t">без даты</span>'}${j.window ? `<br><small class="muted">${esc(j.window)}</small>` : ''}</td>
        <td><b>${esc(j.client || '—')}</b><br><small class="muted">${esc(T.phone(j.phone))}</small></td><td>${T.pkg(j.level)}</td>
        <td class="wrap">${T.route(j.addr_from, j.addr_to)}</td>
        <td>${crew.length ? `<span class="avs" title="${esc(crew.map((c) => `${c.name} — ${T.role(c.role)}`).join(', '))}">${crew.map((c) => T.ava(c.name, 'ava--s')).join('')}</span>` : '<span class="warn-t">нет</span>'}${j.crew_size && crew.length < j.crew_size ? `<small class="muted"> ${crew.length}/${j.crew_size}</small>` : ''}</td>
        <td class="r"><b>${T.zl(total)}</b></td><td class="r ${Number(j.paid) >= total && total ? 'ok-t' : ''}">${T.zl(j.paid)}</td>
        <td>${T.jobSt(j.status)}</td><td><div class="bar" style="width:64px" title="${done} из ${all}"><i style="--p:${all ? (done / all).toFixed(3) : 0}"></i></div></td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td colspan="6">${jobs.length} ${T.plural(jobs.length, 'заказ', 'заказа', 'заказов')}</td><td class="r">${T.zl(sum)}</td><td class="r">${T.zl(jobs.reduce((a, j) => a + Number(j.paid || 0), 0))}</td><td colspan="2"></td></tr></tfoot></table></div></div>`;
  }

  T.page('jobs', {
    title: 'Заказы',
    async render() {
      const [r] = await Promise.all([T.api('GET', `crm/jobs?${query()}`), T.dir()]);
      return `${T.head('Переезды и перевозки', 'Заказы', `<a class="btn btn--tape" href="#/new-job">${ico('plus')}Новый заказ</a>`)}
      <div class="tools">
        <label class="sf">${ico('search')}<input data-jq type="search" placeholder="Номер, клиент, телефон, адрес" value="${esc(F.q)}" aria-label="Найти заказ"></label>
        <select data-jst aria-label="Статус"><option value="">Все статусы</option>${Object.entries(T.JOB_ST).map(([k, [t]]) => `<option value="${k}" ${k === F.status ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </div>
      <div class="tools"><div class="chips">${PERIODS.map(([k, t]) => `<button class="chip ${k === F.period ? 'on' : ''}" type="button" data-per="${k}">${t}</button>`).join('')}</div>
        <span class="tools__dates">с <input type="date" data-from value="${esc(F.from)}" aria-label="С даты"> по <input type="date" data-to value="${esc(F.to)}" aria-label="По дату"></span></div>
      <div id="jt">${table(r.jobs)}</div>`;
    },
    after() {
      let t = null, my = 0;
      const reload = async () => {
        const n = ++my;
        try { const r = await T.api('GET', `crm/jobs?${query()}`); if (n === my) T.$('#jt').innerHTML = table(r.jobs); } catch (e) { T.fail(e); }
      };
      T.$('[data-jq]').addEventListener('input', (e) => { F.q = e.target.value.trim(); clearTimeout(t); t = setTimeout(reload, 250); });
      T.$('[data-jst]').addEventListener('change', (e) => { F.status = e.target.value; reload(); });
      T.$$('[data-per]').forEach((b) => b.addEventListener('click', () => { F.period = b.dataset.per; F.from = ''; F.to = ''; T.$$('[data-per]').forEach((x) => x.classList.toggle('on', x === b)); T.$('[data-from]').value = ''; T.$('[data-to]').value = ''; reload(); }));
      const dates = () => { F.from = T.$('[data-from]').value; F.to = T.$('[data-to]').value; if (F.from || F.to) { F.period = 'custom'; T.$$('[data-per]').forEach((x) => x.classList.remove('on')); } reload(); };
      T.$('[data-from]').addEventListener('change', dates);
      T.$('[data-to]').addEventListener('change', dates);
    },
  });

  /* ---------- адрес: общая разметка для нового заказа и правки ---------- */
  T.addrFields = (k, a = {}) => `<fieldset class="fset wide"><legend>${k === 'from' ? 'Откуда (A)' : 'Куда (B)'}</legend><div class="form">
    <label class="fld" style="grid-column:1/-1"><span>Адрес</span><input name="${k}_address" maxlength="200" value="${esc(a.address || '')}" placeholder="ul. Puławska 140/12, Warszawa"></label>
    <label class="fld"><span>Этаж</span><input name="${k}_floor" type="number" min="0" max="40" inputmode="numeric" value="${esc(a.floor ?? 0)}"></label>
    <label class="chk"><input type="checkbox" name="${k}_lift" ${a.lift ? 'checked' : ''}>Есть лифт</label>
    <label class="fld"><span>Здание</span><select name="${k}_house">${T.HOUSE.map((t, i) => `<option value="${i}" ${Number(a.house || 0) === i ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="fld"><span>Где встанет бус</span><select name="${k}_door">${T.DOOR.map((t, i) => `<option value="${i}" ${Number(a.door || 0) === i ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="fld" style="grid-column:1/-1"><span>Подъезд, домофон, парковка</span><input name="${k}_access_notes" maxlength="500" value="${esc(a.access_notes || '')}" placeholder="Код домофона, въезд во двор, пропуск"></label>
  </div></fieldset>`;
  T.addrFrom = (d, k) => ({ address: d[`${k}_address`] || '', floor: Math.max(0, Math.min(40, parseInt(d[`${k}_floor`], 10) || 0)), lift: !!d[`${k}_lift`], house: Number(d[`${k}_house`]) || 0, door: Number(d[`${k}_door`]) || 0, access_notes: d[`${k}_access_notes`] || '' });

  /* ---------- новый заказ вручную ---------- */
  T.page('new-job', {
    title: 'Новый заказ',
    async render() {
      const lv = T.S.meta?.levels || [];
      return `${T.head('Клиент договорился без оферты', 'Новый заказ')}
      <form class="card" id="nj" novalidate><div class="form form--2">
        <fieldset class="fset wide"><legend>Клиент</legend><div class="form">
          <label class="fld"><span>Имя</span><input name="name" maxlength="80" autocomplete="off" required></label>
          <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" placeholder="+48 600 000 000"></label>
          <label class="fld"><span>Язык клиента</span><select name="lang">${Object.entries(T.LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        </div></fieldset>
        <div class="wide radios" role="radiogroup" aria-label="Пакет">${lv.map((x) => `<label><input type="radio" name="level" value="${x.id}" ${x.id === 2 ? 'checked' : ''}><b>${esc(MOS.t(x.t, 'ru'))}</b>${x.id === 1 ? 'бус с водителем, грузит клиент' : x.id === 2 ? 'вещи упакованы клиентом' : 'упаковка, разборка и сборка'}</label>`).join('')}</div>
        <label class="fld"><span>Дата переезда</span><input name="date" type="date" min="${esc(T.S.today)}"></label>
        <label class="fld"><span>Время приезда</span><input name="window" maxlength="40" placeholder="8:00–9:00" list="windows"></label>
        <label class="fld fld--zl"><span>Цена (с VAT)</span><input name="price" inputmode="decimal" placeholder="1890" required></label>
        <label class="fld fld--zl"><span>Задаток</span><input name="deposit" inputmode="decimal" placeholder="0"><small>20 %, не меньше 200 zł — если берёте задаток.</small></label>
        ${T.addrFields('from')}${T.addrFields('to')}
        <label class="fld wide"><span>Заметки для бригады</span><textarea name="notes" rows="3" maxlength="2000" placeholder="Что везём, хрупкое, особые вещи"></textarea></label>
        ${T.windowsList()}
        <p class="ferr wide" data-ferr hidden role="alert"></p>
        <div class="facts wide"><a class="btn" href="#/jobs">Отмена</a><button class="btn btn--tape" type="submit">${ico('check')}Создать заказ</button></div>
      </div></form>`;
    },
    after() {
      const f = T.$('#nj'), err = T.$('[data-ferr]', f), btn = T.$('button[type=submit]', f);
      f.price.addEventListener('input', () => { const p = T.parseZl(f.price.value); if (p && !f.deposit.dataset.touched) f.deposit.placeholder = T.zlInput(Math.max(20000, Math.round(p * 0.2 / 1000) * 1000)); });
      f.deposit.addEventListener('input', () => { f.deposit.dataset.touched = '1'; });
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); err.hidden = true;
        const d = {};
        for (const el of f.elements) if (el.name) d[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'radio' ? (el.checked ? el.value : d[el.name]) : el.value.trim();
        const price = T.parseZl(d.price), deposit = T.parseZl(d.deposit);
        const msg = !d.name && !d.phone ? 'Укажите имя или телефон клиента.' : price == null || Number.isNaN(price) || price <= 0 ? 'Укажите цену — например 1890.' : Number.isNaN(deposit) ? 'Задаток — только цифры.' : deposit > price ? 'Задаток больше цены.' : '';
        if (msg) { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
        btn.disabled = true;
        try {
          const r = await T.api('POST', 'crm/jobs', { client: { name: d.name, phone: d.phone, lang: d.lang }, lang: d.lang, level: Number(d.level) || 2, date: d.date || null, window: d.window || null,
            price, deposit: deposit || 0, notes: d.notes, from: T.addrFrom(d, 'from'), to: T.addrFrom(d, 'to') });
          T.toast(`Заказ <b>${esc(r.id)}</b> создан. Назначьте бригаду.`);
          location.hash = `#/job/${encodeURIComponent(r.id)}`;
        } catch (e2) { err.textContent = T.errText(e2); err.hidden = false; }
        finally { btn.disabled = false; }
      });
    },
  });
})();
