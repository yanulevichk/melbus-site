/*
 * Пульт MELBUS — отчёты за период (crm/reports, период — по дате переезда): выручка и средний чек только по завершённым заказам,
 * заказы «в работе» — отдельной строкой без прибыли; прибыль и себестоимость — только владельцу (менеджеру сервер этих полей
 * не отдаёт вовсе — проверяем наличие поля); нормы времени (crm/reports/norms) с пометкой «мало данных»; воронка, источники, оплаты.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const P = { mode: 'month', from: '', to: '' };
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
  const FEW = '<span class="st st--mute" title="Меньше пяти заказов — цифры ещё не показательны">мало данных</span>';
  const SIZE = { 1: '1 бус', 2: '2 буса', 3: '3 буса и больше' };

  T.page('reports', {
    title: 'Отчёты',
    async render() {
      const [from, to] = T.range(P);
      const [r, nm] = await Promise.all([T.api('GET', `crm/reports?from=${from}&to=${to}`), T.api('GET', `crm/reports/norms?from=${from}&to=${to}`).catch(() => null)]);
      const t = r.totals || {}, jobs = r.jobs || [], work = r.in_progress || [], ip = t.in_progress || { n: 0, revenue: 0, paid: 0 };
      const money = T.has(t, 'profit');   // владелец
      const margin = money && t.revenue_net ? Math.round((t.profit / t.revenue_net) * 100) : 0;
      const L = r.leads || [];
      const by = (st) => L.filter((x) => st.includes(x.status)).reduce((a, x) => a + Number(x.n), 0);
      const total = by(['new', 'contacted', 'video', 'offer_sent', 'won', 'lost']);
      const fun = [['Заявки', total], ['Связались', by(['contacted', 'video', 'offer_sent', 'won'])], ['Оферта', by(['offer_sent', 'won'])], ['Заказ', by(['won'])]];
      const lost = by(['lost']);
      const srcs = [...new Set(L.map((x) => x.source))].map((s) => ({ s, n: L.filter((x) => x.source === s).reduce((a, x) => a + Number(x.n), 0), won: L.filter((x) => x.source === s && x.status === 'won').reduce((a, x) => a + Number(x.n), 0) })).sort((a, b) => b.n - a.n);
      const smax = Math.max(1, ...srcs.map((x) => x.n));
      const pays = (r.payments || []).filter((p) => Number(p.s)).sort((a, b) => b.s - a.s), ptot = pays.reduce((a, p) => a + Number(p.s), 0);
      const nJobs = `${t.n || 0} ${T.plural(t.n || 0, 'завершённый заказ', 'завершённых заказа', 'завершённых заказов')}`;
      const kpi = [
        ['Выручка', T.zl(t.revenue), `${nJobs} · с VAT`],
        money ? ['Прибыль', T.zl(t.net), `по заказам ${T.zl(t.profit)}${t.revenue_net ? ` · ${margin} % от выручки без VAT` : ''}`] : ['Получено оплат', T.zl(t.paid), 'по завершённым заказам'],
        ['Средний чек', T.zl(t.avg), 'выручка на завершённый заказ'],
        ['Часы бригад', T.hours(t.fact_hours), t.plan_hours ? `по плану ${T.hours(t.plan_hours)} · ${pct(t.fact_hours, t.plan_hours)} плана` : 'план не задан'],
      ];
      const cols = [['Дата'], ['Заказ'], ['Клиент'], ['Пакет'], ['План, ч', 'r'], ['Факт, ч', 'r'], ['Людей', 'r'], ['Выручка', 'r'], ['Оплачено', 'r'],
        ...(money ? [['Люди', 'r'], ['Материалы', 'r'], ['Топливо', 'r'], ['Расходы', 'r'], ['Прибыль', 'r']] : []), ['Оценка', 'c']];
      const row = (j) => ({ a: `data-go="#/job/${enc(j.id)}" tabindex="0"`, c: [esc(T.dm(j.date)), `<span class="mono nowrap">${esc(j.id)}</span>`, esc(j.client || '—'), T.pkg(j.level), j.plan_hours != null ? T.num(j.plan_hours) : '—',
        `<span class="${j.plan_hours && j.fact_hours > j.plan_hours * 1.1 ? 'warn-t' : ''}">${T.num(j.fact_hours)}</span>`, String(j.people ?? '—'), `<b>${T.zl(j.revenue)}</b>`, T.zl(j.paid),
        ...(money ? [T.zl(j.labour), `${T.zl(j.material)}${j.material_fact ? '' : ' <small class="muted" title="Списания со склада нет — посчитано примерно">≈</small>'}`, T.zl(j.fuel), T.zl(j.expenses), `<span class="${j.profit < 0 ? 'bad-t' : 'ok-t'}">${T.zl(j.profit)}</span>`] : []), j.rating ? `★ ${j.rating}` : '—'] });
      const csv = (name) => `/api/os/crm/export/${name}.csv?from=${from}&to=${to}`;
      return `${T.head(`${esc(T.dmy(from))} — ${esc(T.dmy(to))}`, 'Отчёты', T.periodBar(P, from, to))}
      <div class="kpis">${kpi.map(([a, v, s], i) => `<div class="kpi" style="--i:${i}"><span>${a}</span><b data-drum>${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>
      ${ip.n ? `<div class="banner banner--info">${ico('clock')}<p><b>В работе: ${ip.n} ${T.plural(ip.n, 'заказ', 'заказа', 'заказов')}</b> на ${T.zl(ip.revenue)}, оплачено ${T.zl(ip.paid)}. В ${money ? 'выручку, средний чек и прибыль' : 'выручку и средний чек'} они попадут, когда будут завершены.</p></div>` : ''}
      <section class="card card--flush" style="margin-bottom:20px"><div class="card__h card__h--pad"><h2>Завершённые заказы</h2><a class="btn btn--s" href="${csv('jobs')}" download>${ico('down')}Скачать таблицу</a></div>
        ${jobs.length ? `${T.tbl(cols, jobs.map(row), { foot: [`Итого: ${jobs.length}`, '', '', '', T.num(t.plan_hours), T.num(t.fact_hours), '', T.zl(t.revenue), T.zl(t.paid), ...(money ? [T.zl(t.labour), T.zl(t.material), T.zl(t.fuel), T.zl(t.expenses), T.zl(t.profit)] : []), ''] })}
          ${money ? '<p class="hint hint--pad">Прибыль заказа = выручка без VAT (23 %) − люди (часы × ставка) − материалы − топливо − расходы, записанные на заказ. «≈» — материалы посчитаны примерно: спишите их в заказе, и цифра станет точной.</p>' : ''}`
          : `<div style="padding:0 20px 18px">${T.empty('За этот период завершённых заказов нет. Выберите другой период — или дождитесь приёмки первого переезда.', 'reports', 'empty--s')}</div>`}</section>
      ${work.length ? `<section class="card card--flush" style="margin-bottom:20px"><div class="card__h card__h--pad"><h2>В работе</h2><span class="muted">в итоги не входят — заказ ещё не закончен</span></div>
        ${T.tbl([['Дата'], ['Заказ'], ['Клиент'], ['Пакет'], ['Статус'], ['План, ч', 'r'], ['Прошло, ч', 'r'], ['Сумма', 'r'], ['Оплачено', 'r']], work.map((j) => ({ a: `data-go="#/job/${enc(j.id)}" tabindex="0"`, c: [esc(T.dm(j.date)), `<span class="mono nowrap">${esc(j.id)}</span>`, esc(j.client || '—'), T.pkg(j.level), T.jobSt(j.status), j.plan_hours != null ? T.num(j.plan_hours) : '—', T.num(j.fact_hours), `<b>${T.zl(j.revenue)}</b>`, T.zl(j.paid)] })))}</section>` : ''}
      ${money ? `<div class="cols cols--half"><section class="card"><div class="card__h"><h2>Из чего прибыль</h2></div><dl class="kv kv--tight">
          <div><dt>Выручка с VAT</dt><dd>${T.zl(t.revenue)}</dd></div><div><dt>Выручка без VAT</dt><dd>${T.zl(t.revenue_net)}</dd></div>
          <div><dt>Люди (часы × ставка)</dt><dd>− ${T.zl(t.labour)}</dd></div><div><dt>Коробки и материалы</dt><dd>− ${T.zl(t.material)}</dd></div><div><dt>Топливо</dt><dd>− ${T.zl(t.fuel)}</dd></div><div><dt>Расходы, записанные на заказы</dt><dd>− ${T.zl(t.expenses)}</dd></div>
          <div class="kv__sum"><dt>Прибыль по заказам</dt><dd>${T.zl(t.profit)}</dd></div><div><dt>Прочие расходы периода</dt><dd>− ${T.zl(t.other_expenses)}</dd></div>
          <div class="kv__profit ${t.net < 0 ? 'is-neg' : ''}"><dt>Осталось</dt><dd>${T.zl(t.net)}</dd></div></dl>
          <p class="hint">Прочие расходы — топливо, реклама, ремонт и другое из раздела <a class="lnk" href="#/finance/expenses">«Деньги → Расходы»</a>, не привязанное к заказу.</p></section>
        <section class="card"><div class="card__h"><h2>Оплаты по способам</h2><span class="muted">получено ${T.zl(ptot)}</span></div>${payBars(pays, ptot)}</section></div>`
        : `<section class="card" style="margin-bottom:20px"><div class="card__h"><h2>Оплаты по способам</h2><span class="muted">получено ${T.zl(ptot)}</span></div>${payBars(pays, ptot)}</section>`}
      <section class="card card--flush" style="margin-bottom:20px"><div class="card__h card__h--pad"><h2>Нормы времени</h2>${nm && nm.few ? FEW : ''}</div>
        ${norms(nm)}</section>
      <div class="cols cols--rep">
        <section class="card"><div class="card__h"><h2>Воронка заявок</h2><span class="muted">созданы в периоде</span></div>
          ${total ? `<div class="fun">${fun.map(([n, v], i) => `<div class="fun__r ${i === fun.length - 1 ? 'is-win' : ''} ${v ? '' : 'is-zero'}" style="--w:${(v / total).toFixed(3)};--i:${i}"><span>${n}</span><div><i></i><b>${v}</b></div><small>${i ? pct(v, total) : ''}</small></div>`).join('')}
            <div class="fun__r is-lost" style="--w:${(lost / total).toFixed(3)};--i:4"><span>Потеряны</span><div><i></i><b>${lost}</b></div><small class="muted">${pct(lost, total)}</small></div></div>
            <p class="hint" style="margin:0">Из заявки в заказ: <b>${pct(fun[3][1], total)}</b>. Открытых заявок: ${by(['new', 'contacted', 'video', 'offer_sent'])}. <a class="lnk" href="${csv('leads')}" download>Скачать заявки</a></p>` : T.empty('Заявок за период нет.', 'leads', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Откуда заявки</h2><div class="legend"><span style="--c:var(--silver)"><i></i>все</span><span style="--c:var(--deep)"><i></i>стали заказом</span></div></div>
          ${srcs.length ? `<div class="hbars">${srcs.map((x) => `<div class="hb"><span class="hb__t">${esc(T.SRC[x.s] || x.s)}</span><span class="hb__b"><i class="a" style="--a:${(x.n / smax).toFixed(3)}"></i><i class="b" style="--b:${(x.won / smax).toFixed(3)}"></i></span><span class="hb__v">${x.n} · ${x.won} (${pct(x.won, x.n)})</span></div>`).join('')}</div>` : T.empty('Заявок за период нет — источники появятся вместе с ними.', 'leads', 'empty--s')}</section>
      </div>`;
    },
    after() { T.bindPeriod(P); },
  });

  const payBars = (pays, ptot) => (pays.length ? pays.map((p) => `<div class="meth"><span>${esc(T.PAY_METHOD[p.method] || p.method)}</span><div class="bar"><i style="--p:${ptot ? (p.s / ptot).toFixed(3) : 0}"></i></div><b>${T.zl(p.s)} · ${pct(p.s, ptot)}</b></div>`).join('') : T.empty('Оплат за период нет.', 'finance', 'empty--s'));

  function norms(nm) {
    if (!nm) return `<div style="padding:0 20px 18px">${T.empty('Нормы времени сейчас не загрузились. Обновите страницу.', 'clock', 'empty--s')}</div>`;
    if (!nm.groups.length && !nm.stages.length) return `<div style="padding:0 20px 18px">${T.empty('Нормы появятся после первых завершённых заказов: система сравнит план часов с тем, сколько бригада работала на самом деле.', 'clock', 'empty--s')}</div>`;
    const dev = (g) => (g.dev_pct == null ? '—' : `<span class="${g.dev_pct > 10 ? 'warn-t' : g.dev_pct < -10 ? 'ok-t' : ''}">${g.dev_pct > 0 ? '+' : ''}${T.num(g.dev_pct)} %</span>`);
    return `${nm.groups.length ? T.tbl([['Пакет'], ['Размер'], ['Заказов', 'r'], ['План, ч', 'r'], ['Факт, ч', 'r'], ['Отклонение', 'r'], ['', '', '']], nm.groups.map((g) => ({ c: [T.pkg(g.level), esc(SIZE[g.size] || `${g.size} бус.`), String(g.n), T.num(g.plan_hours), T.num(g.fact_hours), dev(g), g.few ? FEW : ''] }))) : ''}
      ${nm.stages.length ? `<div class="card__h card__h--pad"><h2>Сколько длится каждый шаг</h2></div>${T.tbl([['Шаг'], ['Заказов', 'r'], ['В среднем', 'r'], ['', '', '']], nm.stages.map((s) => ({ c: [`${String(s.stage).padStart(2, '0')} · ${esc(s.name || T.stageName(s.stage))}`, String(s.n), `${T.num(s.avg_min)} мин`, s.few ? FEW : ''] })))}` : ''}
      <p class="hint hint--pad">«Отклонение» с плюсом — бригада работала дольше плана: стоит поправить расчёт времени. «Размер» — сколько бусов нужно на заказ.</p>`;
  }
})();
