/*
 * MELBUS — кабинет клиента «Мой переезд» (06.12.2026). Адрес: /t/?lang=pl#<track_token> (токен после # не уходит на сервер).
 * Без токена — список переездов, сохранённых на этом телефоне (localStorage «mos-my-moves»), или пустое состояние.
 * Данные: GET /api/os/t/<токен>?lang= (docs/crm/API.md, раздел «Клиент»); согласие на доп. работу — POST t/<токен>/change/<cid>;
 * оценка — POST t/<токен>/rate. Пока переезд идёт — обновление каждые 30 с и при возвращении на вкладку.
 * Тексты — /t/i18n.js (4 языка), помощники — /t/ui.js, «живой» слой — /os/os.js.
 * Этап 2 (23.12.2026, docs/crm/STAGE2.md §12): порядок блоков зависит от состояния заказа (orderFor); контакты и реквизиты фирмы —
 * GET public (только заданное); блоки этапа 2 лежат в /t/plan.js (оплата, подготовка, заметка, сообщения), /t/boxes.js (поиск и
 * распаковка), /t/after.js (протокол, отзыв, сообщение о проблеме, Telegram) и подключаются через window.MTA (FN, ACT, FORM, HELP, VIEW).
 */
(() => {
  'use strict';
  const { esc } = MOS;
  const U = MTU, I = U.ICON;
  const t = (k, v) => MT.t(k, v);
  const zl = (gr) => MOS.zl(gr, MT.lang);
  const mt = (rec) => MOS.t(rec, MT.lang);
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const boxDlg = $('#boxdlg');
  const NO = ':not(*)';   // «ничего» для OS.enter

  MT.setLang(U.pickLang());
  document.documentElement.lang = MT.lang;
  document.title = t('title');

  const S = {
    token: '', sub: '', job: null, meta: null, pub: null, ui: {}, at: 0, net: 'ok', loading: null, lastFetch: 0, timer: 0,
    built: '', sec: {}, nums: {}, pct: 0, liveT: '', seenImg: new Set(),
    flash: {}, rateN: 0, rateSent: 0, roomOpen: {}, photosAll: false, openBox: '', hintT: 0,
  };

  /* ---------- справочники и мелочи ---------- */
  const cachedMeta = () => { try { return JSON.parse(U.ls.get('mos-meta-v1') || 'null'); } catch (e) { return null; } };
  const SK = { booked: 'booked', confirmed: 'confirmed', in_progress: 'in_progress', done: 'done', closed: 'done', cancelled: 'cancelled' };
  const sk = (j) => SK[j.status] || 'confirmed';
  const stageLabel = (s) => mt(S.meta?.stages?.find((x) => x.n === s.stage)?.client) || s.key;
  const levelName = (id) => mt(S.meta?.levels?.find((x) => x.id === Number(id))?.t);
  const roleName = (id) => mt(S.meta?.roles?.find((x) => x.id === id)?.t);
  const rooms = () => (S.job?.rooms?.length ? S.job.rooms : (S.meta?.rooms || []).map((r) => ({ id: r.id, c: r.c, n: mt(r.n) })));
  const roomOf = (id) => rooms().find((r) => r.id === id) || { id, c: '#64748B', n: '' };
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const okIcon = (s) => (/^[A-Za-z0-9_-]{1,40}$/.test(String(s || '')) ? s : 'box');
  const okColor = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '#64748B');
  const boxStatus = (s) => (s === 'returned' ? 'unpacked' : U.BOX_ORDER.includes(s) ? s : 'packed');
  const nowIso = () => new Date().toISOString();
  const cachedPub = () => { try { return JSON.parse(U.ls.get('mos-public-v1') || 'null'); } catch (e) { return null; } };
  /** контакты и реквизиты фирмы: только то, что владелец задал в настройках (иначе полей нет — блоки скрыты) */
  const pub = () => S.pub || {};
  /** сколько задатка ещё не внесено */
  const depOwe = (j) => (j.deposit > 0 ? Math.max(0, j.deposit - (j.deposit_paid ?? j.paid ?? 0)) : 0);
  /** этап жизни заказа: before (до дня переезда) · today (день переезда, бригада ещё не начала) · day (идёт) · after · cancelled */
  const group = (j) => { const st = sk(j); return st === 'cancelled' ? 'cancelled' : st === 'done' ? 'after' : st === 'in_progress' ? 'day' : (U.validYmd(j.date) && U.dayDiff(j.date) <= 0 ? 'today' : 'before'); };
  /* точки расширения для файлов этапа 2 */
  const ACT = {}, FORM = [], HELP = [], AFTER = [], VIEW = {};

  /* шаги для клиента: без пропущенных и без «Возврата на базу» (вместо него — «Готово») */
  const visStages = (j) => (j.stages || []).filter((s) => s.status !== 'skipped' && s.key !== 'back');
  /** что происходит сейчас: активный шаг; если активного нет — «выехали»/«на месте» или следующий шаг */
  function phase(j) {
    const v = visStages(j);
    if (!v.length) return null;
    const act = v.find((s) => s.status === 'active');
    if (act) return act;
    let last = -1;
    v.forEach((s, i) => { if (s.status === 'done') last = i; });
    if (last < 0) return v[0];
    if (v[last].key === 'depart' || v[last].key === 'arrive') return v[last];
    return v[last + 1] || v[last];
  }
  const boxStats = (j) => {
    const b = j.boxes || [];
    const r = (x) => U.boxRank(x.status);
    return { all: b.length, loaded: b.filter((x) => r(x) >= 1).length, inVan: b.filter((x) => x.status === 'loaded').length, atNew: b.filter((x) => r(x) >= 2).length };
  };
  function progress(j) {
    const st = sk(j), v = visStages(j);
    if (st === 'done') return 100;
    if (st !== 'in_progress' || !v.length) return 0;
    const done = v.filter((s) => s.status === 'done').length, p = phase(j), b = boxStats(j);
    let part = 0;
    if (p && p.status !== 'done') {
      if (p.key === 'load' && b.all) part = b.loaded / b.all;
      else if (p.key === 'unload' && b.all) part = b.atNew / b.all;
      else if (p.status === 'active') part = 0.4;
    }
    return Math.max(3, Math.min(99, Math.round(((done + part) / v.length) * 100)));
  }
  const stageTime = (s) => (s.key === 'depart' ? s.ended_at || s.started_at : s.started_at || s.ended_at);
  const photoCap = (p) => {
    let k = MT.L['pk_' + p.kind] ? t('pk_' + p.kind) : t('pk_other');
    if (p.box_code) {
      const b = (S.job?.boxes || []).find((x) => x.code === p.box_code);
      if (b) k = `${roomOf(b.room).n} · ${U.num2(b.num)}`;
    }
    const tm = U.fmtTime(p.taken_at);
    return tm ? `${k} · ${tm}` : k;
  };
  const sortedPhotos = () => (S.job?.photos || []).slice().sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));

  /* ---------- общие куски ---------- */
  const topRow = () => `<div class="top"><img class="top__logo" src="/brand/melbus-dark.svg" alt="MELBUS" width="112" height="24">${U.langSwitch()}</div>`;
  const footBasic = () => `<p>${esc(t('footer'))}</p><p><a class="link" href="${MT.HOME[MT.lang]}">${esc(t('site'))}</a></p>`;

  /* ---------- секции страницы переезда ---------- */
  function headHtml(j) {
    const st = sk(j), many = U.moves.list().length > 1;
    const name = firstName(j.client?.name) || t('hello');
    const pkg = levelName(j.level);
    const from = j.from?.address || '', to = j.to?.address || '';
    return `${topRow()}
      ${many ? `<a class="back" href="/t/?lang=${MT.lang}">${I.back}<span>${esc(t('allMoves'))}</span></a>` : ''}
      <p class="hero__k">${esc(t('moveNo', { id: j.id }))}${pkg ? ` · ${esc(pkg)}` : ''}</p>
      <h1>${esc(t('h_' + st, { name }))}</h1>
      <p class="hero__when"><b>${esc(U.whenText(j.date))}${j.window ? ` · ${esc(j.window)}` : ''}</b>${from || to ? `<span>${esc(from)} → ${esc(to)}</span>` : ''}</p>`;
  }

  function nowParts(j) {
    const st = sk(j), w = j.window ? t('arrivalW', { w: j.window }) : '';
    const o = { T: '', D: '', left: '', right: '', pulse: 'still', bar: false };
    if (st === 'cancelled') { o.T = t('h_cancelled'); o.D = t('nowCancelD'); }
    else if (st === 'booked' || st === 'confirmed') {
      const owe = depOwe(j);
      if (group(j) === 'today') { o.T = t('nowTodayT'); o.D = t('nowTodayD'); }
      else if (st === 'booked' && owe > 0) { o.T = t('nowDepositT'); o.D = t(pub().pay ? 'nowDepositD' : 'nowDepositD0', { d: zl(owe) }); }
      else { o.T = t(st === 'booked' ? 'nowPrepT' : 'nowReadyT'); o.D = t('nowWaitD'); }
      o.left = U.countdown(j.date); o.right = w;
    }
    else if (st === 'done') { o.T = t('nowDoneT'); o.D = t('nowDoneD'); o.pulse = 'done'; o.bar = true; o.left = j.done_at ? U.fmtTime(j.done_at) : ''; }
    else {
      const p = phase(j), b = boxStats(j), v = visStages(j);
      o.pulse = 'live'; o.bar = true;
      if (p) {
        o.T = stageLabel(p);
        if (p.key === 'pack' && b.all) o.T += ` · ${b.all} ${MT.plural(b.all, 'boxesN')}`;
        if (p.key === 'load' && b.all) o.T += ` · ${t('ofN', { a: b.loaded, b: b.all })}`;
        if (p.key === 'unload' && b.all) o.T += ` · ${t('ofN', { a: b.atNew, b: b.all })}`;
        o.D = p.key === 'depart' ? (j.window ? w : t('d_depart')) : p.key === 'drive' ? `${j.from?.address || ''} → ${j.to?.address || ''}` : t('d_' + p.key);
        const done = v.filter((s) => s.status === 'done').length;
        o.left = t('stepOf', { a: Math.min(done + 1, v.length), b: v.length });
      }
      o.right = S.at ? t('updated', { t: U.fmtTime(new Date(S.at).toISOString()) }) : '';
    }
    return o;
  }
  function nowHtml(j) {
    const o = nowParts(j), pct = progress(j);
    return `<div class="now">
      <div class="now__line"><i class="pulse${o.pulse === 'live' ? '' : ' pulse--' + o.pulse}" aria-hidden="true"></i><span class="now__t">${esc(o.T)}</span></div>
      ${o.D ? `<div class="now__d">${esc(o.D)}</div>` : ''}
      ${o.bar ? `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i data-w="${pct}"></i></div>` : ''}
      ${o.left || o.right ? `<div class="now__meta"><span>${esc(o.left)}</span><span>${esc(o.right)}</span></div>` : ''}</div>`;
  }
  /* быстрые действия под карточкой «сейчас»: позвонить (если телефон задан в настройках фирмы) и написать менеджеру */
  function quickHtml() {
    const p = pub(), b = [];
    if (p.phone_href) b.push(`<a class="btn btn--ghost" href="${esc(p.phone_href)}">${I.phone}<span>${esc(t('call'))}</span></a>`);
    if (ACT['go-msg']) b.push(`<button type="button" class="btn btn--ghost" data-act="go-msg">${I.msg}<span>${esc(t(b.length ? 'write' : 'msgBtn'))}</span></button>`);
    else if (p.whatsapp) b.push(`<a class="btn btn--ghost" href="${esc(p.whatsapp)}" target="_blank" rel="noopener">${I.wa}<span>WhatsApp</span></a>`);
    return b.length ? `<div class="acts">${b.join('')}</div>` : '';
  }
  function barHtml() {
    if (S.net === 'ok') return '';
    const msg = S.net === 'offline' ? t('offlineCached', { t: U.fmtTime(new Date(S.at || Date.now()).toISOString()) }) : t('errP');
    return `<div class="bar" role="status">${I.wifi}<span>${esc(msg)}</span></div>`;
  }

  function askHtml(j) {
    const ch = j.changes || [];
    const pend = ch.filter((c) => c.status === 'proposed');
    const fl = Object.entries(S.flash).filter(([cid]) => !pend.some((c) => c.id === cid));
    if (!pend.length && !fl.length) return '';
    const name = String(j.client?.name || '');
    const flash = fl.map(([cid, f]) => {
      const c = ch.find((x) => x.id === cid);
      const title = c ? c.title : f.title, p = c ? zl(c.price * c.qty) : f.p;
      return `<div class="card"><p class="${f.ok ? 'note-ok' : 'muted'}">${f.ok ? I.check : ''}<span>${esc(f.ok ? t('askOk', { t: U.fmtTime(f.at), title, p }) : t('askNoOk', { title }))}</span></p></div>`;
    }).join('');
    const cards = pend.map((c) => {
      const p = zl(c.price * c.qty);
      return `<form class="card ask" data-cid="${esc(c.id)}" novalidate>
        <div class="ask__row"><div><span class="small muted">${esc(t('askLead'))}</span><b>${esc(c.title)}${c.qty > 1 ? ` × ${c.qty}` : ''}</b></div><div class="ask__price">+${esc(p)}</div></div>
        <label class="check"><input type="checkbox" name="agree"><span>${esc(t('askAgree', { p }))}</span></label>
        <label class="field">${esc(t('askName'))}<input type="text" name="signer" autocomplete="name" maxlength="80" value="${esc(name)}"></label>
        <p class="err" data-err role="alert" hidden></p>
        <div class="btns"><button type="button" class="btn" data-act="decline">${esc(t('askNo'))}</button><button type="submit" class="btn btn--dark">${esc(t('askYes'))}</button></div>
        <p class="small muted">${esc(t('askRule'))}</p></form>`;
    }).join('');
    return `<h2>${esc(t(pend.length ? 'askH' : 'rowExtras'))}</h2>${flash}${cards}`;
  }

  function rateHtml(j) {
    if (sk(j) !== 'done') return '';
    const r = Number(j.rating) || S.rateSent;
    if (r) {
      return `<h2>${esc(t('rateThanks'))}</h2><div class="card"><div class="stars stars--show" role="img" aria-label="${esc(t('star', { n: r }))}">${[1, 2, 3, 4, 5].map((n) => `<span class="${n <= r ? '' : 'off'}">${I.star}</span>`).join('')}</div>
        <p class="muted" style="margin-top:10px">${esc(t('rateThanksP'))}</p></div>`;
    }
    return `<h2>${esc(t('rateH'))}</h2><form class="card" data-rate novalidate style="display:grid;gap:14px">
      <p class="muted">${esc(t('rateP'))}</p>
      <div class="stars" role="radiogroup" aria-label="${esc(t('rateH'))}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" data-star="${n}" aria-label="${esc(t('star', { n }))}">${I.star}</button>`).join('')}</div>
      <label class="field">${esc(t('rateComment'))}<textarea name="comment" maxlength="1000" rows="3"></textarea></label>
      <p class="err" data-err role="alert" hidden></p>
      <button type="submit" class="btn btn--tape btn--block">${esc(t('rateSend'))}</button></form>`;
  }

  function tlHtml(j) {
    const st = sk(j);
    if (st === 'cancelled') return '';
    const v = visStages(j), p = st === 'in_progress' ? phase(j) : null, b = boxStats(j);
    const names = [...new Set((j.crew || []).map((c) => c.name).filter(Boolean))].join(', ');
    const nodes = [{ l: t('tl_booked'), s: t('tl_bookedD'), st: 'done' },
      { l: t('tl_confirmed'), s: j.paid > 0 ? t('tl_confirmedD') : '', st: st === 'booked' ? 'cur' : 'done' }];
    for (const s of v) {
      let state = s.status === 'done' || st === 'done' ? 'done' : p && s.stage === p.stage ? 'cur' : 'todo';
      let sub = '';
      if (s.key === 'depart' && names) sub = t('tl_depart', { names });
      if (s.key === 'pack' && b.all) sub = t('tl_pack', { n: b.all });
      if (s.key === 'load' && b.all) sub = t('tl_load', { a: b.loaded, b: b.all });
      if (s.key === 'unload' && b.all) sub = t('tl_unload', { a: b.atNew, b: b.all });
      if (s.key === 'drive') sub = `${j.from?.address || ''} → ${j.to?.address || ''}`;
      const at = state === 'todo' ? '' : stageTime(s);
      nodes.push({ l: stageLabel(s), s: sub, st: state, time: at ? (state === 'cur' && s.status === 'active' && s.key !== 'depart' ? t('since', { t: U.fmtTime(at) }) : U.fmtTime(at)) : '' });
    }
    nodes.push({ l: t('tl_done'), s: '', st: st === 'done' ? 'done' : 'todo', time: st === 'done' && j.done_at ? U.fmtTime(j.done_at) : '' });
    return `<h2>${esc(t('tlH'))}</h2><div class="card"><ol class="tl">${nodes.map((n) => `<li class="${n.st}"><span class="dot" aria-hidden="true">${n.st === 'done' ? I.check : ''}</span>
      <div><b>${esc(n.l)}</b>${n.s && n.st !== 'todo' ? `<small>${esc(n.s)}</small>` : ''}</div><time>${esc(n.time || '')}</time></li>`).join('')}</ol></div>`;
  }

  function boxesHtml(j) {
    const st = sk(j), bx = j.boxes || [];
    if (!bx.length) {
      return j.level === 3 && ['booked', 'confirmed', 'in_progress'].includes(st)
        ? `<h2>${esc(t('boxesH'))}</h2><div class="card"><p class="muted">${esc(t('boxesWait'))}</p></div>` : '';
    }
    const b = boxStats(j);
    const withPh = new Set((j.photos || []).filter((p) => p.box_code).map((p) => p.box_code));
    const ids = new Set(rooms().map((r) => r.id));
    const groups = rooms().map((r) => ({ r, list: bx.filter((x) => x.room === r.id) })).filter((g) => g.list.length);
    const lost = bx.filter((x) => !ids.has(x.room));
    if (lost.length) groups.push({ r: roomOf('other'), list: lost });
    groups.forEach((g) => g.list.sort((a, c) => (a.num || 0) - (c.num || 0)));
    const openDef = bx.length <= 16;
    const row = (x, r) => `<li><button type="button" class="bx" data-box="${esc(x.code)}" style="--c:${okColor(r.c)}">
      <span class="bx__n">${esc(U.num2(x.num))}</span>
      <span class="bx__c"><b${x.contents ? '' : ' class="muted"'}>${esc(x.contents || '—')}</b><small>${esc(x.code)}${x.fragile ? `${I.glass}<span class="sr">${esc(t('fragile'))}</span>` : ''}${x.first_night ? `${I.moon}<span class="sr">${esc(t('firstNight'))}</span>` : ''}${withPh.has(x.code) ? I.cam : ''}</small></span>
      <span class="chip chip--${boxStatus(x.status)}">${esc(t('bs_' + boxStatus(x.status)))}</span>${I.chev}</button></li>`;
    return `<div class="sec__head"><h2>${esc(t('boxesH'))}</h2><span class="sec__aside">${b.all} ${esc(MT.plural(b.all, 'boxesN'))}</span></div>
      <div class="counts">${[['cnt_packed', b.all], ['cnt_loaded', b.inVan], ['cnt_new', b.atNew]].map(([k, n]) => `<div class="count"><b data-num="${k}">${n}</b><span>${esc(t(k))}</span></div>`).join('')}</div>
      ${groups.map((g) => `<details class="room" data-room="${esc(g.r.id)}" style="--c:${okColor(g.r.c)}"${(S.roomOpen[g.r.id] ?? openDef) ? ' open' : ''}>
        <summary><span class="room__n">${esc(g.r.n)}</span><span class="room__c">${g.list.length} ${esc(MT.plural(g.list.length, 'boxesN'))}</span>${I.chev}</summary>
        <ul class="bxs">${g.list.map((x) => row(x, g.r)).join('')}</ul></details>`).join('')}
      <p class="tip">${I.box}<span>${esc(t('boxesTip'))}</span></p>`;
  }

  function boxDlgHtml(x) {
    const r = roomOf(x.room), ph = sortedPhotos().filter((p) => p.box_code === x.code);
    const badges = [x.fragile ? `<span class="badge badge--fragile">${I.glass}${esc(t('fragile'))}</span>` : '', x.first_night ? `<span class="badge badge--night">${I.moon}${esc(t('firstNight'))}</span>` : ''].join('');
    return `<div class="dlg">
      <div class="dlg__top"><div><p class="small muted">${esc(t('code', { c: x.code }))}</p><h3 id="boxdlgT"><span class="swatch" style="--c:${okColor(r.c)}"></span>${esc(r.n)} · ${esc(U.num2(x.num))}</h3></div>
        <button type="button" class="dlg__x" data-act="dlg-close" aria-label="${esc(t('close'))}">${I.x}</button></div>
      ${badges ? `<div class="badges">${badges}</div>${x.first_night ? `<p class="small muted" style="margin-top:-8px">${esc(t('firstNightD'))}</p>` : ''}` : ''}
      <div><p class="dlg__h">${esc(t('inside'))}</p><p${x.contents ? '' : ' class="muted"'}>${esc(x.contents || t('noContents'))}</p></div>
      ${ph.length ? `<div><p class="dlg__h">${esc(t('boxPhotos'))}</p><div class="photos">${ph.map((p) => `<button type="button" class="ph" data-ph="${esc(p.id)}" data-set="box" data-code="${esc(x.code)}"><img src="${U.media(p.id, S.token, p.has_thumb)}" alt="${esc(photoCap(p))}" loading="lazy"></button>`).join('')}</div></div>` : ''}
      <div><p class="dlg__h">${esc(t('boxPath'))}</p>${U.boxPath(x)}</div>
      <button type="button" class="btn btn--block" data-act="dlg-close">${esc(t('close'))}</button></div>`;
  }

  function itemsHtml(j) {
    const it = j.items || [], st = sk(j);
    if (!it.length || st === 'cancelled') return '';
    const live = st === 'in_progress';
    const full = (i) => (i.stepNames || []).length && Number(i.step) >= i.stepNames.length;
    const done = it.filter(full).length;
    return `<div class="sec__head"><h2>${esc(t('itemsH'))}</h2>${live ? `<span class="sec__aside">${esc(t('itemsDone', { a: done, b: it.length }))}</span>` : ''}</div>
      <div class="card items">${it.map((i) => {
        const n = (i.stepNames || []).length, s = Math.max(0, Math.min(n, Number(i.step) || 0));
        const lab = s === 0 ? t('itemListed') : i.stepNames[s - 1];
        return `<div class="item"><img src="/img/icons/${okIcon(i.icon)}.webp" alt="" loading="lazy" width="48" height="48"><div>
          <b>${esc(i.name)}${i.qty > 1 ? ` × ${esc(i.qty)}` : ''}</b>${i.spec ? `<span class="item__s">${esc(i.spec)}</span>` : ''}
          ${live && n ? `<div class="steps" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i class="${k < s ? 'on' : ''}"></i>`).join('')}</div>
            <div class="item__st"><span>${s ? `<b>${esc(lab)}</b>` : esc(lab)}</span><span>${s}/${n}</span></div>` : ''}</div></div>`;
      }).join('')}</div>`;
  }

  function photosHtml(j) {
    const ph = sortedPhotos();
    if (!ph.length) return '';
    const lim = S.photosAll ? ph.length : 9;
    return `<div class="sec__head"><h2>${esc(t('photosH'))}</h2><span class="sec__aside">${ph.length}</span></div>
      <p class="lead">${esc(t('photosP'))}</p>
      <div class="photos">${ph.slice(0, lim).map((p) => {
        const cap = photoCap(p);
        return `<button type="button" class="ph" data-ph="${esc(p.id)}"><img src="${U.media(p.id, S.token, p.has_thumb)}" alt="${esc(cap)}" loading="lazy"><span>${esc(cap.split(' · ')[0])}</span></button>`;
      }).join('')}</div>
      ${ph.length > lim ? `<button type="button" class="btn btn--block" style="margin-top:10px" data-act="more-photos">${esc(t('morePhotos', { n: ph.length }))}</button>` : ''}`;
  }

  function crewHtml(j) {
    const crew = j.crew || [];
    if (sk(j) === 'cancelled' || (!crew.length && sk(j) === 'done')) return '';
    const plates = [...new Set(crew.map((c) => c.plate).filter(Boolean))];
    return `<h2>${esc(t('crewH'))}</h2><div class="card crew">
      ${crew.length ? crew.map((c) => `<div class="crew__row"><span class="ava" aria-hidden="true">${esc(String(c.name || '?').charAt(0).toUpperCase())}</span><div><b>${esc(c.name)}</b><small>${esc(roleName(c.role))}</small></div></div>`).join('')
        : `<p class="muted">${esc(t('crewSoon'))}</p>`}
      ${plates.length ? `<div class="van"><span class="van__t">${I.van}${esc(t(plates.length > 1 ? 'vans' : 'van'))}</span><span class="plates">${plates.map((p) => `<span class="plate">${esc(p)}</span>`).join('')}</span></div>` : ''}</div>`;
  }

  function addrHtml(j) {
    if (!j.from && !j.to) return '';
    // заметку клиента для бригады до начала переезда показывает (и даёт править) блок «Заметка для бригады»; потом — здесь, только чтение
    const ro = !FN.note || !['booked', 'confirmed'].includes(sk(j));
    const row = (a, k, n) => (a ? `<div class="addr__row"><span class="addr__pin" aria-hidden="true">${n}</span><div><small>${esc(t(k))}</small><b>${esc(a.address)}</b>
      <small>${esc(U.floorText(a))}${a.floor ? ` · ${esc(t(a.lift ? 'lift' : 'noLift'))}` : ''}</small>${ro && a.client_note ? `<small class="addr__note">${esc(t('noteYours', { n: a.client_note }))}</small>` : ''}</div></div>` : '');
    return `<h2>${esc(t('addrH'))}</h2><div class="card addr">${row(j.from, 'from', 'A')}${row(j.to, 'to', 'B')}</div>`;
  }

  function moneyHtml(j) {
    if (sk(j) === 'cancelled' || !(j.price > 0 || j.total > 0)) return '';
    const pkg = levelName(j.level) || 'MELBUS', hourly = j.pay === 'hourly';
    const rows = [[esc(t(hourly ? 'rowPriceH' : 'rowPrice', { pkg })), zl(j.price)]];
    if (j.extras_total > 0) { rows.push([esc(t('rowExtras')), '+' + zl(j.extras_total)]); rows.push([`<b>${esc(t('rowTotal'))}</b>`, zl(j.total)]); }
    if (j.deposit > 0 && sk(j) !== 'done') {
      const s = j.paid >= j.deposit ? t('depOk') : j.paid > 0 ? t('depPart', { p: zl(j.paid) }) : t('depWait');
      rows.push([`${esc(t('rowDeposit'))}<small>${esc(s)}</small>`, zl(j.deposit)]);
    }
    if (j.paid > 0) rows.push([esc(t('rowPaid')), '−' + zl(j.paid)]);
    const hist = (j.changes || []).filter((c) => c.status !== 'proposed');
    const due = Math.max(0, Number(j.due) || 0);
    return `<h2>${esc(t('moneyH'))}</h2><div class="card money">
      ${rows.map(([a, b]) => `<div class="money__row"><span>${a}</span><b>${esc(b)}</b></div>`).join('')}
      <div class="money__tot">${due > 0 || !j.paid ? `<span>${esc(t('rowDue'))}</span><span class="money__big" data-num="due">${esc(zl(due))}</span>` : `<span class="note-ok">${I.check}${esc(t('paidAll'))}</span>`}</div>
      ${hist.length ? `<div class="extras"><p class="dlg__h" style="margin:0">${esc(t('rowExtras'))}</p>${hist.map((c) => `<div class="extras__row"><span>${esc(c.title)}${c.qty > 1 ? ` × ${esc(c.qty)}` : ''}</span>
        <span class="chip chip--${esc(c.status)}">${esc(t('cs_' + c.status) || c.status)} · ${c.status === 'rejected' ? `<s>${esc(zl(c.price * c.qty))}</s>` : esc(zl(c.price * c.qty))}</span></div>`).join('')}</div>` : ''}
      ${due > 0 ? `<p class="small muted">${esc(t(hourly ? 'hourlyNote' : 'payCrewP'))}</p>` : ''}</div>`;
  }

  function inclHtml(j) {
    const inc = j.included || [];
    if (!inc.length || sk(j) === 'cancelled') return '';
    return `<h2>${esc(t('inclH'))}</h2><div class="card"><ul class="incl">${inc.map((x) => `<li>${I.check}<span>${esc(x.title)}${x.qty > 1 ? ` × ${esc(x.qty)}` : ''}</span></li>`).join('')}</ul></div>`;
  }

  /* «Связь с MELBUS»: контакты из настроек фирмы (только заданные) + части из других файлов (сообщения, Telegram) */
  function helpHtml(j) {
    const p = pub();
    const rows = [
      p.phone_href ? `<a class="contact" href="${esc(p.phone_href)}">${I.phone}<span><b>${esc(t('call'))}</b><small>${esc(p.phone || '')}</small></span>${I.chev}</a>` : '',
      p.whatsapp ? `<a class="contact" href="${esc(p.whatsapp)}" target="_blank" rel="noopener">${I.wa}<span><b>${esc(t('waRow'))}</b></span>${I.chev}</a>` : '',
      p.email ? `<a class="contact" href="mailto:${esc(p.email)}">${I.mail}<span><b>${esc(p.email)}</b></span>${I.chev}</a>` : '',
    ].join('');
    const parts = HELP.map((fn) => fn(j)).join('');
    if (!rows && !parts) return '';
    return `<h2>${esc(t('helpH'))}</h2>${rows ? `<div class="card contacts">${rows}</div>` : ''}${parts}`;
  }

  function footHtml(j) {
    return `${j.pay !== 'hourly' && sk(j) !== 'cancelled' ? `<p>${esc(t('guarantee'))}</p>` : ''}${footBasic()}`;
  }

  /* ---------- сборка страницы переезда (секции перерисовываются, только если изменились) ---------- */
  const FN = { head: headHtml, now: nowHtml, quick: quickHtml, bar: barHtml, ask: askHtml, rate: rateHtml, tl: tlHtml, boxes: boxesHtml, items: itemsHtml,
    photos: photosHtml, crew: crewHtml, addr: addrHtml, money: moneyHtml, incl: inclHtml, help: helpHtml, foot: footHtml };
  const FIXED = ['head', 'now', 'quick', 'bar'];
  /** порядок блоков: сверху — самое важное для текущего состояния (до дня переезда · в день · идёт · после) */
  function orderFor(j) {
    const g = group(j), owe = depOwe(j) > 0;
    if (g === 'cancelled') return ['help'];
    if (g === 'after') return ['ask', 'prot', 'money', 'rate', 'boxes', 'claim', 'tl', 'photos', 'items', 'crew', 'addr', 'incl', 'help'];
    if (g === 'day') return ['ask', 'tl', 'crew', 'boxes', 'items', 'photos', 'addr', 'money', 'incl', 'claim', 'help'];
    const tail = ['addr', 'items', 'boxes', 'incl', ...(owe ? [] : ['money']), 'help'];
    return g === 'today' ? ['ask', ...(owe ? ['money'] : []), 'crew', 'note', 'prep', 'tl', ...tail] : ['ask', ...(owe ? ['money'] : []), 'prep', 'note', 'tl', 'crew', ...tail];
  }
  /* то, что человек печатает, не пропадает при перерисовке блока (пришли свежие данные): поля с data-keep */
  function keepRead() {
    const m = {};
    app.querySelectorAll('[data-keep]').forEach((el) => { m[el.dataset.keep] = { v: el.value, f: document.activeElement === el, a: el.selectionStart, b: el.selectionEnd }; });
    return m;
  }
  function keepWrite(m) {
    app.querySelectorAll('[data-keep]').forEach((el) => {
      const k = m[el.dataset.keep];
      if (!k) return;
      if (el.value !== k.v) el.value = k.v;
      if (k.f && document.activeElement !== el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(k.a, k.b); } catch (e) { /* поле даты */ } }
    });
  }

  function renderMove() {
    const j = S.job;
    if (!j || !S.meta || S.sub) return;
    const order = orderFor(j).filter((id) => FN[id]);
    const key = `${S.token}|${MT.lang}|${order.join()}`, fresh = S.built !== key;
    const kept = keepRead();
    if (fresh) {
      app.innerHTML = `<header class="hero"><div class="in"><div id="s-head"></div><div id="s-now"></div><div id="s-quick"></div><div id="s-bar"></div></div></header>
        <main class="sheet"><div class="in">${order.map((id) => `<section class="sec" id="s-${id}" hidden></section>`).join('')}</div></main>
        <footer class="foot"><div class="in" id="s-foot"></div></footer><p class="sr" aria-live="polite" id="live"></p>`;
      S.built = key; S.sec = {}; S.pct = 0; S.nums = {};
    }
    const changed = [];
    for (const id of [...FIXED, ...order, 'foot']) {
      const el = $('#s-' + id), html = FN[id](j) || '';
      if (S.sec[id] === html) continue;
      const had = !!S.sec[id];
      S.sec[id] = html;
      el.innerHTML = html;
      el.hidden = !html;
      if (html) changed.push({ id, el, had });
    }
    keepWrite(kept);
    after(changed, fresh);
    for (const fn of AFTER) fn(j, fresh);
  }

  function after(changed, fresh) {
    // полоса прогресса едет от прежнего значения
    const bar = $('#s-now .prog i');
    if (bar) {
      const w = Number(bar.dataset.w) || 0;
      bar.style.setProperty('--w', S.pct + '%');
      requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--w', w + '%')));
      S.pct = w;
    }
    // озвучка смены статуса для экранных дикторов
    const nt = $('#s-now .now__t')?.textContent || '';
    if (nt && nt !== S.liveT) { if (S.liveT) $('#live').textContent = nt; S.liveT = nt; }
    // звёзды, выбранные до перерисовки
    applyStars();
    // открытое окно коробки — свежие данные
    if (S.openBox && boxDlg.open) {
      const x = (S.job.boxes || []).find((b) => b.code === S.openBox);
      if (x) { const h = boxDlgHtml(x); if (boxDlg.dataset.h !== h) { boxDlg.innerHTML = h; boxDlg.dataset.h = h; } }
    }
    const imgs = '.ph img';
    if (fresh) {
      OS.grain('.hero');
      OS.magnetic('.btn--tape');
      OS.enter(app, { heads: '.hero h1, .sec > h2, .sec__head h2', imgs, rise: '.sheet .card, .sheet .counts, .sheet .room', drums: '[data-num]' });
    } else {
      for (const { el, had } of changed) {
        if (had) {
          el.querySelectorAll('h1, h2').forEach((h) => { h.dataset.osDone = '1'; });
          el.querySelectorAll(imgs).forEach((im) => { if (S.seenImg.has(im.getAttribute('src'))) im.dataset.osImg = '1'; });
          OS.enter(el, { heads: NO, imgs, drums: NO });
        } else {
          OS.enter(el, { heads: 'h1, h2', imgs, rise: '.card, .counts, .room', drums: NO });
        }
      }
      // цифры докручиваются от прежних значений
      app.querySelectorAll('[data-num]').forEach((n) => {
        // у уже «прокрученного» числа настоящий текст — в data-os-text (в textContent лежат ленты цифр): иначе при «уменьшить движение»
        // каждая перерисовка удесятеряла бы ленты, и страница зависала
        const k = n.dataset.num, prev = S.nums[k], now = (n.dataset.osText || n.textContent).trim();
        if (prev && prev !== now) OS.drum(n, now, prev);
      });
    }
    app.querySelectorAll('[data-num]').forEach((n) => { S.nums[n.dataset.num] = n.dataset.osText || n.textContent.trim(); });
    app.querySelectorAll(imgs).forEach((im) => S.seenImg.add(im.getAttribute('src')));
    hintLater();
  }

  /* ---------- состояния без данных ---------- */
  function renderShell(inner, sheet = '') {
    S.built = '';
    app.innerHTML = `<header class="hero"><div class="in">${topRow()}${inner}</div></header><main class="sheet"><div class="in">${sheet}</div></main>
      <footer class="foot"><div class="in">${footBasic()}</div></footer>`;
    OS.grain('.hero');
    OS.enter(app, { heads: '.hero h1', drums: NO });
  }
  const renderLoading = () => renderShell(`<p class="hero__k">${esc(t('loading'))}</p><div class="skel" style="height:34px;width:70%;opacity:.12"></div>`,
    '<div class="sec"><div class="skel"></div></div><div class="sec"><div class="skel" style="height:220px"></div></div>');
  function renderState(kind) {
    renderShell(`<div class="state"><h1>${esc(t(kind === 'offline' ? 'offlineH' : 'errH'))}</h1><p>${esc(t(kind === 'offline' ? 'offlineP' : 'errP'))}</p>
      <button type="button" class="btn btn--tape" data-act="retry">${esc(t('retry'))}</button></div>`);
  }
  function renderNotFound() {
    const any = U.moves.list().length;
    renderShell(`<div class="state"><h1>${esc(t('nfH'))}</h1><p>${esc(t('nfP'))}</p>
      ${any ? `<a class="btn btn--tape" href="/t/?lang=${MT.lang}">${esc(t('allMoves'))}</a>` : `<a class="btn btn--ghost" href="${MT.HOME[MT.lang]}">${esc(t('site'))}</a>`}</div>`);
  }

  /* ---------- список переездов на этом телефоне ---------- */
  function renderList() {
    const list = U.moves.list().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const meta = S.meta || cachedMeta();
    const stat = (s) => (s && meta?.job_status?.[SK[s] === 'done' ? 'done' : s] ? mt(meta.job_status[SK[s] === 'done' ? 'done' : s]) : '');
    const cards = list.map((m) => `<div class="mvw"><a class="mv" href="/t/?lang=${MT.lang}#${esc(m.token)}">
        <span class="mv__k">${m.id ? esc(t('moveNo', { id: m.id })) : 'MELBUS'}${stat(m.status) ? `<span class="chip${m.status === 'in_progress' ? ' chip--loaded' : SK[m.status] === 'done' ? ' chip--placed' : ''}">${esc(stat(m.status))}</span>` : ''}</span>
        <span class="mv__d">${esc(U.whenText(m.date))}</span>
        ${m.from || m.to ? `<span class="mv__r">${esc(m.from || '')} → ${esc(m.to || '')}</span>` : ''}${I.chev}</a>
        <button type="button" class="mv__x" data-act="remove" data-token="${esc(m.token)}">${esc(t('remove'))}</button></div>`).join('');
    const empty = `<div class="empty"><img class="empty__ic" src="/img/icons/box.webp" alt="" width="72" height="72"><p>${esc(t('emptyP'))}</p>
      <a class="btn btn--tape" href="${MT.PRICING[MT.lang]}">${esc(t('emptyCta'))}</a></div>`;
    renderShell(`<h1 class="hero__h">${esc(t(list.length ? 'listH' : 'emptyH'))}</h1>${list.length ? `<p class="hero__when"><span>${esc(t('listP'))}</span></p>` : ''}`,
      list.length ? `<div class="sec">${cards}</div>` : empty);
    OS.enter(app, { heads: NO, rise: '.mvw, .empty > *', drums: NO });
  }

  /* ---------- загрузка ---------- */
  /** контакты и реквизиты фирмы (GET public); без сети — последний сохранённый ответ */
  const loadPub = () => MOS.api('GET', 'public').then((p) => { const { ok, ...rest } = p; U.ls.set('mos-public-v1', JSON.stringify(rest)); return rest; })
    .catch(() => S.pub || cachedPub() || {});
  function load() {
    if (S.loading) return S.loading;
    const token = S.token, lng = MT.lang;
    S.loading = (async () => {
      try {
        const [meta, d, pb] = await Promise.all([MOS.meta().catch(() => S.meta || cachedMeta()), MOS.api('GET', `t/${token}?lang=${lng}`), loadPub()]);
        if (token !== S.token) return;
        S.pub = pb;
        S.lastFetch = Date.now();
        S.meta = meta || S.meta;
        S.job = d.job; S.at = Date.now(); S.net = 'ok';
        U.ls.set(`mos-t-job-${token}`, JSON.stringify({ job: d.job, at: S.at }));
        U.moves.save({ token, id: d.job.id, date: d.job.date, from: d.job.from?.address || '', to: d.job.to?.address || '', lang: lng, status: d.job.status });
        if (S.sub) return;
        if (S.meta) renderMove(); else renderState('error');
      } catch (e) {
        if (token !== S.token) return;
        S.lastFetch = Date.now();
        if (e && e.code === 'not_found') { U.moves.remove(token); S.job = null; S.sub = ''; renderNotFound(); return; }
        S.net = e && e.code === 'offline' ? 'offline' : 'error';
        if (S.sub) return;
        if (S.job && S.meta) renderMove(); else renderState(S.net);
      } finally {
        S.loading = null;
        if (token === S.token && lng !== MT.lang) load(); else schedule();
      }
    })();
    return S.loading;
  }
  function schedule() {
    clearTimeout(S.timer);
    const j = S.job;
    if (!S.token || !j || S.sub) return;
    // идёт переезд — каждые 30 с; в день переезда до старта — раз в минуту (бригада вот-вот выедет)
    const ms = sk(j) === 'in_progress' ? 30000 : (U.validYmd(j.date) && U.dayDiff(j.date) === 0 && ['booked', 'confirmed'].includes(sk(j)) ? 60000 : 0);
    if (S.net !== 'ok' && !ms) { S.timer = setTimeout(tick, 30000); return; }
    if (ms) S.timer = setTimeout(tick, ms);
  }
  function tick() { if (document.visibilityState === 'visible') load(); else schedule(); }

  /* ---------- маршрутизация по # ---------- */
  function useToken(token) {
    if (S.token !== token) {
      Object.assign(S, { job: null, at: 0, net: 'ok', built: '', flash: {}, rateN: 0, rateSent: 0, roomOpen: {}, photosAll: false, openBox: '', liveT: '', ui: {} });
      try { const c = JSON.parse(U.ls.get(`mos-t-job-${token}`) || 'null'); if (c && c.job) { S.job = c.job; S.at = c.at || 0; } } catch (e) { /* пусто */ }
    }
    S.token = token;
    if (!U.moves.get(token)) U.moves.save({ token, lang: MT.lang });   // запомнить сразу (и для страницы коробки)
    S.meta = S.meta || cachedMeta();
    S.pub = S.pub || cachedPub();
  }
  function openMove(token) {
    useToken(token);
    if (S.job && S.meta) renderMove(); else renderLoading();
    load();
  }
  /* адрес: #<токен> — переезд; #<токен>/<вид> — отдельная страница внутри кабинета (протокол приёмки) */
  function route() {
    clearTimeout(S.timer);
    if (boxDlg.open) boxDlg.close();
    let h = '';
    try { h = decodeURIComponent(location.hash.replace(/^#/, '')).trim().toLowerCase(); } catch (e) { h = '!'; }
    const [tok, sub = ''] = h.split('/');
    if (!h) { S.token = ''; S.job = null; S.sub = ''; renderList(); return; }
    if (!U.TOKEN_RE.test(tok)) { S.token = ''; S.job = null; S.sub = ''; renderNotFound(); return; }
    if (sub && VIEW[sub]) { useToken(tok); S.sub = sub; S.built = ''; VIEW[sub](tok); if (!S.job) load(); return; }
    S.sub = '';
    openMove(tok);
  }
  /** кнопка на время отправки выключена и пишет «Отправляем…» — двойное нажатие не отправит дважды */
  async function busy(btn, work) {
    if (!btn || btn.dataset.busy) return;
    const lab = btn.innerHTML;
    btn.dataset.busy = '1'; btn.disabled = true;
    if (!btn.dataset.quiet) btn.textContent = t('sending');
    try { await work(); } finally { if (btn.isConnected) { delete btn.dataset.busy; btn.disabled = false; btn.innerHTML = lab; } }
  }
  /** понятный текст ошибки: нет сети · слишком часто · своё по коду · «не получилось» */
  const errText = (e, map = {}) => (e && map[e.code]) || t(e && e.code === 'offline' ? 'errOffline' : e && e.code === 'limit' ? (pub().phone_href ? 'errLimitCall' : 'errLimit') : 'errSend');
  const showErr = (form, text) => { const el = form && form.querySelector('[data-err]'); if (el) { el.textContent = text || ''; el.hidden = !text; } };
  const scrollToSec = (id) => { const el = $('#s-' + id); if (el) el.scrollIntoView({ behavior: U.reduce() ? 'auto' : 'smooth', block: 'start' }); };

  /* ---------- действия ---------- */
  async function decide(form, approve) {
    const cid = form.dataset.cid, err = form.querySelector('[data-err]');
    const agree = form.elements.agree.checked, name = form.elements.signer.value.trim();
    err.hidden = true;
    if (approve && !agree) { err.textContent = t('askNeed'); err.hidden = false; form.elements.agree.focus(); return; }
    const btns = form.querySelectorAll('button');
    btns.forEach((b) => { b.disabled = true; });
    const main = form.querySelector(approve ? 'button[type="submit"]' : '[data-act="decline"]'), lab = main.textContent;
    main.textContent = t('sending');
    try {
      await MOS.api('POST', `t/${S.token}/change/${encodeURIComponent(cid)}`, approve ? { approve: true, agree: true, name } : { approve: false, name });
      const c = (S.job.changes || []).find((x) => x.id === cid);
      S.flash[cid] = { ok: approve, at: nowIso(), title: c ? c.title : '', p: c ? zl(c.price * c.qty) : '' };
      await load();
    } catch (e) {
      err.textContent = e.code === 'offline' ? t('errOffline') : e.code === 'agree' ? t('askNeed') : t('errSend');
      err.hidden = false;
      btns.forEach((b) => { b.disabled = false; });
      main.textContent = lab;
      if (e.code === 'not_found') load();
    }
  }
  function applyStars() {
    document.querySelectorAll('[data-star]').forEach((b) => {
      const n = Number(b.dataset.star);
      b.classList.toggle('on', n <= S.rateN);
      b.setAttribute('aria-checked', String(n === S.rateN));
    });
  }
  async function rate(form) {
    const err = form.querySelector('[data-err]'), btn = form.querySelector('button[type="submit"]');
    err.hidden = true;
    if (!S.rateN) { err.textContent = t('ratePick'); err.hidden = false; return; }
    const lab = btn.textContent;
    btn.disabled = true; btn.textContent = t('sending');
    try {
      await MOS.api('POST', `t/${S.token}/rate`, { rating: S.rateN, comment: form.elements.comment.value.trim() || undefined });
      S.rateSent = S.rateN;
      await load();
    } catch (e) {
      err.textContent = e.code === 'offline' ? t('errOffline') : t('errSend'); err.hidden = false;
      btn.disabled = false; btn.textContent = lab;
    }
  }
  function openBox(code) {
    const x = (S.job?.boxes || []).find((b) => b.code === code);
    if (!x) return;
    S.openBox = code;
    const h = boxDlgHtml(x);
    boxDlg.innerHTML = h; boxDlg.dataset.h = h;
    boxDlg.showModal();
    OS.enter(boxDlg, { heads: NO, imgs: '.ph img', drums: NO });
  }
  function openPhoto(el) {
    let list = sortedPhotos();
    if (el.dataset.set === 'box') list = list.filter((p) => p.box_code === el.dataset.code);
    const i = Math.max(0, list.findIndex((p) => p.id === el.dataset.ph));
    U.openViewer(list.map((p) => ({ src: U.media(p.id, S.token, false), cap: photoCap(p) })), i);
  }
  function switchLang(x) {
    if (x === MT.lang) return;
    U.setLang(x);
    document.title = t('title');
    if (S.sub) { route(); return; }
    if (S.token && S.job && S.meta) { renderMove(); load(); } else route();
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-lang], [data-box], [data-ph], [data-act], [data-star], [data-copy]');
    if (!el) { if (e.target === boxDlg) boxDlg.close(); return; }
    if (el.dataset.lang) return switchLang(el.dataset.lang);
    if (el.dataset.box) return openBox(el.dataset.box);
    if (el.dataset.ph) return openPhoto(el);
    if (el.dataset.star) { S.rateN = Number(el.dataset.star); applyStars(); const f = el.closest('form'); if (f) f.querySelector('[data-err]').hidden = true; return; }
    if (el.dataset.copy) {
      U.copyText(el.dataset.copy).then((ok) => {
        if (!ok) return;
        const sp = el.querySelector('span');
        el.classList.add('is-ok'); if (sp) sp.textContent = t('copied');
        U.toast(t('copied'));
        setTimeout(() => { el.classList.remove('is-ok'); if (sp) sp.textContent = t('copy'); }, 2200);
      });
      return;
    }
    const a = el.dataset.act;
    if (ACT[a]) return ACT[a](el, e);
    if (a === 'decline') return decide(el.closest('form'), false);
    if (a === 'dlg-close') return boxDlg.close();
    if (a === 'retry') { if (S.token) { if (!S.job) renderLoading(); load(); } else route(); return; }
    if (a === 'more-photos') { S.photosAll = true; renderMove(); return; }
    if (a === 'remove') { if (confirm(t('removeQ'))) { U.moves.remove(el.dataset.token); renderList(); } return; }
    if (a === 'a2hs') { const b = bip; bip = null; el.closest('.a2hs')?.remove(); if (b) b.prompt(); return; }
    if (a === 'a2hs-x') { el.closest('.a2hs')?.remove(); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.matches('form.ask')) { e.preventDefault(); decide(f, true); }
    else if (f.matches('[data-rate]') && !FORM.some(([sel]) => sel === '[data-rate]')) { e.preventDefault(); rate(f); }
    else for (const [sel, fn] of FORM) if (f.matches(sel)) { e.preventDefault(); fn(f, e.submitter); return; }
  });
  document.addEventListener('change', (e) => { if (e.target.name === 'agree') { const err = e.target.closest('form')?.querySelector('[data-err]'); if (err) err.hidden = true; } });
  document.addEventListener('toggle', (e) => { const d = e.target; if (d.matches && d.matches('details.room')) S.roomOpen[d.dataset.room] = d.open; }, true);
  boxDlg.addEventListener('close', () => { S.openBox = ''; });
  addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.token && Date.now() - S.lastFetch > 5000) load();
  });
  addEventListener('online', () => { if (S.token) load(); });

  /* ---------- «на экран телефона» — один раз ---------- */
  let bip = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); bip = e; });
  function hintLater() {
    if (S.hintT || U.ls.get('mos-t-a2hs')) return;
    S.hintT = setTimeout(showHint, 4000);
  }
  function showHint() {
    if (!S.job || document.querySelector('.a2hs') || U.ls.get('mos-t-a2hs')) return;
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios && !bip) return;
    U.ls.set('mos-t-a2hs', '1');
    const el = document.createElement('div');
    el.className = 'a2hs'; el.setAttribute('role', 'note');
    el.innerHTML = `<img src="/icon-192.png" alt="" width="36" height="36"><p>${ios ? esc(t('a2hsIos')) : esc(t('a2hs'))}</p>
      ${!ios ? `<button type="button" class="btn btn--tape" data-act="a2hs">${esc(t('a2hsBtn'))}</button>` : ''}
      <button type="button" class="a2hs__x" data-act="a2hs-x" aria-label="${esc(t('close'))}">${I.x}</button>`;
    document.body.append(el);
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    addEventListener('load', () => { navigator.serviceWorker.register('/t/sw.js', { scope: '/t/' }).catch(() => {}); });
  }

  window.MTA = { S, U, I, t, zl, mt, esc, $, app, boxDlg, NO, sk, group, depOwe, pub, FN, ACT, FORM, HELP, AFTER, VIEW, render: renderMove, load, route, busy, errText, showErr,
    scrollToSec, rooms, roomOf, boxStats, boxStatus, okColor, okIcon, firstName, levelName, roleName, stageLabel, visStages, stageTime, sortedPhotos, photoCap,
    topRow, footBasic, renderShell, applyStars, nowIso };

  // запуск — после того как выполнятся все файлы этапа 2 (они идут следом и регистрируют свои блоки в MTA)
  document.addEventListener('DOMContentLoaded', () => U.fontsReady.then(route));
})();
