/*
 * MELBUS — кабинет клиента /t/, этап 2 (23.12.2026, docs/crm/STAGE2.md §12.6–8, §9, §10): после приёмки.
 *   «Протокол приёмки» — отдельная страница #<токен>/protocol (GET t/<токен>/protocol), печать и PDF через браузер (@media print);
 *   оценка: ≥ 4 и задана ссылка в настройках фирмы (public.review_url) → «Оставить отзыв в Google»; ≤ 3 → «Расскажите, что не так»;
 *   сообщение о проблеме (рекламация): текст + до 5 фото (сжимаются на телефоне, PUT t/<токен>/photo/<uuid>), статус и ответ фирмы;
 *   Telegram: «Получать сообщения о переезде» (POST t/<токен>/tg → ссылка на бота), «Отключить»; без подключённого бота блока нет.
 * Отзывов и оценок на странице не показываем и не выдумываем — только ссылка на форму отзыва, заданная владельцем.
 * Подключается после /t/app.js и регистрирует блоки в window.MTA. Тексты — /t/i18n.js (4 языка).
 */
(() => {
  'use strict';
  const A = window.MTA;
  const { S, U, I, t, zl, mt, esc, $, app, NO, sk, pub, FN, ACT, FORM, HELP, VIEW } = A;
  const dayMonth = (ymd) => U.fmtDate(ymd, { day: 'numeric', month: 'long' });
  const qty = (x) => (x.qty > 1 ? ` × ${esc(x.qty)}` : '');

  /* ---------- протокол приёмки ---------- */
  function protHtml(j) {
    if (!j.protocol) return '';
    return `<h2>${esc(t('protH'))}</h2><div class="card frm"><p class="muted">${esc(t('protP'))}</p>
      <a class="btn btn--dark btn--block" href="#${esc(S.token)}/protocol">${I.doc}<span>${esc(t('protOpen'))}</span></a></div>`;
  }
  const protKey = (lng) => `mos-t-prot-${S.token}-${lng}`;
  const backLink = () => `<a class="back" href="#${esc(S.token)}">${I.back}<span>${esc(t('protBack'))}</span></a>`;

  function drawProt(P) {
    const m = S.meta || {};
    const stageName = (s) => mt(m.stages?.find((x) => x.n === s.stage)?.client) || s.key;
    const payName = (id) => mt(m.pay_methods?.find((x) => x.id === id)?.t) || id || '';
    const addr = (a) => (a ? `${a.address || ''} · ${U.floorText(a)}${a.floor ? ` · ${t(a.lift ? 'lift' : 'noLift')}` : ''}` : '—');
    const row = (a, b, sub, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${a}${sub ? `<small>${sub}</small>` : ''}</td><td class="r">${b || ''}</td></tr>`;
    const tbl = (rows) => (rows.length ? `<table class="doc__t">${rows.join('')}</table>` : '');
    const sec = (h, body) => (body ? `<section class="doc__sec"><h3>${esc(h)}</h3>${body}</section>` : '');
    const dateY = U.validYmd(P.date) ? U.fmtDate(P.date, { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
    const h = P.handover || {}, bx = P.boxes || {};
    const crew = (P.crew || []).map((c) => `${c.name}${A.roleName(c.role) ? ` (${A.roleName(c.role).toLowerCase()})` : ''}`).join(', ');
    const plates = [...new Set((P.crew || []).map((c) => c.plate).filter(Boolean))].join(', ');
    const steps = (P.stages || []).filter((s) => s.status === 'done' && s.key !== 'back');
    const hourly = P.pay === 'hourly', pkg = A.levelName(P.level) || 'MELBUS';
    const money = [row(esc(t(hourly ? 'rowPriceH' : 'rowPrice', { pkg })), esc(zl(P.price)))];
    if (P.extras_total > 0) money.push(row(esc(t('rowExtras')), '+' + esc(zl(P.extras_total))));
    money.push(row(esc(t('rowTotal')), esc(zl(P.total)), '', 'sum'));
    for (const p of P.payments || []) money.push(row(`${esc(MT.L['pk2_' + p.kind] ? t('pk2_' + p.kind) : t('rowPaid'))}${payName(p.method) ? ` · ${esc(payName(p.method))}` : ''}`, (p.kind === 'refund' ? '+' : '−') + esc(zl(p.amount)), esc(U.fmtDT(p.paid_at))));
    money.push(row(esc(t('rowDue')), esc(zl(P.due)), '', 'sum'));
    const extras = (P.changes || []).map((c) => row(`${esc(c.title)}${qty(c)}`, c.status === 'rejected' ? `<s>${esc(zl(c.sum))}</s>` : esc(zl(c.sum)),
      // отказ — просто «отказ»; согласие — как именно согласовано (онлайн, подписью на месте, по телефону), когда и кем
      esc([c.status !== 'rejected' && MT.L['via_' + c.approved_via] ? t('via_' + c.approved_via) : MT.L['cs_' + c.status] ? t('cs_' + c.status) : '', c.approved_at ? U.fmtDT(c.approved_at) : '', c.approved_name || ''].filter(Boolean).join(' · '))));
    const remarks = (P.remarks || []).length
      ? tbl(P.remarks.map((r) => row(esc(r.text || ''), esc(MT.L['cst_' + r.status] ? t('cst_' + r.status) : ''), esc(U.fmtDT(r.at)))))
      : `<p>${esc(t('pr_noRemarks'))}</p>`;
    const firm = [P.company?.name, P.company?.address, P.company?.nip ? `NIP ${P.company.nip}` : ''].filter(Boolean).map(esc).join(' · ');
    app.innerHTML = `<header class="hero hero--doc noprint"><div class="in">${A.topRow()}${backLink()}
        <h1>${esc(t('protH'))}</h1><p class="hero__when"><span>${esc(t('moveNo', { id: P.id }))} · ${esc(dateY)}</span></p>
        <div class="acts"><button type="button" class="btn btn--tape" data-act="print">${I.print}<span>${esc(t('protPrint'))}</span></button></div></div></header>
      <main class="sheet"><div class="in"><article class="doc" id="doc">
        <header class="doc__head"><img class="doc__logo" src="/brand/melbus-light.svg" alt="MELBUS" width="112" height="24"><div><h2 class="doc__h">${esc(t('protH'))}</h2><p>${esc(t('moveNo', { id: P.id }))}</p></div></header>
        <dl class="doc__grid">
          <div><dt>${esc(t('pr_date'))}</dt><dd>${esc(dateY)}</dd></div>
          <div><dt>${esc(t('pr_at'))}</dt><dd>${esc(U.fmtDT(h.at) || '—')}</dd></div>
          <div><dt>${esc(t('pr_client'))}</dt><dd>${esc(P.client?.name || '—')}</dd></div>
          <div><dt>${esc(t('pr_pkg'))}</dt><dd>${esc(pkg)}</dd></div>
          <div class="wide"><dt>${esc(t('from'))}</dt><dd>${esc(addr(P.from))}</dd></div>
          <div class="wide"><dt>${esc(t('to'))}</dt><dd>${esc(addr(P.to))}</dd></div>
          ${crew ? `<div class="wide"><dt>${esc(t('crewH'))}</dt><dd>${esc(crew)}${plates ? ` · ${esc(plates)}` : ''}</dd></div>` : ''}
        </dl>
        ${sec(t('pr_steps'), tbl(steps.map((s) => row(esc(stageName(s)), esc(U.fmtDT(A.stageTime(s)))))))}
        ${sec(t('itemsH'), tbl((P.items || []).map((i) => row(`${esc(i.name)}${qty(i)}`, i.done ? esc(t('pr_done')) : '', esc(i.spec || '')))))}
        ${bx.total ? sec(t('boxesH'), `<p>${esc(t('pr_boxesV', { a: bx.delivered, b: bx.total }))}${bx.unpacked ? ` · ${esc(t('unpOf', { a: bx.unpacked, b: bx.total }))}` : ''}</p>`) : ''}
        ${sec(t('inclH'), tbl((P.included || []).map((x) => row(`${esc(x.title)}${qty(x)}`, x.done ? esc(t('pr_done')) : ''))))}
        ${sec(t('pr_extras'), tbl(extras))}
        ${sec(t('moneyH'), tbl(money))}
        ${sec(t('pr_remarks'), remarks)}
        ${h.note ? sec(t('pr_note'), `<p>${esc(h.note)}</p>`) : ''}
        <section class="doc__sec doc__sign"><h3>${esc(t('pr_sign'))}</h3>
          ${h.signature ? `<img class="doc__sig" src="/api/os/media/${encodeURIComponent(h.signature)}?k=${encodeURIComponent(S.token)}&sig=1" alt="${esc(t('pr_sign'))}">` : `<p class="muted">${esc(t('pr_noSign'))}</p>`}
          <p>${esc([h.name || P.client?.name || '', U.fmtDT(h.at)].filter(Boolean).join(' · '))}</p></section>
        ${firm ? `<footer class="doc__foot">${firm}</footer>` : ''}
      </article></div></main>
      <footer class="foot noprint"><div class="in">${A.footBasic()}</div></footer>`;
    OS.grain('.hero');
    OS.magnetic('.btn--tape');
    OS.enter(app, { heads: '.hero h1', drums: NO });
  }

  VIEW.protocol = async (token) => {
    const lng = MT.lang, here = () => S.token === token && S.sub === 'protocol' && MT.lang === lng;
    document.title = `${t('protH')} · MELBUS`;
    scrollTo(0, 0);
    let P = null;
    try { P = JSON.parse(U.ls.get(protKey(lng)) || 'null'); } catch (e) { P = null; }
    if (P) drawProt(P);
    else A.renderShell(`${backLink()}<p class="hero__k">${esc(t('loading'))}</p><div class="skel" style="height:34px;width:60%;opacity:.12"></div>`, '<div class="sec"><div class="skel" style="height:320px"></div></div>');
    try {
      const [meta, d] = await Promise.all([MOS.meta().catch(() => S.meta), MOS.api('GET', `t/${token}/protocol?lang=${lng}`)]);
      if (!here()) return;
      S.meta = meta || S.meta;
      U.ls.set(protKey(lng), JSON.stringify(d.protocol));
      drawProt(d.protocol);
    } catch (e) {
      if (!here() || P) return;   // без сети остаётся сохранённый протокол
      if (e && e.code === 'not_found') { location.hash = token; return; }
      const wait = e && e.code === 'not_ready';
      A.renderShell(`${backLink()}<div class="state"><h1>${esc(t(wait ? 'protH' : e && e.code === 'offline' ? 'offlineH' : 'errH'))}</h1><p>${esc(t(wait ? 'protWaitP' : e && e.code === 'offline' ? 'offlineP' : 'protErrP'))}</p>
        ${wait ? '' : `<button type="button" class="btn btn--tape" data-act="prot-retry">${esc(t('retry'))}</button>`}</div>`);
    }
  };
  ACT.print = () => window.print();
  ACT['prot-retry'] = () => A.route();
  addEventListener('online', () => { if (S.sub === 'protocol') A.route(); });

  /* ---------- оценка → отзыв или «что не так» ---------- */
  function rateHtml(j) {
    if (sk(j) !== 'done') return '';
    const r = Number(j.rating) || 0;
    if (r && !S.ui.rateEdit) {
      const url = pub().review_url;
      let body;
      if (r >= 4) {
        body = url && /^https:\/\//.test(url)
          ? `<p>${esc(t('reviewP'))}</p><a class="btn btn--tape btn--block" href="${esc(url)}" target="_blank" rel="noopener" data-review>${esc(t('reviewBtn'))}</a>`
          : `<p class="muted">${esc(t('rateGoodP'))}</p>`;
      } else if ((j.claims || []).length) body = `<p class="muted">${esc(t('rateBadSent'))}</p>`;
      else body = `<p>${esc(t('rateBadP'))}</p><button type="button" class="btn btn--dark btn--block" data-act="${j.can_claim ? 'claim-low' : 'go-msg'}">${esc(t('rateBadBtn'))}</button>`;
      return `<h2>${esc(t('rateThanks'))}</h2><div class="card rated"><div class="rated__top">
        <div class="stars stars--show" role="img" aria-label="${esc(t('star', { n: r }))}">${[1, 2, 3, 4, 5].map((n) => `<span class="${n <= r ? '' : 'off'}">${I.star}</span>`).join('')}</div>
        <button type="button" class="btn--text" data-act="rate-edit">${esc(t('rateEdit'))}</button></div>${body}</div>`;
    }
    return `<h2>${esc(t('rateH'))}</h2><form class="card frm" data-rate novalidate>
      <p class="muted">${esc(t('rateP'))}</p>
      <div class="stars" role="radiogroup" aria-label="${esc(t('rateH'))}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" data-star="${n}" aria-label="${esc(t('star', { n }))}">${I.star}</button>`).join('')}</div>
      <label class="field">${esc(t('rateComment'))}<textarea name="comment" data-keep="rate-comment" maxlength="1000" rows="3"></textarea></label>
      <p class="err" data-err role="alert" hidden></p>
      <button type="submit" class="btn btn--tape btn--block">${esc(t('rateSend'))}</button></form>`;
  }
  FORM.push(['[data-rate]', (f) => A.busy(f.querySelector('button[type="submit"]'), async () => {
    A.showErr(f, '');
    if (!S.rateN) { A.showErr(f, t('ratePick')); return; }
    try {
      await MOS.api('POST', `t/${S.token}/rate`, { rating: S.rateN, comment: f.elements.comment.value.trim() || undefined });
      S.ui.rateEdit = false;
      await A.load();
      A.render();
    } catch (e) { A.showErr(f, A.errText(e)); }
  })]);
  ACT['rate-edit'] = () => { S.ui.rateEdit = true; S.rateN = Number(S.job.rating) || 0; A.render(); A.applyStars(); };

  /* ---------- сообщение о проблеме ---------- */
  const phKey = () => `mos-t-claimph-${S.token}`;   // фото, уже загруженные к ещё не отправленному сообщению (переживают перезагрузку)
  const phGet = () => { try { const a = JSON.parse(U.ls.get(phKey()) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 5) : []; } catch (e) { return []; } };
  const phSet = (a) => U.ls.set(phKey(), JSON.stringify(a));
  const CK = ['damage', 'delay', 'other'], CST = ['new', 'work', 'done'];

  function claimHtml(j) {
    const list = j.claims || [];
    if (!j.can_claim && !list.length) return '';
    const items = list.map((c) => {
      const st = CST.includes(c.status) ? c.status : 'new', kind = CK.includes(c.kind) ? c.kind : 'other';
      return `<div class="card claim"><div class="claim__top"><span class="chip chip--${st}">${esc(t('cst_' + st))}</span><span>${esc(t('ck_' + kind))} · ${esc(U.fmtDT(c.reported_at))}</span></div>
        <p>${esc(c.text || '')}</p>
        ${(c.photos || []).length ? `<div class="photos">${c.photos.map((id, i) => `<button type="button" class="ph" data-act="claim-ph" data-cid="${esc(c.id)}" data-i="${i}"><img src="${U.media(id, S.token, true)}" alt="${esc(t('phN', { n: i + 1 }))}" loading="lazy"></button>`).join('')}</div>` : ''}
        ${c.client_text ? `<div class="reply"><p class="dlg__h">${esc(t('claimReply'))}</p><p>${esc(c.client_text)}</p></div>` : st !== 'done' ? `<p class="small muted">${esc(t('claimWait'))}</p>` : ''}</div>`;
    }).join('');
    let form = '';
    if (!j.can_claim) form = `<div class="card"><p class="muted">${esc(t('claimClosedP'))}</p></div>`;
    else if (S.ui.claimOpen) {
      const ph = phGet(), kind = CK.includes(S.ui.claimKind) ? S.ui.claimKind : 'damage';
      form = `<form class="card frm" data-claim novalidate>
        <fieldset class="seg"><legend>${esc(t('claimKindL'))}</legend>${CK.map((k) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''}><span>${esc(t('ck_' + k))}</span></label>`).join('')}</fieldset>
        <label class="field">${esc(t('claimText'))}<textarea name="text" data-keep="claim-text" rows="4" maxlength="2000" placeholder="${esc(t('claimTextPh'))}"></textarea></label>
        <div><p class="field__l">${esc(t('claimPhotos'))}</p><div class="upl">${ph.map((id, i) => `<span class="upl__i"><img src="${U.media(id, S.token, true)}" alt="${esc(t('phN', { n: i + 1 }))}">
          <button type="button" class="upl__x" data-act="claim-ph-x" data-id="${esc(id)}" aria-label="${esc(t('phRemove', { n: i + 1 }))}"><i>${I.x}</i></button></span>`).join('')}
          ${ph.length < 5 ? `<label class="upl__add${S.ui.claimUp ? ' is-busy' : ''}">${I.plus}<span>${esc(t(S.ui.claimUp ? 'phUp' : 'claimAdd'))}</span><input type="file" class="sr" accept="image/*" multiple data-claim-file></label>` : ''}</div></div>
        <p class="err" data-err role="alert" hidden></p>
        <div class="stack"><button type="submit" class="btn btn--dark btn--block">${esc(t('msgSend'))}</button>
          <button type="button" class="btn--text" data-act="claim-close">${esc(t('close'))}</button></div></form>`;
    } else {
      const until = j.claim_until ? dayMonth(U.ymdWarsaw(new Date(j.claim_until))) : '';
      form = `<div class="card frm">${list.length ? '' : `<p class="muted">${esc(t('claimP'))}</p>`}
        ${S.ui.claimOk ? `<p class="note-ok" role="status">${I.check}<span>${esc(t('claimOk'))}</span></p>` : ''}
        <button type="button" class="btn btn--block" data-act="claim-open">${esc(t(list.length ? 'claimMore' : 'claimBtn'))}</button>
        ${until ? `<p class="small muted">${esc(t('claimUntil', { d: until }))}</p>` : ''}</div>`;
    }
    return `<h2>${esc(t('claimH'))}</h2>${items}${form}`;
  }
  function openClaim() {
    S.ui.claimOpen = true; S.ui.claimOk = 0;
    A.render();
    const f = $('[data-claim]');
    if (!f) return;
    f.scrollIntoView({ block: 'start', behavior: U.reduce() ? 'auto' : 'smooth' });
    f.elements.text.focus({ preventScroll: true });
  }
  ACT['claim-open'] = openClaim;
  ACT['claim-low'] = openClaim;
  ACT['claim-close'] = () => { S.ui.claimOpen = false; A.render(); };
  ACT['claim-ph-x'] = (el) => { phSet(phGet().filter((x) => x !== el.dataset.id)); A.render(); };
  ACT['claim-ph'] = (el) => {
    const c = (S.job.claims || []).find((x) => x.id === el.dataset.cid);
    if (c) U.openViewer(c.photos.map((id, i) => ({ src: U.media(id, S.token, false), cap: t('phN', { n: i + 1 }) })), Number(el.dataset.i) || 0);
  };
  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (!el.matches || !S.job) return;
    if (el.name === 'kind' && el.closest('[data-claim]')) { S.ui.claimKind = el.value; S.sec.claim = claimHtml(S.job); return; }
    if (!el.matches('[data-claim-file]') || S.ui.claimUp) return;
    const files = [...el.files];
    el.value = '';
    if (!files.length) return;
    let err = '';
    S.ui.claimUp = true; A.render();
    for (const file of files) {
      if (phGet().length >= 5) { err = t('phMax'); break; }
      try {
        const { main, thumb } = await U.compress(file);
        const id = MOS.uuid().toLowerCase();
        await MOS.api('PUT', `t/${S.token}/photo/${id}`, main);
        phSet([...phGet(), id]);
        await MOS.api('PUT', `t/${S.token}/photo/${id}?thumb=1`, thumb).catch(() => {});
      } catch (x) {
        const code = x && x.code;
        err = code ? A.errText(x, { limit: t('phMax'), size: t('phBad'), type: t('phBad'), storage_off: t('phOff'), claim_closed: t('claimClosedP') }) : t('phBad');
        if (code === 'offline' || code === 'storage_off' || code === 'claim_closed' || code === 'limit') break;
      }
    }
    S.ui.claimUp = false; A.render();
    if (err) A.showErr($('[data-claim]'), err);
  });
  FORM.push(['[data-claim]', (f) => A.busy(f.querySelector('button[type="submit"]'), async () => {
    const text = f.elements.text.value.trim();
    A.showErr(f, '');
    if (S.ui.claimUp) return;
    if (text.length < 5) { A.showErr(f, t('claimNeed')); f.elements.text.focus(); return; }
    try {
      await MOS.api('POST', `t/${S.token}/claim`, { text, kind: CK.includes(S.ui.claimKind) ? S.ui.claimKind : 'damage', photos: phGet() });
      phSet([]); S.ui.claimOpen = false; S.ui.claimOk = 1;
      await A.load();
      A.render();
      A.scrollToSec('claim');
    } catch (e) {
      A.showErr(f, A.errText(e, { limit: t('errClaimLimit'), text: t('claimNeed'), claim_closed: t('claimClosedP') }));
      if (e.code === 'claim_closed') A.load();
    }
  })]);

  /* ---------- Telegram ---------- */
  function tgPart(j) {
    if (!pub().tg_bot || sk(j) === 'cancelled') return '';
    if (j.tg) {
      return `<div class="card tgc"><div class="tgc__row">${I.tg}<div><b>${esc(t('tgOn'))}</b><p class="small muted">${esc(t('tgOnP'))}</p></div></div>
        <button type="button" class="btn--text" data-act="tg-off" style="justify-self:start">${esc(t('tgOff'))}</button></div>`;
    }
    const url = S.ui.tgUrl;
    return `<div class="card tgc"><div class="tgc__row">${I.tg}<div><b>${esc(t('tgT'))}</b><p class="small muted">${esc(t('tgP'))}</p></div></div>
      ${url ? `<a class="btn btn--dark btn--block" href="${esc(url)}" target="_blank" rel="noopener" data-tg-open>${esc(t('tgOpen'))}</a><p class="small muted">${esc(t('tgHint'))}</p>`
        : `<button type="button" class="btn btn--block" data-act="tg-on">${esc(t('tgBtn'))}</button>`}</div>`;
  }
  HELP.push(tgPart);
  ACT['tg-on'] = (el) => A.busy(el, async () => {
    try {
      const d = await MOS.api('POST', `t/${S.token}/tg`, {});
      if (!/^https:\/\/t\.me\//.test(d.url || '')) throw new MOS.Err(0, 'bad');
      S.ui.tgUrl = d.url;
      A.render();
    } catch (e) {
      if (e.code === 'tg_off') { S.pub = { ...pub(), tg_bot: undefined }; A.render(); return; }   // бот отключён — блок скрываем
      U.toast(A.errText(e));
    }
  });
  ACT['tg-off'] = (el) => A.busy(el, async () => {
    try { await MOS.api('DELETE', `t/${S.token}/tg`); S.ui.tgUrl = ''; await A.load(); } catch (e) { U.toast(A.errText(e)); }
  });

  FN.prot = protHtml; FN.rate = rateHtml; FN.claim = claimHtml;
})();
