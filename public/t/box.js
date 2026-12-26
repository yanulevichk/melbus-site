/*
 * MELBUS — страница QR коробки /b/MB-XXXXX (06.12.2026). HTML — public/b/index.html; этот файл лежит в /t/, потому что
 * правило «/b/*  /b/  200» в _redirects отдаёт index.html на ЛЮБОЙ адрес внутри /b/ (свои js/css там не открылись бы).
 * Код — из адреса (регистр не важен). Токены переездов, сохранённые на этом телефоне кабинетом /t/, уходят в ?k= —
 * свой видит содержимое, фото и путь коробки и может отметить «распаковано» (этап 2: POST t/<токен>/box/<код>/unpack);
 * чужой — только «Коробка MELBUS» и код с наклейки: ни комнаты, ни номера, ни содержимого.
 * API: GET /api/os/b/<код>?k=tok1,tok2&lang= (docs/crm/API.md, «Клиент»).
 */
(() => {
  'use strict';
  const { esc } = MOS;
  const U = MTU, I = U.ICON;
  const t = (k, v) => MT.t(k, v);
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const RE = /^MB-[A-HJ-NP-Z2-9]{5}$/;
  const NO = ':not(*)';

  MT.setLang(U.pickLang());
  document.documentElement.lang = MT.lang;

  // код из адреса: /b/MB-7F3K2, /b/mb-7f3k2/, /b/MB7F3K2
  let code = '';
  try { code = decodeURIComponent(location.pathname.replace(/^\/b\/?/, '').split('/')[0] || '').trim().toUpperCase(); } catch (e) { code = ''; }
  if (/^MB[A-Z0-9]{5}$/.test(code)) code = `MB-${code.slice(2)}`;

  let box = null, net = 'ok';

  /* цвет текста на полосе комнаты: белый или графит — что контрастнее */
  const lum = (hex) => {
    const c = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ink = (hex) => { const L = lum(hex); return (1.05 / (L + 0.05)) >= ((L + 0.05) / (lum('#10161D') + 0.05)) ? '#FFFFFF' : '#10161D'; };
  const okColor = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '#64748B');
  const boxStatus = (s) => (s === 'returned' ? 'unpacked' : U.BOX_ORDER.includes(s) ? s : 'packed');

  const top = () => `<div class="top"><a class="top__home" href="${MT.HOME[MT.lang]}"><img class="top__logo" src="/brand/melbus-dark.svg" alt="MELBUS" width="112" height="24"></a>${U.langSwitch()}</div>`;
  const about = () => `<div class="card about"><p>${esc(t('bAbout'))}</p><a class="btn btn--dark" href="${MT.HOME[MT.lang]}">${esc(t('bSite'))}</a></div>`;
  const foot = () => `<footer class="foot"><div class="in"><p>${esc(t('footer'))}</p></div></footer>`;

  function sticker(b, status) {
    const r = b.room, c = okColor(r?.c || '#10161D');
    const n = b.num ? U.num2(b.num) : '';
    return `<div class="stk" style="--c:${c};--ink:${ink(c)}">
      <div class="stk__band" aria-hidden="true">${n ? `<span>${esc(n)}</span>` : I.box}</div>
      <div class="stk__b"><img class="stk__logo" src="/brand/melbus-light.svg" alt="" width="92" height="20">
        <h1>${esc(r ? r.n : t('bTitle'))}${n ? `<span class="sr"> · ${esc(n)}</span>` : ''}</h1>
        <p class="stk__code">${esc(b.code)}</p>
        ${status ? `<span class="chip chip--${boxStatus(b.status)}">${esc(t('bs_' + boxStatus(b.status)))}</span>` : ''}</div></div>`;
  }

  function render() {
    document.title = `${code && RE.test(code) ? code + ' · ' : ''}${t('bTitleDoc')}`;
    let head = '', body = '';
    if (net !== 'ok' && !box) {
      head = `<div class="state"><h1>${esc(t(net === 'offline' ? 'offlineH' : 'errH'))}</h1><p>${esc(t(net === 'offline' ? 'offlineP' : 'errP'))}</p>
        <button type="button" class="btn btn--tape" data-act="retry">${esc(t('retry'))}</button></div>`;
    } else if (!box || !box.known || !box.used) {
      const free = box && box.known && !box.used;
      head = `<div class="state"><h1>${esc(t(free ? 'bFreeH' : 'bUnknownH'))}</h1><p>${esc(t(free ? 'bFreeP' : 'bUnknownP'))}</p>${RE.test(code) ? `<p class="stk__code" style="color:#8F9AA7">${esc(code)}</p>` : ''}</div>`;
      body = `<div class="sec">${about()}</div>`;
    } else if (box.mine) {
      const photos = (box.photos || []).slice().sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));
      const rk = U.boxRank(box.status), can = rk >= 2, done = rk >= 4;
      const badges = [box.fragile ? `<span class="badge badge--fragile">${I.glass}${esc(t('fragile'))}</span>` : '', box.first_night ? `<span class="badge badge--night">${I.moon}${esc(t('firstNight'))}</span>` : ''].join('');
      head = `<p class="hero__k">${esc(t('bMineK'))}${box.job ? ` · ${esc(t('moveNo', { id: box.job }))}` : ''}</p>${sticker(box, true)}`;
      body = `${badges ? `<section class="sec"><div class="badges">${badges}</div>${box.first_night ? `<p class="muted small" style="margin-top:8px">${esc(t('firstNightD'))}</p>` : ''}</section>` : ''}
        <section class="sec"><h2>${esc(t('inside'))}</h2><div class="card"><p class="inside${box.contents ? '' : ' muted'}">${esc(box.contents || t('noContents'))}</p></div></section>
        ${photos.length ? `<section class="sec"><h2>${esc(t('boxPhotos'))}</h2><div class="photos">${photos.map((p) => `<button type="button" class="ph" data-ph="${esc(p.id)}"><img src="${U.media(p.id, box.token, p.has_thumb)}" alt="${esc(U.fmtTime(p.taken_at))}" loading="lazy"></button>`).join('')}</div></section>` : ''}
        <section class="sec"><h2>${esc(t('bWhere'))}</h2><div class="card">${U.boxPath(box)}</div></section>
        <section class="sec"><div class="stack" style="gap:10px">${can ? `<button type="button" class="btn ${done ? '' : 'btn--tape '}btn--block" data-act="unpack">${done ? esc(t('unpUndo')) : `${I.check}<span>${esc(t('unpMark'))}</span>`}</button>` : ''}
          <a class="btn ${can && !done ? '' : 'btn--tape '}btn--block" href="/t/?lang=${MT.lang}#${esc(box.token)}">${esc(t('bOpen'))}${I.chev}</a></div></section>`;
    } else {
      // чужому — ничего о коробке, кроме того, что она едет с MELBUS (комната и номер тоже не показываются)
      head = sticker({ code: box.code }, false);
      body = `<section class="sec"><div class="card"><p>${esc(t('bStranger'))}</p><p class="muted small" style="margin-top:10px">${esc(t('bOwnerHint'))}</p></div></section>
        <section class="sec">${about()}</section>`;
    }
    app.innerHTML = `<header class="hero hero--box"><div class="in">${top()}${head}</div></header><main class="sheet"><div class="in">${body}</div></main>${foot()}`;
    OS.grain('.hero');
    OS.magnetic('.btn--tape');
    OS.enter(app, { heads: '.state h1, .sec > h2', imgs: '.ph img', rise: '.sheet .card, .sheet .badges, .sheet .btn--block', drums: NO });
  }

  function renderLoading() {
    app.innerHTML = `<header class="hero hero--box"><div class="in">${top()}<p class="hero__k">${esc(t('loading'))}</p><div class="skel" style="height:150px;opacity:.12;margin-top:22px"></div></div></header>
      <main class="sheet"><div class="in"><div class="sec"><div class="skel"></div></div></div></main>`;
  }

  async function load() {
    net = 'ok';
    if (!RE.test(code)) { box = { code, known: false }; await U.fontsReady; render(); return; }
    const k = U.moves.tokens().join(',');
    try {
      const d = await MOS.api('GET', `b/${code}?${k ? `k=${encodeURIComponent(k)}&` : ''}lang=${MT.lang}`);
      box = d.box;
    } catch (e) {
      if (e && e.code === 'not_found') box = { code, known: false };
      else { net = e && e.code === 'offline' ? 'offline' : 'error'; }
    }
    await U.fontsReady;
    render();
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-lang], [data-ph], [data-act]');
    if (!el) return;
    if (el.dataset.lang) {
      if (el.dataset.lang === MT.lang) return;
      U.setLang(el.dataset.lang);
      render(); load();
      return;
    }
    if (el.dataset.ph && box && box.mine) {
      const list = (box.photos || []).slice().sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));
      const i = Math.max(0, list.findIndex((p) => p.id === el.dataset.ph));
      U.openViewer(list.map((p) => ({ src: U.media(p.id, box.token, false), cap: `${box.room ? box.room.n + ' · ' + U.num2(box.num) + ' · ' : ''}${U.fmtTime(p.taken_at)}` })), i);
      return;
    }
    if (el.dataset.act === 'retry') { renderLoading(); load(); }
    if (el.dataset.act === 'unpack' && box && box.mine && !el.disabled) {
      const undo = U.boxRank(box.status) >= 4, lab = el.innerHTML;
      el.disabled = true; el.textContent = t('sending');
      MOS.api('POST', `t/${box.token}/box/${encodeURIComponent(box.code)}/unpack`, undo ? { undo: true } : {}).then(load, (err) => {
        el.disabled = false; el.innerHTML = lab;
        U.toast(t(err.code === 'offline' ? 'errOffline' : err.code === 'box_not_delivered' ? 'errUnpack' : 'errSend'));
      });
    }
  });
  addEventListener('online', () => { if (net !== 'ok') load(); });

  renderLoading();
  load();
})();
