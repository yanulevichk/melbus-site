/* Пульт MELBUS — отчёты за период (crm/reports): выручка, себестоимость, прибыль, план / факт часов, средний чек, заказы, воронка заявок, источники, оплаты. */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const P = { mode: 'month', from: '', to: '' };
  const MODES = [['month', 'Этот месяц'], ['prev', 'Прошлый месяц'], ['d30', '30 дней'], ['year', 'С начала года']];
  function range() {
    const t = T.S.today || T.ymd();
    if (P.mode === 'prev') { const f = T.monthStart(T.addDays(T.monthStart(t), -1)); return [f, T.monthEnd(f)]; }
    if (P.mode === 'd30') return [T.addDays(t, -29), t];
    if (P.mode === 'year') return [`${t.slice(0, 4)}-01-01`, t];
    if (P.mode === 'custom') return [P.from || T.monthStart(t), P.to || t];
    return [T.monthStart(t), t];
  }
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');

  T.page('reports', {
    title: 'Отчёты',
    async render() {
      const [from, to] = range();
      const r = await T.api('GET', `crm/reports?from=${from}&to=${to}`);
      const t = r.totals || {}, jobs = r.jobs || [];
      const margin = t.revenue_net ? Math.round((t.profit / t.revenue_net) * 100) : 0;
      // воронка заявок, созданных в периоде
      const L = r.leads || [];
      const by = (st) => L.filter((x) => st.includes(x.status)).reduce((a, x) => a + Number(x.n), 0);
      const total = by(['new', 'contacted', 'video', 'offer_sent', 'won', 'lost']);
      const fun = [['Заявки', total], ['Связались', by(['contacted', 'video', 'offer_sent', 'won'])], ['Оферта', by(['offer_sent', 'won'])], ['Заказ', by(['won'])]];
      const lost = by(['lost']);
      const srcs = [...new Set(L.map((x) => x.source))].map((s) => ({ s, n: L.filter((x) => x.source === s).reduce((a, x) => a + Number(x.n), 0), won: L.filter((x) => x.source === s && x.status === 'won').reduce((a, x) => a + Number(x.n), 0) })).sort((a, b) => b.n - a.n);
      const smax = Math.max(1, ...srcs.map((x) => x.n));
      const pays = (r.payments || []).filter((p) => Number(p.s)).sort((a, b) => b.s - a.s), ptot = pays.reduce((a, p) => a + Number(p.s), 0);
      const kpi = [
        ['Выручка', T.zl(t.revenue), `${t.n || 0} ${T.plural(t.n || 0, 'заказ', 'заказа', 'заказов')} · с VAT`],
        ['Прибыль', T.zl(t.profit), `маржа ${margin} % · себестоимость ${T.zl(Number(t.labour) + Number(t.material))}`],
        ['Средний чек', T.zl(t.avg), 'выручка на заказ'],
        ['Часы бригад', T.hours(t.fact_hours), `по плану ${T.hours(t.plan_hours)}${t.plan_hours ? ` · ${pct(t.fact_hours, t.plan_hours)} плана` : ''}`],
      ];
      return `${T.head(`${esc(T.dmy(from))} — ${esc(T.dmy(to))}`, 'Отчёты', `<div class="chips">${MODES.map(([k, n]) => `<button class="chip ${k === P.mode ? 'on' : ''}" type="button" data-mode="${k}">${n}</button>`).join('')}</div>
        <span class="tools__dates">с <input type="date" data-from value="${esc(from)}" aria-label="С даты"> по <input type="date" data-to value="${esc(to)}" aria-label="По дату"></span>`)}
      <div class="kpis">${kpi.map(([a, v, s], i) => `<div class="kpi" style="--i:${i}"><span>${a}</span><b data-drum>${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>
      <section class="card card--flush" style="margin-bottom:20px"><div class="card__h card__h--pad"><h2>Заказы за период</h2><span class="muted">в работе, выполненные и закрытые</span></div>
        ${jobs.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Дата</th><th>Заказ</th><th>Клиент</th><th>Пакет</th><th class="r">План, ч</th><th class="r">Факт, ч</th><th class="r">Людей</th><th class="r">Люди</th><th class="r">Материалы</th><th class="r">Выручка</th><th class="r">Прибыль</th><th class="c">Оценка</th></tr></thead><tbody>
          ${jobs.map((j) => `<tr data-go="#/job/${enc(j.id)}" tabindex="0"><td>${esc(T.dm(j.date))}</td><td class="mono">${esc(j.id)}</td><td>${esc(j.client || '')}</td><td>${T.pkg(j.level)}</td><td class="r">${j.plan_hours != null ? T.num(j.plan_hours) : '—'}</td><td class="r ${j.plan_hours && j.fact_hours > j.plan_hours * 1.1 ? 'warn-t' : ''}">${T.num(j.fact_hours)}</td><td class="r">${j.people}</td><td class="r">${T.zl(j.labour)}</td><td class="r">${T.zl(j.material)}</td><td class="r"><b>${T.zl(j.revenue)}</b></td><td class="r ${j.profit < 0 ? 'bad-t' : 'ok-t'}">${T.zl(j.profit)}</td><td class="c">${j.rating ? '★ ' + j.rating : '—'}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="4">Итого: ${jobs.length}</td><td class="r">${T.num(t.plan_hours)}</td><td class="r">${T.num(t.fact_hours)}</td><td></td><td class="r">${T.zl(t.labour)}</td><td class="r">${T.zl(t.material)}</td><td class="r">${T.zl(t.revenue)}</td><td class="r">${T.zl(t.profit)}</td><td></td></tr></tfoot></table></div>
          <p class="hint hint--pad">Себестоимость: время бригады (от первого до последнего шага) × люди × их ставка + коробки и материалы. Бусы (топливо) пока не учитываются. Прибыль — от выручки без VAT (23 %).</p>`
          : `<div style="padding:0 20px 18px">${T.empty('За этот период нет начатых или выполненных заказов.', 'reports', 'empty--s')}</div>`}</section>
      <div class="cols cols--rep">
        <section class="card"><div class="card__h"><h2>Воронка заявок</h2><span class="muted">созданы в периоде</span></div>
          ${total ? `<div class="fun">${fun.map(([n, v], i) => `<div class="fun__r ${i === fun.length - 1 ? 'is-win' : ''} ${v ? '' : 'is-zero'}" style="--w:${(v / total).toFixed(3)};--i:${i}"><span>${n}</span><div><i></i><b>${v}</b></div><small>${i ? pct(v, total) : ''}</small></div>`).join('')}
            <div class="fun__r is-lost" style="--w:${(lost / total).toFixed(3)};--i:4"><span>Потеряны</span><div><i></i><b>${lost}</b></div><small class="muted">${pct(lost, total)}</small></div></div>
            <p class="hint" style="margin:0">Конверсия заявка → заказ: <b>${pct(fun[3][1], total)}</b>. Открытых заявок: ${by(['new', 'contacted', 'video', 'offer_sent'])}.</p>` : T.empty('Заявок за период нет.', 'leads', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Откуда заявки</h2><div class="legend"><span style="--c:var(--silver)"><i></i>все</span><span style="--c:var(--deep)"><i></i>стали заказом</span></div></div>
          ${srcs.length ? `<div class="hbars">${srcs.map((x) => `<div class="hb"><span class="hb__t">${esc(T.SRC[x.s] || x.s)}</span><span class="hb__b"><i class="a" style="--a:${(x.n / smax).toFixed(3)}"></i><i class="b" style="--b:${(x.won / smax).toFixed(3)}"></i></span><span class="hb__v">${x.n} · ${x.won} (${pct(x.won, x.n)})</span></div>`).join('')}</div>` : T.empty('Нет данных.', 'leads', 'empty--s')}</section>
      </div>
      <div class="cols cols--half">
        <section class="card"><div class="card__h"><h2>Оплаты по способам</h2><span class="muted">получено ${T.zl(ptot)}</span></div>
          ${pays.length ? pays.map((p) => `<div class="meth"><span>${esc(T.PAY_METHOD[p.method] || p.method)}</span><div class="bar"><i style="--p:${ptot ? (p.s / ptot).toFixed(3) : 0}"></i></div><b>${T.zl(p.s)} · ${pct(p.s, ptot)}</b></div>`).join('') : T.empty('Оплат за период нет.', 'finance', 'empty--s')}</section>
        <section class="card"><div class="card__h"><h2>Себестоимость</h2></div><dl class="kv kv--tight">
          <div><dt>Люди (часы × ставка)</dt><dd>${T.zl(t.labour)}</dd></div><div><dt>Коробки и материалы</dt><dd>${T.zl(t.material)}</dd></div>
          <div class="kv__sum"><dt>Всего</dt><dd>${T.zl(Number(t.labour) + Number(t.material))}</dd></div><div><dt>Выручка с VAT</dt><dd>${T.zl(t.revenue)}</dd></div><div><dt>Выручка без VAT</dt><dd>${T.zl(t.revenue_net)}</dd></div>
          <div class="kv__profit ${t.profit < 0 ? 'is-neg' : ''}"><dt>Прибыль</dt><dd>${T.zl(t.profit)} <small>${margin} %</small></dd></div></dl></section>
      </div>`;
    },
    after() {
      T.$$('[data-mode]').forEach((b) => b.addEventListener('click', () => { P.mode = b.dataset.mode; T.refresh(); }));
      const set = () => { P.mode = 'custom'; P.from = T.$('[data-from]').value; P.to = T.$('[data-to]').value; if (P.from && P.to && P.from > P.to) { T.toast('Начало периода позже конца', { bad: true }); return; } T.refresh(); };
      T.$('[data-from]').addEventListener('change', set);
      T.$('[data-to]').addEventListener('change', set);
    },
  });
})();
