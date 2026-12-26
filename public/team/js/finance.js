/*
 * Пульт MELBUS — «Деньги» (crm/finance, период — по дате оплаты): оплаты и способы, «Должны нам», «Ждём задаток»,
 * наличные у бригадиров («Принял наличные»), расходы и зарплатная ведомость (только владелец), выгрузки таблиц для бухгалтера.
 * Вкладки: #/finance, #/finance/debts, #/finance/cash, #/finance/expenses, #/finance/payroll, #/finance/export.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const P = { mode: 'month', from: '', to: '' };
  let F = null, PR = null;
  const jobLink = (id) => (id ? `<a class="lnk mono nowrap" href="#/job/${enc(id)}">${esc(id)}</a>` : '—');
  const csvBtn = (name, from, to, label = 'Скачать таблицу') => `<a class="btn btn--s" href="/api/os/crm/export/${name}.csv?from=${from}&to=${to}" download data-csv="${name}">${ico('down')}${label}</a>`;

  /** менеджер принял наличные у бригадира */
  T.cashModal = (c, done) => T.formModal({
    title: `Принять наличные — ${esc(c.name)}`, sub: `На руках ${T.zlc(c.left)}: принято от клиентов ${T.zlc(c.taken)}, уже сдано ${T.zlc(c.handed)}.`,
    body: `<label class="fld fld--zl"><span>Сколько принимаете</span><input name="amount" inputmode="decimal" value="${T.zlInput(c.left)}" required></label>
      <label class="fld"><span>Заметка</span><input name="note" maxlength="200" placeholder="Например: передал в офисе"></label>`,
    submit: 'Принял наличные',
    onSubmit: async (d) => {
      const amount = T.parseZl(d.amount);
      if (!amount || Number.isNaN(amount)) T.bad('Укажите сумму больше нуля.');
      const r = await T.api('POST', 'crm/cash/handover', { staff_id: c.staff_id, amount, note: d.note });
      T.toast(`Принято ${T.zlc(amount)}. У ${esc(c.name)} осталось ${T.zlc(r.left)}`); (done || T.refresh)();
    },
  });

  function expenseForm(x) {
    const cats = T.S.meta?.expense_cats || [], vans = T.S.vans || [];
    T.formModal({
      title: x ? 'Расход' : 'Новый расход', cols: 'form--2', sub: 'Расход с номером заказа уменьшает прибыль этого заказа; без номера — попадает в «прочие расходы» периода.',
      body: `<label class="fld"><span>На что</span><select name="cat">${cats.map((c) => `<option value="${esc(c.id)}" ${c.id === (x?.cat || 'fuel') ? 'selected' : ''}>${esc(MOS.t(c.t, 'ru'))}</option>`).join('')}</select></label>
        <label class="fld fld--zl"><span>Сумма</span><input name="amount" inputmode="decimal" value="${T.zlInput(x?.amount)}" required></label>
        <label class="fld"><span>Дата</span><input name="date" type="date" value="${esc(x?.date || T.S.today)}"></label>
        <label class="fld"><span>Бус</span><select name="van_id"><option value="">не к бусу</option>${vans.map((v) => `<option value="${esc(v.id)}" ${v.id === x?.van_id ? 'selected' : ''}>${esc(v.name)} · ${esc(v.plate)}</option>`).join('')}</select></label>
        <label class="fld"><span>Номер заказа</span><input name="job_id" maxlength="20" value="${esc(x?.job_id || '')}" placeholder="необязательно"></label>
        <label class="fld"><span>Заметка</span><input name="note" maxlength="200" value="${esc(x?.note || '')}" placeholder="Заправка, магазин, чек"></label>`,
      submit: x ? 'Сохранить' : 'Добавить расход',
      onSubmit: async (d) => {
        const amount = T.parseZl(d.amount);
        if (!amount || Number.isNaN(amount)) T.bad('Укажите сумму больше нуля.');
        const b = { cat: d.cat, amount, date: d.date || T.S.today, van_id: d.van_id || null, job_id: d.job_id ? d.job_id.toUpperCase() : null, note: d.note };
        if (x) await T.api('PATCH', `crm/expenses/${enc(x.id)}`, b); else await T.api('POST', 'crm/expenses', b);
        T.toast(x ? 'Расход сохранён' : `Расход ${T.zlc(amount)} записан`); T.refresh();
      },
    });
  }

  const TAB = {};
  TAB.pay = (f, from, to) => {
    const m = Object.entries(f.by_method || {}).filter(([, v]) => Number(v)).sort((a, b) => b[1] - a[1]), tot = m.reduce((a, [, v]) => a + Number(v), 0);
    return `<div class="cols"><section class="card card--flush"><div class="card__h card__h--pad"><h2>Оплаты</h2>${csvBtn('payments', from, to)}</div>
      ${f.payments.length ? T.tbl([['Когда'], ['Заказ'], ['Клиент'], ['За что'], ['Способ'], ['Сумма', 'r'], ['Принял']], f.payments.map((p) => ({ c: [esc(T.dt(p.paid_at)), jobLink(p.job_id), esc(p.client || '—'), esc(T.PAY_KIND[p.kind] || p.kind), esc(T.PAY_METHOD[p.method] || p.method),
        `<b class="${p.kind === 'refund' ? 'bad-t' : ''}">${p.kind === 'refund' ? '− ' : ''}${T.zlc(p.amount)}</b>`, esc(p.taken_by_name || '—')] })), { foot: [`Оплат: ${f.payments.length}`, '', '', '', '', T.zlc(f.totals.net), ''] })
        : `<div style="padding:0 20px 18px">${T.empty('За этот период оплат нет. Оплату записывает бригадир в приложении или менеджер в заказе — вкладка «Оплаты».', 'finance', 'empty--s')}</div>`}</section>
      <section class="card"><div class="card__h"><h2>По способам</h2><span class="muted">возвраты вычтены</span></div>
        ${m.length ? m.map(([k, v]) => `<div class="meth"><span>${esc(T.PAY_METHOD[k] || k)}</span><div class="bar"><i style="--p:${tot ? (v / tot).toFixed(3) : 0}"></i></div><b>${T.zl(v)}</b></div>`).join('') : T.empty('Появится вместе с первыми оплатами.', 'finance', 'empty--s')}
        ${Number(f.totals.refunds) ? `<p class="hint">Возвращено клиентам: ${T.zlc(f.totals.refunds)}.</p>` : ''}</section></div>`;
  };
  TAB.debts = (f) => `<section class="card card--flush" style="margin-bottom:20px"><div class="card__h card__h--pad"><h2>Должны нам</h2><span class="muted">переезд закончен, а оплата не вся</span></div>
      ${f.debts.length ? T.tbl([['Заказ'], ['Переезд'], ['Клиент'], ['Сумма', 'r'], ['Оплачено', 'r'], ['Долг', 'r'], ['', 'r', '']], f.debts.map((d) => ({ c: [jobLink(d.id), esc(T.day(d.date)), `${esc(d.client || '—')}<br><small class="muted">${esc(T.phone(d.phone))}</small>`, T.zl(d.total), T.zl(d.paid), `<b class="bad-t">${T.zlc(d.due)}</b>`,
        `<span class="row-acts">${d.phone ? `<a class="btn btn--s" href="${T.tel(d.phone)}">${ico('phone')}Позвонить</a>` : ''}<a class="btn btn--s" href="#/job/${enc(d.id)}/money">Записать оплату</a></span>`] })), { foot: ['Всего', '', '', '', '', T.zlc(f.totals.debts), ''] })
        : `<div style="padding:0 20px 18px">${T.empty('Долгов нет: все законченные переезды оплачены.', 'check', 'empty--s')}</div>`}</section>
    <section class="card card--flush"><div class="card__h card__h--pad"><h2>Ждём задаток</h2><span class="muted">переезд в ближайшие 14 дней</span></div>
      ${f.deposits_wait.length ? T.tbl([['Заказ'], ['Переезд'], ['Клиент'], ['Задаток', 'r'], ['', 'r', '']], f.deposits_wait.map((d) => ({ c: [jobLink(d.id), `${esc(T.day(d.date))}${d.window ? `<br><small class="muted">${esc(d.window)}</small>` : ''}`, `${esc(d.client || '—')}<br><small class="muted">${esc(T.phone(d.phone))}</small>`,
        `<b>${T.zl(d.deposit)}</b>${Number(d.deposit_paid) ? `<br><small class="muted">внесено ${T.zl(d.deposit_paid)}</small>` : ''}`,
        `<span class="row-acts"><button class="btn btn--s" type="button" data-msg-job="${esc(d.id)}">${ico('chat')}Написать</button><button class="btn btn--s btn--tape" type="button" data-dep="${esc(d.id)}">Задаток получен</button></span>`] })), { foot: ['Всего', '', '', T.zl(f.totals.deposits_wait), ''] })
        : `<div style="padding:0 20px 18px">${T.empty('Все задатки на ближайшие две недели получены.', 'check', 'empty--s')}</div>`}</section>`;
  TAB.cash = (f) => `<section class="card card--flush"><div class="card__h card__h--pad"><h2>Наличные у бригадиров</h2><span class="muted">клиент заплатил наличными в приложении</span></div>
      ${f.cash.length ? T.tbl([['Бригадир'], ['Принял от клиентов', 'r'], ['Сдал', 'r'], ['На руках', 'r'], ['', 'r', '']], f.cash.map((c) => ({ c: [esc(c.name), T.zlc(c.taken), T.zlc(c.handed), `<b class="${c.left > 0 ? 'warn-t' : ''}">${T.zlc(c.left)}</b>`,
        c.left > 0 ? `<button class="btn btn--s btn--tape" type="button" data-cash="${esc(c.staff_id)}">${ico('cash')}Принял наличные</button>` : '<span class="st st--ok">всё сдано</span>'] })), { foot: ['Всего на руках', '', '', T.zlc(f.totals.cash_left), ''] })
        : `<div style="padding:0 20px 18px">${T.empty('Наличных на руках нет. Когда бригадир примет оплату наличными, сумма появится здесь — до кнопки «Принял наличные».', 'cash', 'empty--s')}</div>`}
      <p class="hint hint--pad">Оплата, которую записали в Пульте, на бригадире не «висит» — только принятая в приложении.</p></section>`;
  TAB.expenses = (f, from, to) => {
    const ex = f.expenses || [], cat = {};
    ex.forEach((x) => { cat[x.cat] = (cat[x.cat] || 0) + Number(x.amount); });
    return `<div class="cols"><section class="card card--flush"><div class="card__h card__h--pad"><h2>Расходы</h2><div class="acts">${csvBtn('expenses', from, to)}<button class="btn btn--s btn--tape" type="button" data-exp-add>${ico('plus')}Расход</button></div></div>
      ${ex.length ? T.tbl([['Дата'], ['На что'], ['Сумма', 'r'], ['Бус'], ['Заказ'], ['Заметка', 'wrap'], ['', 'r', '']], ex.map((x) => ({ c: [esc(T.day(x.date, false)), esc(T.expCat(x.cat)), `<b>${T.zlc(x.amount)}</b>`, esc(x.van_name || '—'), jobLink(x.job_id), esc(x.note || ''),
        `<span class="row-acts"><button class="btn btn--s" type="button" data-exp-ed="${esc(x.id)}" aria-label="Изменить расход">${ico('edit')}</button><button class="btn btn--s btn--bad" type="button" data-exp-del="${esc(x.id)}" aria-label="Удалить расход">${ico('trash')}</button></span>`] })), { foot: ['Всего', '', T.zlc(f.totals.expenses), '', '', '', ''] })
        : `<div style="padding:0 20px 18px">${T.empty('Расходов за период нет. Записывайте топливо, рекламу, ремонт — тогда отчёт покажет настоящую прибыль.', 'finance', 'empty--s')}</div>`}</section>
      <section class="card"><div class="card__h"><h2>По видам</h2></div>${Object.keys(cat).length ? Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="meth"><span>${esc(T.expCat(k))}</span><div class="bar"><i style="--p:${(v / f.totals.expenses).toFixed(3)}"></i></div><b>${T.zl(v)}</b></div>`).join('') : T.empty('Появится вместе с первыми расходами.', 'finance', 'empty--s')}</section></div>`;
  };
  TAB.payroll = (f, from, to) => {
    const p = PR;
    if (!p) return T.empty('Ведомость сейчас не загрузилась. Обновите страницу.', 'staff');
    return `<section class="card card--flush"><div class="card__h card__h--pad"><h2>Зарплатная ведомость</h2>${csvBtn('payroll', from, to)}</div>
      ${p.staff.length ? T.tbl([['Сотрудник'], ['Дней', 'r'], ['Часов', 'r'], ['Ставка', 'r'], ['К выплате', 'r'], ['Заказов', 'r'], ['', '', '']], p.staff.map((s) => ({ a: s.active ? '' : 'class="is-dim"', c: [`${esc(s.name)}<br><small class="muted">${esc(T.role(s.role))}</small>`, String(s.days), T.num(s.hours), T.zlc(s.cost_hour), `<b>${T.zlc(s.amount)}</b>`, String(s.jobs),
        s.open_days ? `<a class="st st--warn" href="#/staff" title="Дни без «закончил день» посчитаны до 16 часов — поправьте в «Сотрудниках»">не закрыто дней: ${s.open_days}</a>` : ''] })), { foot: ['Всего', '', T.num(p.totals.hours), '', T.zlc(p.totals.amount), '', ''] })
        : `<div style="padding:0 20px 18px">${T.empty('В бригаде пока никого нет. Добавьте людей в разделе «Сотрудники».', 'staff', 'empty--s')}</div>`}
      <p class="hint hint--pad">Часы — по отметкам «начал день / закончил день» в приложении, без перерывов. Сумма = часы × ставка сотрудника.</p></section>`;
  };
  TAB.export = (f, from, to) => {
    const list = [['payments', 'Оплаты', 'Все оплаты за период: заказ, клиент, способ, сумма.'], ['jobs', 'Заказы', 'Заказы с датой в периоде: клиент, сумма, оплачено, часы.'], ['leads', 'Заявки', 'Заявки, созданные в периоде: источник, статус, причина потери.'],
      ...(T.isOwner() ? [['expenses', 'Расходы', 'Расходы за период по видам.'], ['payroll', 'Зарплатная ведомость', 'Дни, часы, ставка и сумма по каждому сотруднику.']] : [])];
    return `<section class="card"><div class="card__h"><h2>Таблицы для бухгалтера</h2><span class="muted">${esc(T.dmy(from))} — ${esc(T.dmy(to))}</span></div>
      <div class="next">${list.map(([k, t, d]) => `<li style="cursor:default"><span class="next__d" style="padding:10px 0">${ico('down')}</span><div><p>${t}</p><small>${d}</small></div>${csvBtn(k, from, to, 'Скачать')}</li>`).join('')}</div>
      <p class="hint">Файлы открываются в Excel и Google Таблицах. Период — тот, что выбран вверху страницы.</p></section>`;
  };

  T.page('finance', {
    title: 'Деньги',
    tabKey: () => 'finance',
    async render([tab0]) {
      const [from, to] = T.range(P);
      const own = T.isOwner();
      const tabs = [['pay', 'Оплаты'], ['debts', 'Долги и задатки'], ['cash', 'Наличные'], ...(own ? [['expenses', 'Расходы'], ['payroll', 'Зарплата']] : []), ['export', 'Выгрузки']];
      const tab = tabs.some((t) => t[0] === tab0) ? tab0 : 'pay';
      [F, PR] = await Promise.all([T.api('GET', `crm/finance?from=${from}&to=${to}`), own && tab === 'payroll' ? T.api('GET', `crm/payroll?from=${from}&to=${to}`).catch(() => null) : null, T.dir()]);
      const f = F, t = f.totals || {};
      const kpi = [['Получено за период', T.zl(t.net), `${f.payments.length} ${T.plural(f.payments.length, 'оплата', 'оплаты', 'оплат')}`, '#/finance'], ['Должны нам', T.zl(t.debts), `${f.debts.length} ${T.plural(f.debts.length, 'заказ', 'заказа', 'заказов')}`, '#/finance/debts', t.debts > 0],
        ['Ждём задаток', T.zl(t.deposits_wait), `${f.deposits_wait.length} ${T.plural(f.deposits_wait.length, 'заказ', 'заказа', 'заказов')}`, '#/finance/debts', t.deposits_wait > 0], ['Наличные у бригадиров', T.zl(t.cash_left), t.cash_left > 0 ? 'ещё не сданы' : 'всё сдано', '#/finance/cash', t.cash_left > 0]];
      const cnt = { debts: f.debts.length + f.deposits_wait.length, cash: f.cash.filter((c) => c.left > 0).length };
      return `${T.head(`${esc(T.dmy(from))} — ${esc(T.dmy(to))}`, 'Деньги', T.periodBar(P, from, to))}
      <div class="kpis">${kpi.map(([a, v, s, h, hot], i) => `<a class="kpi ${hot ? 'kpi--warn' : ''}" href="${h}" style="--i:${i}"><span>${a}</span><b>${esc(v)}</b><small>${esc(s)}</small></a>`).join('')}</div>
      <nav class="tabs" aria-label="Разделы">${tabs.map(([k, n]) => `<a href="#/finance${k === 'pay' ? '' : '/' + k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${n}${cnt[k] ? ` <em>${cnt[k]}</em>` : ''}</a>`).join('')}</nav>
      <div class="tabp" data-tab="${tab}">${TAB[tab](f, from, to)}</div>`;
    },
    after() {
      const f = F; if (!f) return;
      T.bindPeriod(P);
      T.$$('[data-cash]').forEach((b) => b.addEventListener('click', () => T.cashModal(f.cash.find((c) => c.staff_id === b.dataset.cash))));
      T.$$('[data-dep]').forEach((b) => b.addEventListener('click', () => T.payModal(b.dataset.dep)));
      T.$$('[data-msg-job]').forEach((b) => b.addEventListener('click', () => T.msgModal({ job: b.dataset.msgJob, tpl: 'confirm' })));
      T.$('[data-exp-add]')?.addEventListener('click', () => expenseForm(null));
      T.$$('[data-exp-ed]').forEach((b) => b.addEventListener('click', () => expenseForm((f.expenses || []).find((x) => x.id === b.dataset.expEd))));
      T.$$('[data-exp-del]').forEach((b) => b.addEventListener('click', async () => {
        const x = (f.expenses || []).find((e) => e.id === b.dataset.expDel);
        if (!(await T.confirm({ title: 'Удалить расход?', text: `${esc(T.expCat(x.cat))} · ${T.zlc(x.amount)} · ${esc(T.day(x.date, false))}. Вернуть его будет нельзя — только записать заново.`, ok: 'Удалить', danger: true }))) return;
        if (await T.act(b, () => T.api('DELETE', `crm/expenses/${enc(x.id)}`), 'Расход удалён')) T.refresh();
      }));
    },
  });
})();
