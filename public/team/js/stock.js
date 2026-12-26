/*
 * Пульт MELBUS — «Склад»: остатки расходных материалов и многоразового снаряжения, «мало» (остаток ниже минимума),
 * приход / списание / пересчёт (инвентаризация) с причиной и заметкой, история движений по позиции, новая позиция и правка.
 * Остаток меняется только движением (POST crm/stock/<id>/move). Закупочные цены и стоимость остатков — только владельцу.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;
  const dec = (v) => { const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
  let items = [], showAll = false;
  const by = (id) => items.find((x) => x.id === id);
  const qty = (it, n = it.qty) => `${T.num(n)} <small>${esc(it.unit || '')}</small>`;

  /* ---------- движение: приход, списание, пересчёт ---------- */
  const MOVE = {
    in: { title: 'Приход', label: 'Сколько пришло', ok: 'Записать приход', note: 'Откуда: магазин, накладная' },
    out: { title: 'Списание', label: 'Сколько списать', ok: 'Списать', note: 'Что случилось: порвались, промокли, потеряли' },
    count: { title: 'Пересчёт', label: 'Сколько есть на самом деле', ok: 'Сохранить пересчёт', note: 'Например: пересчитали в гараже' },
  };
  T.stockMove = (it, mode, done) => {
    const M = MOVE[mode];
    const inn = T.formModal({
      title: `${M.title}: ${esc(it.name)}`, sub: `Сейчас в системе: <b>${T.num(it.qty)} ${esc(it.unit || '')}</b>.${mode === 'count' ? ' Введите, сколько насчитали, — разницу система запишет сама.' : ''}`,
      body: `${mode === 'in' ? `<label class="fld"><span>Что это</span><select name="why"><option value="in">Купили, привезли</option><option value="return">Вернулось с заказа</option></select></label>`
        : mode === 'out' ? `<label class="fld"><span>Почему списываем</span><select name="why"><option value="writeoff">Испорчено, потеряно, износилось</option><option value="job">Ушло на заказ</option></select></label>` : ''}
        <label class="fld"><span>${M.label}, ${esc(it.unit || 'шт')}</span><input name="n" inputmode="decimal" required autocomplete="off" ${mode === 'count' ? `value="${esc(String(it.qty).replace('.', ','))}"` : ''}></label>
        <label class="fld" data-jobf hidden><span>Номер заказа</span><input name="job" maxlength="20" placeholder="MB-2612-001" autocomplete="off"></label>
        <label class="fld"><span>Заметка</span><input name="note" maxlength="200" placeholder="${esc(M.note)}"></label>
        <p class="muted" data-diff></p>`,
      submit: M.ok,
      onSubmit: async (d) => {
        const n = dec(d.n);
        if (n == null || Number.isNaN(n) || n < 0) T.bad('Введите количество цифрами, например 12.');
        if (mode !== 'count' && n === 0) T.bad('Количество должно быть больше нуля.');
        const reason = mode === 'count' ? 'count' : d.why;
        if (reason === 'job' && !d.job) T.bad('Укажите номер заказа, на который ушёл материал.');
        if (reason === 'writeoff' && !d.note) T.bad('Напишите в заметке, почему списываем, — потом будет видно в истории.');
        const body = mode === 'count' ? { reason, qty: n, note: d.note } : { reason, delta: n, note: d.note, ...(d.job ? { job: d.job.toUpperCase() } : {}) };
        const r = await T.api('POST', `crm/stock/${enc(it.id)}/move`, body);
        T.toast(`${esc(it.name)}: теперь ${T.num(r.qty)} ${esc(it.unit || '')}`);
        (done || T.refresh)();
      },
    });
    const why = T.$('[name=why]', inn), jobf = T.$('[data-jobf]', inn), nIn = T.$('[name=n]', inn), diff = T.$('[data-diff]', inn);
    const upd = () => {
      if (why) jobf.hidden = !(why.value === 'job' || why.value === 'return');
      const n = dec(nIn.value);
      if (n == null || Number.isNaN(n)) { diff.textContent = ''; return; }
      const after = mode === 'count' ? n : mode === 'in' ? Number(it.qty) + n : Number(it.qty) - n, dl = after - Number(it.qty);
      diff.textContent = mode === 'count' ? (dl ? `Разница: ${dl > 0 ? '+' : '−'}${T.num(Math.abs(dl))} ${it.unit || ''}` : 'Совпадает с системой.') : `Станет: ${T.num(after)} ${it.unit || ''}${after < 0 ? ' — меньше нуля: похоже, пора сделать пересчёт' : ''}`;
    };
    why?.addEventListener('change', upd); nIn.addEventListener('input', upd); upd();
  };

  /* ---------- позиция: новая и правка ---------- */
  function itemForm(it) {
    const kinds = T.S.meta?.stock_kinds || [];
    T.formModal({
      title: it ? esc(it.name) : 'Новая позиция', cols: 'form--2',
      sub: it ? 'Остаток здесь не меняется — для этого есть «Приход», «Списание» и «Пересчёт».' : 'Например, новый вид коробок или чехлов.',
      body: `<label class="fld wide"><span>Название</span><input name="name" maxlength="80" required value="${esc(it?.name || '')}" autocomplete="off"></label>
        <label class="fld"><span>Вид</span><select name="kind">${kinds.map((k) => `<option value="${esc(k.id)}" ${k.id === (it?.kind || 'other') ? 'selected' : ''}>${esc(MOS.t(k.t, 'ru'))}</option>`).join('')}</select></label>
        <label class="fld"><span>В чём считаем</span><input name="unit" maxlength="12" value="${esc(it?.unit || 'шт')}" placeholder="шт, рул., м, кг"></label>
        ${it ? '' : '<label class="fld"><span>Сколько есть сейчас</span><input name="qty" inputmode="decimal" placeholder="0"></label>'}
        <label class="fld"><span>Минимальный остаток</span><input name="min_qty" inputmode="decimal" value="${esc(String(it?.min_qty ?? '').replace('.', ','))}" placeholder="0"><small>Ниже — система напомнит: «мало».</small></label>
        ${T.isOwner() ? `<label class="fld fld--zl"><span>Цена закупки за единицу</span><input name="price" inputmode="decimal" value="${T.zlInput(it?.price)}" placeholder="0"><small>Для расчёта прибыли заказа.</small></label>` : ''}
        <label class="chk wide"><input type="checkbox" name="reusable" ${it?.reusable ? 'checked' : ''}>Многоразовое снаряжение (одеяла, ремни, тележки) — возвращается с заказа</label>
        ${it ? `<label class="chk wide"><input type="checkbox" name="active" ${it.active ? 'checked' : ''}>Используем (снять галочку — убрать из списка)</label>` : ''}`,
      onSubmit: async (d) => {
        if (!d.name) T.bad('Укажите название.');
        const min = dec(d.min_qty), q = dec(d.qty), price = T.isOwner() ? T.parseZl(d.price) : null;
        if ([min, q, price].some(Number.isNaN) || (min != null && min < 0) || (q != null && q < 0)) T.bad('Числа — цифрами, не меньше нуля.');
        const b = { name: d.name, kind: d.kind, unit: d.unit || 'шт', min_qty: min || 0, reusable: !!d.reusable, ...(price != null ? { price } : {}) };
        if (it) await T.api('PATCH', `crm/stock/${enc(it.id)}`, { ...b, active: !!d.active });
        else await T.api('POST', 'crm/stock', { ...b, ...(q ? { qty: q } : {}) });
        T.toast(it ? 'Позиция сохранена' : `«${esc(d.name)}» добавлена на склад`); T.refresh();
      },
    });
  }

  /* ---------- история ---------- */
  const moveRows = (moves, withItem) => moves.map((m) => ({ c: [esc(T.dt(m.at)), ...(withItem ? [esc(m.item_name || '')] : []), esc(T.stockReason(m.reason)),
    `<span class="${m.delta > 0 ? 'delta-in' : m.delta < 0 ? 'delta-out' : ''}">${m.delta > 0 ? '+' : m.delta < 0 ? '−' : ''}${T.num(Math.abs(m.delta))} ${esc(m.unit || '')}</span>`,
    m.job_id ? `<a class="lnk mono" href="#/job/${enc(m.job_id)}">${esc(m.job_id)}</a>` : '', esc(m.by_name || ''), esc(m.note || '')] }));
  const moveCols = (withItem) => [['Когда'], ...(withItem ? [['Позиция']] : []), ['Что'], ['Сколько', 'r'], ['Заказ'], ['Кто'], ['Заметка', 'wrap']];
  async function history(it) {
    let moves;
    try { moves = (await T.api('GET', `crm/stock/moves?item=${enc(it.id)}&limit=200`)).moves; } catch (e) { T.fail(e); return; }
    T.modal(`<h3>История: ${esc(it.name)}</h3><p class="muted">Сейчас: ${T.num(it.qty)} ${esc(it.unit || '')}. Свежие движения сверху.</p>
      ${moves.length ? T.tbl(moveCols(false), moveRows(moves, false)) : T.empty('Движений ещё не было. Запишите первый приход — и остаток появится.', 'stock', 'empty--s')}`, { wide: true, focus: false });
  }

  const table = (list) => {
    const own = T.isOwner();
    const cols = [['Позиция'], ['Остаток', 'r'], ['Минимум', 'r'], ...(own ? [['Цена', 'r'], ['На сумму', 'r']] : []), ['', 'r', '']];
    return T.tbl(cols, list.map((it) => ({ a: `class="${it.low ? 'is-low' : ''} ${it.active ? '' : 'is-dim'}"`, c: [
      `<div><b>${esc(it.name)}</b>${it.active ? '' : ' <span class="st st--mute">не используем</span>'}<br><small class="muted">${esc(T.stockKind(it.kind))}</small></div>`,
      `<span class="qty">${qty(it)}</span>${it.low ? ' <span class="st st--bad">мало</span>' : ''}`, it.min_qty ? `${T.num(it.min_qty)} ${esc(it.unit || '')}` : '—',
      ...(own ? [it.price ? T.zlc(it.price) : '—', it.value ? T.zl(it.value) : '—'] : []),
      `<span class="row-acts"><button class="btn btn--s" type="button" data-mv="in" data-id="${esc(it.id)}">${ico('plus')}Приход</button><button class="btn btn--s" type="button" data-mv="out" data-id="${esc(it.id)}">${ico('minus')}Списать</button><button class="btn btn--s" type="button" data-more="${esc(it.id)}" aria-label="Ещё: пересчёт, история, изменить">${ico('dots')}</button></span>`] })));
  };

  T.page('stock', {
    title: 'Склад',
    async render() {
      const [r, mv] = await Promise.all([T.api('GET', `crm/stock${showAll ? '?all=1' : ''}`), T.api('GET', 'crm/stock/moves?limit=15').catch(() => ({ moves: [] }))]);
      items = r.items || [];
      const cons = items.filter((i) => !i.reusable), gear = items.filter((i) => i.reusable), low = items.filter((i) => i.low);
      const empty = items.every((i) => !Number(i.qty));
      const kpi = [['Позиций', items.length, `${cons.length} расходных · ${gear.length} многоразовых`], ['Заканчивается', low.length, low.length ? low.slice(0, 2).map((i) => i.name).join(', ') + (low.length > 2 ? '…' : '') : 'всего хватает', low.length > 0],
        ...(T.has(r, 'value') ? [['Остатки на сумму', T.zl(r.value), 'по закупочным ценам']] : [])];
      return `${T.head('Коробки, плёнка, скотч и снаряжение', 'Склад', `<button class="btn btn--tape" type="button" data-add>${ico('plus')}Позиция</button>`)}
      <div class="kpis kpis--3">${kpi.map(([a, v, s, hot], i) => `<div class="kpi ${hot ? 'kpi--warn' : ''}" style="--i:${i}"><span>${a}</span><b data-drum>${esc(String(v))}</b><small>${esc(s)}</small></div>`).join('')}</div>
      ${empty ? `<div class="banner banner--info">${ico('info')}<p><b>Склад пока пустой.</b> Пересчитайте, что есть, и нажмите «Приход» у каждой позиции — дальше система будет считать сама.</p></div>` : ''}
      <div class="sec-h"><h2>Расходные материалы</h2><span>уходят на заказ: списываются после переезда</span></div>
      <div class="card card--flush">${cons.length ? table(cons) : T.empty('Расходных позиций нет. Нажмите «Позиция», чтобы добавить коробки, скотч или плёнку.', 'stock', 'empty--s')}</div>
      <div class="sec-h"><h2>Многоразовое снаряжение</h2><span>возвращается с заказа: одеяла, ремни, тележки</span></div>
      <div class="card card--flush">${gear.length ? table(gear) : T.empty('Снаряжения нет. Добавьте позицию и отметьте «Многоразовое».', 'stock', 'empty--s')}</div>
      <p class="hint" style="margin-top:14px"><label class="chk" style="display:inline-flex"><input type="checkbox" data-all ${showAll ? 'checked' : ''}>Показать и те, что больше не используем</label></p>
      <div class="sec-h"><h2>Последние движения</h2><span>кто, когда и зачем менял остаток</span></div>
      <div class="card card--flush">${mv.moves.length ? T.tbl(moveCols(true), moveRows(mv.moves, true)) : T.empty('Движений ещё не было.', 'clock', 'empty--s')}</div>`;
    },
    after() {
      T.$('[data-add]')?.addEventListener('click', () => itemForm(null));
      T.$('[data-all]')?.addEventListener('change', (e) => { showAll = e.target.checked; T.refresh(); });
      T.$$('[data-mv]').forEach((b) => b.addEventListener('click', () => T.stockMove(by(b.dataset.id), b.dataset.mv)));
      T.$$('[data-more]').forEach((b) => b.addEventListener('click', () => {
        const it = by(b.dataset.more);
        T.pop(b, `<p class="pop__h"><b>${esc(it.name)}</b></p><button type="button" data-a="count">Пересчёт (инвентаризация)</button><button type="button" data-a="hist">История движений</button><button type="button" data-a="edit">Изменить позицию</button>`, (p) => {
          T.$$('[data-a]', p).forEach((x) => x.addEventListener('click', () => { T.closePop(); if (x.dataset.a === 'count') T.stockMove(it, 'count'); else if (x.dataset.a === 'hist') history(it); else itemForm(it); }));
        });
      }));
    },
  });
})();
