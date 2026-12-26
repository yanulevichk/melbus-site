/*
 * MELBUS — кабинет клиента /t/, этап 2 (23.12.2026, docs/crm/STAGE2.md §12.5): коробки.
 *   Поиск по содержимому (на странице, без запросов), пометки «Первая ночь» и «Хрупкое» словами, блок «Откройте первой»,
 *   «распаковано N из M» и отметка у каждой привезённой коробки (POST t/<токен>/box/<код>/unpack, { undo:true } — снять).
 * Подключается после /t/app.js: блок «Коробки» (FN.boxes) и окно коробки (MTA.dlgHtml). Тексты — /t/i18n.js (4 языка).
 */
(() => {
  'use strict';
  const A = window.MTA;
  const { S, U, I, t, esc, $, sk, group, FN, ACT, AFTER } = A;
  const rank = (x) => U.boxRank(x.status);
  const delivered = (x) => rank(x) >= 2;          // выгружена, в комнате или распакована
  const unpacked = (x) => rank(x) >= 4;
  /** для поиска: без регистра и диакритики («łóżko» найдётся по «lozko», «чай» — по «чаи») */
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  const tags = (x) => `${x.first_night ? `<span class="tag tag--night">${I.moon}${esc(t('firstNight'))}</span>` : ''}${x.fragile ? `<span class="tag tag--fragile">${I.glass}${esc(t('fragile'))}</span>` : ''}`;

  function boxesHtml(j) {
    const st = sk(j), bx = j.boxes || [];
    if (!bx.length) {
      return Number(j.level) === 3 && ['booked', 'confirmed', 'in_progress'].includes(st)
        ? `<h2>${esc(t('boxesH'))}</h2><div class="card"><p class="muted">${esc(t('boxesWait'))}</p></div>` : '';
    }
    const b = A.boxStats(j), rooms = A.rooms();
    const withPh = new Set((j.photos || []).filter((p) => p.box_code).map((p) => p.box_code));
    const ids = new Set(rooms.map((r) => r.id));
    const groups = rooms.map((r) => ({ r, list: bx.filter((x) => x.room === r.id) })).filter((g) => g.list.length);
    const lost = bx.filter((x) => !ids.has(x.room));
    if (lost.length) groups.push({ r: A.roomOf('other'), list: lost });
    groups.forEach((g) => g.list.sort((a, c) => (a.num || 0) - (c.num || 0)));
    const openDef = bx.length <= 16;
    const nUnp = bx.filter(unpacked).length, nDeliv = bx.filter(delivered).length;
    // галочки «распаковано» в списке — после переезда (или если клиент уже начал отмечать); пока переезд идёт, в списке — где коробка
    const ticks = group(j) === 'after' || nUnp > 0;
    const row = (x, r) => {
      const s = A.boxStatus(x.status), can = ticks && delivered(x), done = unpacked(x);
      const q = norm([x.contents, x.code, r.n, x.fragile ? t('fragile') : '', x.first_night ? t('firstNight') : ''].join(' '));
      return `<li data-q="${esc(q)}"${done ? ' class="is-unp"' : ''}><button type="button" class="bx" data-box="${esc(x.code)}" style="--c:${A.okColor(r.c)}">
        <span class="bx__n">${esc(U.num2(x.num))}</span>
        <span class="bx__c"><b${x.contents ? '' : ' class="muted"'}>${esc(x.contents || '—')}</b><small>${esc(x.code)}${tags(x)}${withPh.has(x.code) ? I.cam : ''}</small></span>
        ${can ? '<span></span>' : `<span class="chip chip--${s}">${esc(t('bs_' + s))}</span>`}${I.chev}</button>
        ${can ? `<button type="button" class="bxu" data-act="unpack" data-code="${esc(x.code)}" data-quiet="1" aria-pressed="${done}" aria-label="${esc(t(done ? 'unpUndo' : 'unpMark'))} — ${esc(r.n)} ${esc(U.num2(x.num))}"><i>${I.check}</i></button>` : ''}</li>`;
    };
    // после переезда главное — что осталось распаковать; пока переезд идёт — где коробки
    const top = nDeliv > 0 && ticks
      ? `<div class="card unp"><b data-unp>${esc(t('unpOf', { a: nUnp, b: bx.length }))}</b>
          <div class="prog prog--light" role="progressbar" aria-valuemin="0" aria-valuemax="${bx.length}" aria-valuenow="${nUnp}"><i style="--w:${Math.round((nUnp / bx.length) * 100)}%"></i></div>
          <p class="small muted">${esc(t(nUnp === bx.length ? 'unpAll' : 'unpP'))}</p></div>`
      : `<div class="counts">${[['cnt_packed', b.all], ['cnt_loaded', b.inVan], ['cnt_new', b.atNew]].map(([k, n]) => `<div class="count"><b data-num="${k}">${n}</b><span>${esc(t(k))}</span></div>`).join('')}</div>`;
    const night = bx.filter((x) => x.first_night && delivered(x) && !unpacked(x));
    const first = night.length ? `<div class="card first"><p class="first__h">${I.moon}${esc(t('openFirst'))}</p>${night.map((x) => `<button type="button" data-box="${esc(x.code)}">
      <span>${esc(A.roomOf(x.room).n)} · ${esc(U.num2(x.num))}${x.contents ? ` — ${esc(x.contents)}` : ''}</span>${I.chev}</button>`).join('')}</div>` : '';
    const search = bx.length >= 5 ? `<label class="search">${I.search}<span class="sr">${esc(t('boxSearch'))}</span>
      <input type="search" data-boxq data-keep="boxq" placeholder="${esc(t('boxSearchPh'))}" autocomplete="off" enterkeyhint="search"></label>` : '';
    return `<div class="sec__head"><h2>${esc(t('boxesH'))}</h2><span class="sec__aside">${b.all} ${esc(MT.plural(b.all, 'boxesN'))}</span></div>
      ${top}${first}${search}
      ${groups.map((g) => `<details class="room" data-room="${esc(g.r.id)}" style="--c:${A.okColor(g.r.c)}"${(S.roomOpen[g.r.id] ?? openDef) ? ' open' : ''}>
        <summary><span class="room__n">${esc(g.r.n)}</span><span class="room__c">${g.list.length} ${esc(MT.plural(g.list.length, 'boxesN'))}</span>${I.chev}</summary>
        <ul class="bxs">${g.list.map((x) => row(x, g.r)).join('')}</ul></details>`).join('')}
      <p class="boxnone" data-boxnone role="status" hidden>${esc(t('boxNone'))}</p>
      <p class="tip">${I.box}<span>${esc(t('boxesTip'))}</span></p>`;
  }

  /* поиск: прячем коробки и комнаты, в которых ничего не нашлось; комнаты с находками раскрываем */
  function applyFilter() {
    const inp = $('[data-boxq]');
    if (!inp) return;
    const q = norm(inp.value.trim());
    let any = false;
    document.querySelectorAll('#s-boxes details.room').forEach((d) => {
      let n = 0;
      d.querySelectorAll('li[data-q]').forEach((li) => { const ok = !q || li.dataset.q.includes(q); li.hidden = !ok; if (ok) n++; });
      d.hidden = !n;
      if (q && n) d.open = true;
      any = any || n > 0;
    });
    const none = $('[data-boxnone]');
    if (none) none.hidden = any || !q;
  }
  document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('[data-boxq]')) applyFilter(); });
  AFTER.push(applyFilter);

  /* окно коробки */
  function dlgHtml(x) {
    const r = A.roomOf(x.room), ph = A.sortedPhotos().filter((p) => p.box_code === x.code);
    const can = delivered(x), done = unpacked(x);
    const badges = [x.first_night ? `<span class="badge badge--night">${I.moon}${esc(t('firstNight'))}</span>` : '', x.fragile ? `<span class="badge badge--fragile">${I.glass}${esc(t('fragile'))}</span>` : ''].join('');
    return `<div class="dlg">
      <div class="dlg__top"><div><p class="small muted">${esc(t('code', { c: x.code }))}</p><h3 id="boxdlgT"><span class="swatch" style="--c:${A.okColor(r.c)}"></span>${esc(r.n)} · ${esc(U.num2(x.num))}</h3></div>
        <button type="button" class="dlg__x" data-act="dlg-close" aria-label="${esc(t('close'))}">${I.x}</button></div>
      ${badges ? `<div class="badges">${badges}</div>${x.first_night ? `<p class="small muted" style="margin-top:-8px">${esc(t('firstNightD'))}</p>` : ''}` : ''}
      <div><p class="dlg__h">${esc(t('inside'))}</p><p${x.contents ? '' : ' class="muted"'}>${esc(x.contents || t('noContents'))}</p></div>
      ${ph.length ? `<div><p class="dlg__h">${esc(t('boxPhotos'))}</p><div class="photos">${ph.map((p) => `<button type="button" class="ph" data-ph="${esc(p.id)}" data-set="box" data-code="${esc(x.code)}"><img src="${U.media(p.id, S.token, p.has_thumb)}" alt="${esc(A.photoCap(p))}" loading="lazy"></button>`).join('')}</div></div>` : ''}
      <div><p class="dlg__h">${esc(t('boxPath'))}</p>${U.boxPath(x)}</div>
      <div class="stack">${can ? `<button type="button" class="btn ${done ? '' : 'btn--tape '}btn--block" data-act="unpack" data-code="${esc(x.code)}">${done ? esc(t('unpUndo')) : `${I.check}<span>${esc(t('unpMark'))}</span>`}</button>` : ''}
        <button type="button" class="btn btn--block" data-act="dlg-close">${esc(t('close'))}</button></div></div>`;
  }

  ACT.unpack = (el) => A.busy(el, async () => {
    const code = el.dataset.code, x = (S.job.boxes || []).find((b) => b.code === code);
    if (!x) return;
    try {
      await MOS.api('POST', `t/${S.token}/box/${encodeURIComponent(code)}/unpack`, unpacked(x) ? { undo: true } : {});
      await A.load();
    } catch (e) {
      U.toast(A.errText(e, { box_not_delivered: t('errUnpack') }));
      if (e.code === 'box_not_delivered' || e.code === 'not_found') A.load();
    }
  });

  FN.boxes = boxesHtml;
  A.dlgHtml = dlgHtml;
})();
