/*
 * MELBUS Ekipa — приложение бригады (PWA, /app/), рабочая версия прототипа /proto/app/ (дизайн одобрен владельцем).
 * Сервер — /api/os/* (docs/crm/API.md), что умеет приложение — docs/crm/SYSTEM.md §4–§10.
 *   window.MOS      — общий клиент /os/api.js (запросы, справочники, деньги в грошах → zł)
 *   window.AppStore — store.js: кэш без сети, очередь действий и фото, синхронизация
 *   window.I18N     — i18n.js: все тексты интерфейса, каждая запись = { ru, pl, uk, en }
 *   window.OS       — /os/os.js: «живой» слой (заголовки строками, цифры барабанами)
 * Всё на чистом JS: экран = строка HTML, действия — data-act (делегирование кликов).
 */
(() => {
  'use strict';
  const M = window.MOS, D = window.AppStore, DICT = window.I18N;
  const app = document.getElementById('app');
  const scr = document.getElementById('scr');
  const ov = document.getElementById('ov');
  const LANGS = ['pl', 'en', 'ru', 'uk'];
  const LOC = { ru: 'ru-RU', pl: 'pl-PL', uk: 'uk-UA', en: 'en-GB' };
  const OFFICE = ['owner', 'manager'];

  /* ---------- хранилище мелочей (localStorage, без него тоже работает) ---------- */
  const ls = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, String(v));
    } catch (e) { /* приватный режим */ }
    return null;
  };
  const lsJ = (k, v) => {
    if (v === undefined) { try { return JSON.parse(ls(k) || 'null'); } catch (e) { return null; } }
    ls(k, v === null ? null : JSON.stringify(v));
    return null;
  };

  /* ---------- язык и тексты ---------- */
  let L = 'pl';
  const PR = {};
  function plural(forms, n) {
    const c = (PR[L] ||= new Intl.PluralRules(LOC[L])).select(Number(n) || 0);
    return forms[c] ?? forms.many ?? forms.other ?? forms.one ?? '';
  }
  function t(k, v) {
    const r = DICT[k];
    let s = r ? (r[L] ?? r.pl) : k;
    if (s && typeof s === 'object') s = plural(s, v?.n ?? 0);
    return v ? String(s).replace(/\{(\w+)\}/g, (m, x) => (v[x] ?? m)) : s;
  }
  const tn = (k, n) => `${n} ${t(k, { n })}`;
  const tr = (rec) => M.t(rec, L);
  const esc = M.esc;
  const zl = (gr) => M.zl(gr, L);
  // язык: ?lang= → выбранный этим сотрудником на этом телефоне → его язык в Пульте → последний на телефоне → язык телефона
  function pickLang(me) {
    const q = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(q)) { saveLang(q, me); return q; }
    if (me) {
      const m = ls(`mos-app-lang:${me.id}`);
      if (LANGS.includes(m)) return m;
      if (LANGS.includes(me.lang)) return me.lang;
    }
    const s = ls('mos-app-lang');
    if (LANGS.includes(s)) return s;
    const n = (navigator.language || '').slice(0, 2).toLowerCase();
    return LANGS.includes(n) ? n : n === 'ua' ? 'uk' : 'pl';
  }
  function saveLang(l, me) { ls('mos-app-lang', l); if (me) ls(`mos-app-lang:${me.id}`, l); }
  function setLang(l) {
    L = l;
    document.documentElement.lang = l;
    D.setLang(l);
    document.title = t('app_title');
  }

  /* ---------- время ---------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  // время везде — варшавское (телефон может быть настроен на другой пояс)
  const TZ = 'Europe/Warsaw';
  const hm = (at) => (at ? new Intl.DateTimeFormat(LOC[L], { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(at)) : '');
  const wHour = () => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }).format(new Date())) % 24;
  const hms = (ms) => { ms = Math.max(0, ms); return `${Math.floor(ms / 3.6e6)}:${pad2(Math.floor(ms / 6e4) % 60)}:${pad2(Math.floor(ms / 1e3) % 60)}`; };
  const hmm = (ms) => { ms = Math.max(0, ms); return `${Math.floor(ms / 3.6e6)}:${pad2(Math.floor(ms / 6e4) % 60)}`; };
  const wDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const today = () => D.list()?.today || wDate();
  const shortDate = (ymd) => new Intl.DateTimeFormat(LOC[L], { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
  const longDate = (ymd) => new Intl.DateTimeFormat(LOC[L], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
  function dayLabel(ymd) {
    const td = today();
    if (ymd === td) return t('today');
    if (ymd === addDays(td, 1)) return t('tomorrow');
    if (ymd === addDays(td, -1)) return t('yesterday');
    return longDate(ymd);
  }
  const fmtH = (h) => { const ms = Number(h || 0) * 3.6e6; return hmm(ms); };

  /* ---------- иконки ---------- */
  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>', more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>',
    phone: '<path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/>',
    nav: '<path d="M3 11l18-8-8 18-2-8z"/>', home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    job: '<path d="M9 3h6v3H9zM7 5H5v16h14V5h-2M8.5 11h7M8.5 15h5"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM18.5 14H20M14 18.5V20M17.5 17.5H20V20h-2.5z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', chev: '<path d="M9 6l6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    warn: '<path d="M12 4l9 16H3zM12 10v4.5M12 17.5h.01"/>', pause: '<path d="M9 6v12M15 6v12"/>', play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', star: '<path d="M12 3.5l2.6 5.5 6 .7-4.5 4.1 1.2 6L12 16.8l-5.3 3 1.2-6-4.5-4.1 6-.7z"/>',
    pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>', van: '<path d="M2.5 16.5V7h11v9.5M13.5 10h4l3 3.5v3h-7M6 17.5a1.6 1.6 0 1 0 0 .1M17 17.5a1.6 1.6 0 1 0 0 .1"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>', out: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
    sync: '<path d="M4.5 12a7.5 7.5 0 0 1 13.2-4.9M19.5 12a7.5 7.5 0 0 1-13.2 4.9M18 3.5v4h-4M6 20.5v-4h4"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.6 3.5 5.4 3.5 8.5s-1.1 5.9-3.5 8.5c-2.4-2.6-3.5-5.4-3.5-8.5s1.1-5.9 3.5-8.5z"/>',
    box: '<path d="M3.5 8L12 3.5 20.5 8v8.5L12 21 3.5 16.5zM3.5 8L12 12.5 20.5 8M12 12.5V21"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="1.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    book: '<path d="M5 4.5h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8.5h6"/>',
    user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>',
    tg: '<path d="M21 4L3 11l6 2.2L11 20l3.2-4.3 4.3 3zM9 13.2L21 4"/>',
    skip: '<path d="M6 5.5l8 6.5-8 6.5zM17.5 5.5v13"/>', undo: '<path d="M9 6L4 11l5 5M4 11h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  };
  const ic = (k, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${P[k]}</svg>`;
  const img3d = (k) => `/img/icons/${encodeURIComponent(k || 'box')}.webp`;

  /* ---------- справочники ---------- */
  const meta = () => D.meta() || { rooms: [], stages: [], incidents: [], pay_methods: [], roles: [], job_status: {}, levels: [], extras: [], item_steps: {} };
  const stageDef = (n) => meta().stages.find((s) => s.n === Number(n)) || { n, key: '', t: '', d: '', check: [], photos: 0, labels: [], cta: '' };
  const roomOf = (id) => meta().rooms.find((r) => r.id === id) || { id: id || 'other', c: '#64748B', n: { pl: id || '—' } };
  const roleName = (id) => tr(meta().roles.find((r) => r.id === id)?.t) || id || '';
  const levelName = (id) => tr(meta().levels.find((l) => Number(l.id) === Number(id))?.t) || '';
  const darkText = (hex) => { const n = parseInt(String(hex).slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 > 150; };
  const KIND = { depart: 'basic', arrive: 'basic', protect: 'basic', back: 'basic', pack: 'pack', load: 'load', drive: 'drive', unload: 'unload', assemble: 'assemble', accept: 'accept' };

  /* ---------- кто я ---------- */
  const me = () => D.me() || { id: '', name: '', role: 'mover' };
  const isLead = () => ['lead', ...OFFICE].includes(me().role);
  const firstName = (n) => String(n || '').split(/\s+/)[0];

  /* ---------- состояние интерфейса ---------- */
  const U = {
    R: [{ name: 'today' }],
    cur: ls('mos-app-cur'),
    pin: '', phone: ls('mos-app-phone') || '', msg: '', msgKind: '',
    x: {},          // доп. работы по заказу: { sel: {id: qty}, custom: [{title, price}], title, price }
    h: {},          // приёмка по заказу: { rating, method, amount, note }
    sc: null,       // сканер
    bx: null,       // черновик коробки
    inc: null,      // черновик происшествия
    sign: null,     // подпись клиента
    busy: false,
    lockT: 0, last: {},   // защита от случайного второго касания
    van: null,      // черновик проверки буса
    mat: {},        // черновики «сколько ушло материалов» по заказу
    off: null,      // черновик просьбы о выходном
    jobErr: {},     // заказ не открылся: { id: 'offline' | 'error' }
  };
  const route = () => U.R[U.R.length - 1];
  const xs = (id) => (U.x[id] ||= { sel: {}, custom: [], title: '', price: '' });
  const hs = (id) => (U.h[id] ||= lsJ(`mos-app-h:${id}`) || { rating: 0, method: '', amount: '', note: '' });
  const saveH = (id) => lsJ(`mos-app-h:${id}`, U.h[id]);
  const chk = (id, n) => lsJ(`mos-chk:${id}:${n}`) || [];

  /* ---------- день: начало, перерывы, конец (из отметок времени) ---------- */
  function dayState() {
    const td = today();
    let s = null;
    for (const e of D.times()) {
      const tm = Date.parse(e.at);
      if (e.kind === 'day_start') s = { start: tm, end: null, brk: 0, bs: null, breaks: 0 };
      else if (!s) continue;
      else if (e.kind === 'break_start') { if (!s.bs && !s.end) { s.bs = tm; s.breaks++; } }
      else if (e.kind === 'break_end') { if (s.bs) { s.brk += tm - s.bs; s.bs = null; } }
      else if (e.kind === 'day_end' && !s.end) { if (s.bs) { s.brk += tm - s.bs; s.bs = null; } s.end = tm; }
    }
    if (!s) return { state: 'none' };
    const sd = wDate(new Date(s.start));
    // незакрытый день идёт, пока с начала меньше 16 часов (работа через полночь — тот же день); дольше — «не закрыт»
    if (!s.end && Date.now() - s.start > 16 * 3.6e6) return { state: 'none', stale: sd };
    if (s.end && sd !== td && wDate(new Date(s.end)) !== td) return { state: 'none' };
    const worked = () => { const end = s.end || Date.now(); return Math.max(0, end - s.start - s.brk - (s.bs ? end - s.bs : 0)); };
    return { ...s, state: s.end ? 'ended' : s.bs ? 'break' : 'running', worked };
  }

  /* ---------- заказ: шаги, коробки ---------- */
  const isClosed = (s) => s.status === 'done' || s.status === 'skipped';
  const curStage = (j) => (j.stages || []).find((s) => !isClosed(s)) || null;
  const stageOf = (j, n) => (j.stages || []).find((s) => s.stage === Number(n));
  const nextStage = (j, n) => (j.stages || []).find((s) => s.stage > Number(n) && !isClosed(s)) || null;
  const boxesOf = (j) => (j.boxes || []).filter((b) => b.status && b.status !== 'free');
  const LOADED = ['loaded', 'unloaded', 'placed', 'unpacked'];
  const UNLOADED = ['unloaded', 'placed', 'unpacked'];
  const boxLabel = (b) => (b.room ? `${tr(roomOf(b.room).n)} · ${pad2(b.num || 0)}` : b.code);
  const myCrew = (j) => (j.crew || []).find((c) => c.staff_id === me().id) || null;
  const photosOf = (j, f) => (j.photos || []).filter(f);
  function scanModeFor(j) {
    const open = (n) => { const s = stageOf(j, n); return !!s && !isClosed(s); };
    if (open(4)) return 'pack';
    if (open(5)) return 'load';
    if (open(1) || open(2) || open(3)) return stageOf(j, 4) ? 'pack' : 'load';
    return 'unload';
  }
  // этап «загружено» в лестнице вещи (ITEM_STEPS в src/data/os.ts): asm/tv — 3-й, plain/conn — 2-й
  const LOAD_AT = { asm: 3, tv: 3, plain: 2, conn: 2 };
  const itemLoaded = (x) => x.step >= (LOAD_AT[x.steps] || 2);
  const curJobId = () => {
    const r = route();
    if (r.id) return r.id;
    if (U.cur && (D.list()?.jobs || []).some((j) => j.id === U.cur)) return U.cur;
    const td = today();
    const list = (D.list()?.jobs || []).filter((j) => j.date === td && !['done', 'closed'].includes(j.status));
    return list[0]?.id || U.cur || null;
  };

  /* ---------- интерфейс: всплывашки, звук, листы ---------- */
  let toastT;
  function toast(text, kind = '') {
    ov.querySelector('.toast:not(.room-hint)')?.remove();
    clearTimeout(toastT);
    const el = document.createElement('div');
    el.className = `toast${kind ? ` toast--${kind}` : ''}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `<i></i><span>${text}</span>`;
    ov.append(el);
    toastT = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'warn' ? 4200 : 2600);
  }
  function buzz(okay = true) {
    try { navigator.vibrate?.(okay ? 35 : [60, 40, 60]); } catch (e) { /* */ }
    try {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      buzz.ctx ||= new A();
      const c = buzz.ctx, o = c.createOscillator(), g = c.createGain();
      o.frequency.value = okay ? 1320 : 330; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, c.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.13);
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.14);
    } catch (e) { /* без звука */ }
  }
  // лист снизу; тот же лист перерисовывается на месте (без повторной анимации), черновики (U.bx, U.inc…) не трогаем
  function sheet(html, cls = '') {
    const cur = ov.querySelector('section.sheet');
    if (cur && cur.dataset.cls === cls) { cur.innerHTML = html; bindFiles(cur); return cur; }
    ov.querySelectorAll('.sheet, .sheet-bg').forEach((e) => e.remove());
    ov.insertAdjacentHTML('beforeend', `<div class="sheet-bg" data-act="sheet-close"></div><section class="sheet ${cls}" data-cls="${cls}" role="dialog" aria-modal="true">${html}</section>`);
    U.lockT = Date.now() + 320;
    bindFiles(ov);
    return ov.querySelector('section.sheet');
  }
  function closeSheet() {
    ov.querySelectorAll('.sheet, .sheet-bg').forEach((e) => e.remove());
    U.sign = null;
    if (U.bx) { U.bx.ph.forEach((p) => URL.revokeObjectURL(p.url)); U.bx = null; }
    if (U.inc) { if (U.inc.ph) URL.revokeObjectURL(U.inc.ph.url); U.inc = null; }
    if (dirty) softRender();
  }
  function closeMenu() { ov.querySelectorAll('.menu, .menu-bg').forEach((e) => e.remove()); }
  function closeOverlays() { closeMenu(); closeSheet(); stopScan(); ov.querySelector('.done')?.remove(); }
  function confirmSheet(text, yes, onYes, danger) {
    const s = sheet(`<p class="sheet__t">${text}</p><div class="grid2"><button class="btn btn--ghost" data-act="sheet-close">${t('cancel')}</button>
      <button class="btn ${danger ? 'btn--dark' : 'btn--tape'}" data-act="cf-yes">${yes}</button></div>`);
    s.querySelector('[data-act="cf-yes"]').addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() < U.lockT) return; closeSheet(); onYes(); });
  }

  /* ---------- шапка, полоска связи, вкладки ---------- */
  function bar(title, sub = '', backBtn = true) {
    const d = dayState();
    // часы дня в шапке — если хватает места: с длинным заголовком («Стандарты MELBUS») их не показываем
    const clock = (d.state === 'running' || d.state === 'break') && !(backBtn && String(title).replace(/<[^>]*>/g, '').length > 13)
      ? `<span class="clock${d.state === 'break' ? ' is-pause' : ''}"><i></i><span data-clockm>${hmm(d.worked())}</span></span>` : '';   // в шапке — без секунд (место для заголовка)
    return `<header class="bar">${backBtn ? `<button class="ib" data-act="back" aria-label="${t('back')}">${ic('back')}</button>` : '<span class="bar__gap"></span>'}
      <div class="bar__t">${title}${sub ? `<small>${sub}</small>` : ''}</div>${clock}<button class="ib" data-act="menu" aria-label="${t('menu')}">${ic('more')}</button></header><div data-net></div>`;
  }
  function updateNet() {
    const s = D.status(), box = scr.querySelector('[data-net]');
    if (!box) return;
    let h = '';
    if (!s.net) h = `<div class="net"><i></i><span><b>${t('net_off')}</b> · ${s.pending ? t('net_waiting', { n: s.pending }) : t('net_saved')}</span></div>`;
    else if (s.sending && s.pending) h = `<div class="net net--sync"><i></i><span>${t('net_sending', { n: s.pending })}</span></div>`;
    else if (s.storageOff && s.pending) h = `<div class="net net--info"><i></i><span>${t('net_photos_later')}</span></div>`;
    else if (s.pending) h = `<button class="net net--wait" data-act="sync-now"><i></i><span>${t('net_waiting', { n: s.pending })} · ${t('net_retry')}</span></button>`;
    if (s.rejected) h += `<button class="net net--bad" data-act="rejected"><i></i><span>${t('rej_bar', { n: s.rejected })}</span></button>`;
    if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; }
  }
  // сервер отказал навсегда: список остаётся на виду, пока не нажмут «Понятно»
  function rejectedSheet() {
    const list = D.rejected().slice().reverse();
    sheet(`<p class="sheet__t">${t('rej_t')}</p><p class="muted small">${t('rej_sub')}</p>
      <div class="rej">${list.map((x) => `<div class="rej__i">${ic('warn')}<div><b>${esc(warnText(x.code, x))}</b><small>${[x.job, hm(x.at)].filter(Boolean).map(esc).join(' · ')}</small></div></div>`).join('')}</div>
      <button class="btn btn--dark btn--block" data-act="rej-ok">${t('got_it')}</button>`, 'sheet--rej');
  }

  /* ---------- загрузка, ошибка, «Повторить» ---------- */
  const skel = (n = 3, cls = '') => `<div class="sks${cls ? ` ${cls}` : ''}" aria-busy="true" aria-label="${t('loading')}">${'<i class="sk"></i>'.repeat(n)}</div>`;
  const errBox = (what, offline) => `<div class="empty empty--err">${ic('warn', 'empty__ic')}<p><b>${t('load_fail_t')}</b><br>${offline || !D.status().net ? t('load_offline') : t('load_fail')}</p>
    <button class="btn btn--ghost" data-act="retry" data-v="${what}">${ic('sync')}${t('retry')}</button></div>`;
  // данные экрана (часы, наличные…): подгружаем, если их нет или они старше maxAge; после ошибки — только кнопкой или через 15 с
  function need(name, maxAge = 60e3) {
    const r = D.res(name);
    if (r.loading || (r.error && Date.now() - r.errT < 15e3)) return r;
    if (!r.t || (Date.now() - r.t > maxAge && D.status().net)) D.load(name);
    return D.res(name);
  }
  const resBody = (name, r, fn, n = 3, cls = 'sks--rows') => (r.data ? fn(r.data) + (r.error && Date.now() - r.t > 60e3 ? `<p class="stale">${t('as_of', { t: hm(r.t) })} · ${t('net_off').toLowerCase()}</p>` : '')
    : r.error ? errBox(name, r.error === 'offline') : skel(n, cls));
  const tabs = (cur) => `<nav class="tabs" aria-label="${t('sections')}">
    <button class="tab" data-act="tab" data-v="today" ${cur === 'today' ? 'aria-current="page"' : ''}>${ic('home')}<span>${t('tab_today')}</span></button>
    <button class="tab" data-act="tab" data-v="job" ${cur === 'job' ? 'aria-current="page"' : ''}>${ic('job')}<span>${t('tab_job')}</span></button>
    <button class="tab tab--scan" data-act="tab" data-v="scan"><span>${ic('qr')}</span><span>${t('tab_scan')}</span></button>
    <button class="tab" data-act="tab" data-v="time" ${cur === 'time' ? 'aria-current="page"' : ''}>${ic('clock')}<span>${t('tab_time')}</span></button>
    <button class="tab" data-act="tab" data-v="more" ${cur === 'more' ? 'aria-current="page"' : ''}>${ic('user')}<span>${t('tab_more')}</span></button></nav>`;

  /* ---------- вход ---------- */
  function vLogin() {
    const dots = Array.from({ length: Math.max(4, U.pin.length) }, (_, i) => `<i class="${i < U.pin.length ? 'on' : ''}"></i>`).join('');
    return `<div class="login">
      <div class="login__top"><img class="login__logo" src="/brand/melbus-dark.svg" alt="MELBUS" width="132" height="29">
        <div class="langs langs--d" role="group" aria-label="${t('language')}">${LANGS.map((l) => `<button data-act="lang" data-v="${l}" aria-pressed="${l === L}">${l.toUpperCase()}</button>`).join('')}</div></div>
      <h1 class="login__t">${t('login_title')}</h1>
      <p class="login__p">${t('login_sub')}</p>
      <label class="field"><span>${t('phone')}</span><input type="tel" inputmode="tel" autocomplete="tel" value="${esc(U.phone)}" data-el="phone" placeholder="600 111 222"></label>
      <p class="field__lbl" id="pin-l">${t('pin')}</p>
      <div class="pin" data-el="pin" role="img" aria-labelledby="pin-l">${dots}</div>
      <p class="login__msg${U.msgKind ? ` is-${U.msgKind}` : ''}" data-el="msg" role="alert">${U.msg}</p>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="key" data-act="key" data-v="${n}">${n}</button>`).join('')}
        <button class="key key--fn" data-act="key" data-v="c" aria-label="${t('erase')}">${t('erase')}</button><button class="key" data-act="key" data-v="0">0</button>
        <button class="key key--ok${U.pin.length >= 4 ? ' is-on' : ''}" data-act="key" data-v="ok">${t('login_go')}</button></div></div>`;
  }
  function pinPaint() {
    const box = scr.querySelector('[data-el="pin"]');
    if (!box) return;
    box.innerHTML = Array.from({ length: Math.max(4, U.pin.length) }, (_, i) => `<i class="${i < U.pin.length ? 'on' : ''}"></i>`).join('');
    scr.querySelector('.key--ok')?.classList.toggle('is-on', U.pin.length >= 4);
  }
  function loginMsg(text, kind = 'err') {
    U.msg = text; U.msgKind = kind;
    const m = scr.querySelector('[data-el="msg"]');
    if (m) { m.textContent = text; m.className = `login__msg is-${kind}`; }
  }
  async function doLogin() {
    if (U.busy || U.pin.length < 4) return;
    const phone = (scr.querySelector('[data-el="phone"]')?.value || U.phone).trim();
    if (phone.replace(/\D/g, '').length < 9) { loginMsg(t('err_phone')); shakePin(); return; }
    U.busy = true; U.phone = phone; ls('mos-app-phone', phone);
    loginMsg(t('login_wait'), 'info');
    scr.querySelector('.key--ok')?.classList.add('is-busy');
    try {
      await M.api('POST', 'auth/login', { phone, secret: U.pin });
      const r = await M.api('GET', 'me');
      if (!r.me) throw new M.Err(401, 'login');
      await D.setMe(r.me);
      ls('mos-app-out', null);
      U.pin = ''; U.msg = ''; U.login = false;
      setLang(pickLang(r.me));
      U.R = [{ name: 'today' }];
      await D.loadMeta().catch(() => null);
      render('fwd');
      D.syncNow(true);
    } catch (e) {
      U.pin = '';
      const c = e.code;
      loginMsg(c === 'wrong' ? t('err_wrong') : c === 'wait' ? t('err_wait') : c === 'offline' ? t('err_offline') : c === 'phone' ? t('err_phone') : t('err_generic', { code: c }));
      shakePin(); buzz(false);
    } finally { U.busy = false; scr.querySelector('.key--ok')?.classList.remove('is-busy'); }
  }
  function shakePin() { const b = scr.querySelector('[data-el="pin"]'); if (!b) return; pinPaint(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }

  /* ---------- «Сегодня» ---------- */
  function dayBox() {
    const d = dayState();
    if (d.state === 'running' || d.state === 'break') {
      return `<div class="daybox"><div><div class="daybox__n" data-clock>${hms(d.worked())}</div>
        <div class="daybox__s">${d.state === 'break' ? t('day_on_break') : t('day_working_since', { t: hm(d.start) })}</div></div>
        <button class="btn btn--ghost-d btn--sm" data-act="break">${d.state === 'break' ? ic('play') + t('break_end') : ic('pause') + t('break_start')}</button></div>
        <button class="btn btn--ghost-d btn--block" data-act="day-end">${ic('stop')}${t('day_end')}</button>${canVan() && !vanChecked() ? vanBox() : ''}`;
    }
    if (d.state === 'ended') {
      return `<div class="daybox"><div><div class="daybox__n">${hmm(d.worked())}</div><div class="daybox__s">${t('day_ended_at', { t: hm(d.end) })}</div></div>
        <span class="badge badge--tape">${t('done')}</span></div><button class="link link--d" data-act="day-start">${t('day_again')}</button>`;
    }
    return `${d.stale ? `<p class="hello__warn">${ic('warn')}${t('day_stale', { d: shortDate(d.stale) })}</p>` : ''}<button class="btn btn--tape btn--block" data-act="day-start">${ic('play')}${t('day_start')}</button>`;
  }
  function jobCard(row) {
    const v = D.jobView(row.id);
    const st = v ? v.stages : null;
    const all = st ? st.length : Number(row.st_all || 0);
    const done = st ? st.filter(isClosed).length : Number(row.st_done || 0);
    const status = v?.status || row.status;
    const cur = v ? curStage(v) : null;
    const finished = ['done', 'closed'].includes(status);
    const badge = finished ? `<span class="badge badge--ok">${t('done')}</span>`
      : cur && done ? `<span class="badge badge--tape">${t('step_n', { n: (st.indexOf(cur) + 1) })} · ${esc(tr(stageDef(cur.stage).t))}</span>`
        : `<span class="badge">${esc(tr(meta().job_status[status]) || status)}</span>`;
    const fl = (f, l) => [f != null ? floorTxt(f) : '', l != null ? (Number(l) ? t('lift_yes') : t('lift_no')) : ''].filter(Boolean).join(', ');
    const crew = String(row.crew || '').split(', ').filter(Boolean);
    return `<button class="card card--press job${Number(row.level) === 1 ? ' job--van' : Number(row.level) === 2 ? ' job--move' : ''}" data-act="open-job" data-v="${esc(row.id)}">
      <div class="row row--sb"><span class="job__time">${esc(row.window || '—')}</span>${badge}</div>
      <div class="row row--sb"><b class="job__client">${esc(row.client || '—')}</b><span class="badge badge--dark">${esc(levelName(row.level))}</span></div>
      <div class="job__addr"><p><span class="ab">A</span><span>${esc(row.addr_from || '—')}${row.addr_from ? ` <span class="muted">· ${esc(fl(row.floor_from, row.lift_from))}</span>` : ''}</span></p>
        <p><span class="ab ab--b">B</span><span>${esc(row.addr_to || '—')}${row.addr_to ? ` <span class="muted">· ${esc(fl(row.floor_to, row.lift_to))}</span>` : ''}</span></p></div>
      <div class="row row--sb"><span class="crew">${crew.slice(0, 5).map((c) => `<i title="${esc(c)}">${esc(c.slice(0, 1))}</i>`).join('')}</span>
        <span class="muted job__meta">${esc(row.id)}${row.my_role ? ` · ${esc(roleName(row.my_role))}` : ''}</span></div>
      <div class="prog" aria-label="${t('progress')}"><i style="width:${all ? (done / all) * 100 : 0}%"></i></div></button>`;
  }
  const floorTxt = (f) => (Number(f) === 0 ? t('floor0') : t('floor_n', { n: f }));

  function vToday() {
    const m = me(), list = D.list(), td = today();
    const h = wHour(), st = D.status();
    if (canVan()) need('kit', 10 * 60e3);   // проверка буса: сделана ли сегодня (сервер помнит и с другого телефона)
    const hi = h >= 5 && h < 12 ? t('hello_morning') : h >= 12 && h < 18 ? t('hello_day') : t('hello_evening');
    const plates = new Set();
    for (const j of list?.jobs || []) if (j.date === td) { const v = D.jobView(j.id); const c = v && myCrew(v); if (c?.plate) plates.add(c.plate); }
    const all = (list?.jobs || []).filter((j) => j.date >= td || !['done', 'closed'].includes(j.status));
    const jobs = all.filter((j) => j.date <= addDays(td, 1)), later = all.length - jobs.length;
    const noToday = !all.some((j) => j.date === td);
    const groups = [];
    for (const j of jobs) { let g = groups.find((x) => x.d === j.date); if (!g) groups.push(g = { d: j.date, list: [] }); g.list.push(j); }
    const body = !list
      ? (st.listErr ? errBox('list', st.listErr === 'offline') : skel(3))
      : `${noToday ? `<div class="empty" data-empty="today"><img src="${img3d('calendar')}" alt="" width="96" height="96"><p><b>${t('no_jobs_today')}</b>${all.length ? '' : `<br>${t('no_jobs_sub')}`}</p></div>` : ''}
        ${groups.map((g) => `<div class="row row--sb"><h2 class="h h--s">${esc(dayLabel(g.d))}</h2><span class="muted small">${tn('jobs_n', g.list.length)}</span></div>${g.list.map(jobCard).join('')}`).join('')}
        ${later ? `<button class="btn btn--ghost btn--block" data-act="week">${t('week_more', { n: later })}${ic('chev')}</button>` : ''}`;
    return `${bar(`<img src="/brand/melbus-dark.svg" alt="MELBUS" width="112" height="24" class="bar__logo">`, '', false)}
      <main class="view"><section class="hello"><p class="hello__d">${esc(longDate(td))}</p><h1 class="hello__t">${esc(hi)},<br>${esc(firstName(m.name))}</h1>
        <p class="hello__r">${esc(roleName(m.role))}${plates.size ? ` · ${t('van')} ${esc([...plates].join(', '))}` : ''}</p>${dayBox()}</section>
      <div class="pad">${body}</div></main>${tabs('today')}`;
  }

  /* ---------- заказ ---------- */
  function vLoadingJob(id) {
    const e = U.jobErr[id];
    const body = !e ? skel(4) : e === 'offline'
      ? `<div class="empty">${ic('warn', 'empty__ic')}<p>${t('job_not_saved')}</p><button class="btn btn--ghost" data-act="retry" data-v="job">${ic('sync')}${t('retry')}</button></div>` : errBox('job');
    return `${bar(t('job_t', { id: esc(id) }))}<main class="view"><div class="pad">${body}</div></main>${tabs('job')}`;
  }
  const addrLine = (a) => [floorTxt(a.floor), Number(a.lift) ? t('lift_yes') : t('lift_no'), t(`house_${a.house ?? 0}`), t(`door_${a.door ?? 0}`)].join(' · ');
  function vJob(r) {
    const j = D.jobView(r.id);
    if (!j) return vLoadingJob(r.id);
    if (!D.meta()) return vNoMeta();
    const cur = curStage(j), st = j.stages || [];
    const done = st.filter(isClosed).length;
    const started = st.map((s) => s.started_at).filter(Boolean).sort()[0];
    const onJob = started ? (j.done_at ? Date.parse(j.done_at) : Date.now()) - Date.parse(started) : 0;
    const steps = st.map((s, i) => {
      const d = stageDef(s.stage), isCur = cur && s.stage === cur.stage;
      const sub = s.status === 'done' ? t('done_at', { t: hm(s.ended_at) }) : s.status === 'skipped' ? t('skipped') : s.status === 'active' ? t('in_work') : tr(d.d);
      return `<li><button class="step${s.status === 'done' ? ' is-done' : ''}${s.status === 'skipped' ? ' is-skip' : ''}${isCur ? ' is-cur' : ''}" data-act="stage" data-v="${s.stage}">
        <span class="step__n">${s.status === 'done' ? ic('check') : s.status === 'skipped' ? ic('skip') : i + 1}</span>
        <span class="step__t">${esc(tr(d.t))}<span class="step__s">${esc(sub)}</span></span>${ic('chev')}</button></li>`;
    }).join('');
    const addr = ['from', 'to'].map((k, i) => {
      const a = j[k];
      if (!a) return '';
      return `<div class="addr"><span class="ab${i ? ' ab--b' : ''}">${i ? 'B' : 'A'}</span><div><p class="addr__t">${esc(a.address)}</p><p class="addr__s">${esc(addrLine(a))}</p>
        ${a.access_notes ? `<p class="addr__n">${esc(a.access_notes)}</p>` : ''}${a.client_note ? `<p class="addr__n addr__n--c"><b>${t('client_note')}</b> ${esc(a.client_note)}</p>` : ''}</div>
        <a class="nav-btn" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.address)}" target="_blank" rel="noopener" aria-label="${t('navigate')}">${ic('nav')}</a></div>`;
    }).filter(Boolean).join('<div class="sep"></div>');
    const incl = (j.changes || []).filter((c) => Number(c.included));
    const extras = (j.changes || []).filter((c) => !Number(c.included));
    const waiting = extras.filter((c) => c.status === 'proposed').length;
    const crew = (j.crew || []).map((c) => `<div class="mate"><span class="mate__i">${esc(String(c.name || '?').slice(0, 1))}</span><span class="mate__n"><b>${esc(c.name)}${c.staff_id === me().id ? ` <span class="muted">· ${t('you')}</span>` : ''}</b>
      <small>${esc(roleName(c.role))}${c.plate ? ` · ${esc(c.plate)}` : ''}</small></span>${c.phone && c.staff_id !== me().id ? `<a class="nav-btn" href="tel:${esc(c.phone)}" aria-label="${t('call')} ${esc(c.name)}">${ic('phone')}</a>` : ''}</div>`).join('');
    const nb = boxesOf(j).length;
    const mode = scanModeFor(j);
    return `${bar(esc(j.id), `${esc(levelName(j.level))} · ${esc(dayLabel(j.date))}${j.window ? ` · ${esc(j.window)}` : ''}`)}
      <main class="view"><section class="jhead"><div class="jhead__top"><div><p class="jhead__c">${esc(j.client?.name || '—')}</p>
        <p class="jhead__m">${tn('people_n', (j.crew || []).length || j.crew_size || 0)}${j.vans_needed ? ` · ${tn('vans_n', j.vans_needed)}` : ''}</p></div>
        ${j.client?.phone ? `<a class="btn btn--tape btn--sm btn--ic" href="tel:${esc(j.client.phone)}" aria-label="${t('call_client')}">${ic('phone')}</a>` : ''}</div>
        <div class="timer"><div><b>${st.length ? Math.min(done + (cur ? 1 : 0), st.length) : 0}/${st.length}</b><span>${t('t_step')}</span></div>
          <div><b data-jobclock data-since="${started || ''}" data-until="${j.done_at || ''}">${started ? hmm(onJob) : '—'}</b><span>${t('t_on_job')}</span></div>
          <div><b>${j.plan_hours ? fmtH(j.plan_hours) : '—'}</b><span>${t('t_plan')}</span></div></div></section>
      <div class="pad pad--dock pad--tabs">
        <div class="card">${addr || `<p class="muted">${t('no_address')}</p>`}</div>
        ${j.notes ? `<div class="note"><b>${t('manager_note')}</b>${esc(j.notes)}</div>` : ''}
        <div class="quick"><button data-act="scan" data-v="${mode}"><img src="${img3d('box')}" alt="">${t('q_boxes')}${nb ? ` · ${nb}` : ''}</button>
          <button data-act="go" data-v="items"${(j.items || []).length ? '' : ' disabled'}><img src="${img3d('wardM')}" alt="">${t('q_items')}</button>
          <button data-act="go" data-v="extra"><img src="${img3d('drill')}" alt="">${t('q_extra')}${waiting ? `<em class="dot">${waiting}</em>` : ''}</button>
          <button data-act="incident"><img src="${img3d('shield')}" alt="">${t('q_incident')}</button></div>
        ${summary(j, mode)}${matCard(j)}
        ${incl.length ? `<div class="card"><p class="k">${t('included')}</p><ul class="incl">${incl.map((c) => `<li>${ic('check')}<span>${esc(c.title)}${Number(c.qty) > 1 ? ` × ${c.qty}` : ''}</span></li>`).join('')}</ul></div>` : ''}
        ${extras.length ? `<button class="card card--press" data-act="go" data-v="extra"><div class="row row--sb"><span class="k">${t('extra_works')}</span>${waiting ? `<span class="badge badge--amber">${t('wait_sign_n', { n: waiting })}</span>` : ''}</div>
          ${extras.map((c) => `<div class="row row--sb small"><span>${esc(c.title)}${Number(c.qty) > 1 ? ` × ${c.qty}` : ''}</span>${chBadge(c)}</div>`).join('')}</button>` : ''}
        <div class="card card--steps"><ul class="steps">${steps}</ul></div>
        ${(j.crew || []).length ? `<div class="card"><p class="k">${t('crew')}</p>${crew}</div>` : ''}
        ${isLead() ? `<div class="card sum"><p><span>${t('price_offer')}</span><b>${zl(j.price)}</b></p>${Number(j.extras_total) ? `<p><span>${t('extras_agreed')}</span><b>+${zl(j.extras_total)}</b></p>` : ''}
          ${Number(j.paid) ? `<p><span>${t('paid')}</span><b>−${zl(j.paid)}</b></p>` : ''}<p class="tot"><span>${t('due')}</span><b>${zl(j.due)}</b></p></div>` : ''}
      </div></main>
      ${cur ? `<div class="dock dock--tabs"><button class="btn btn--tape btn--block" data-act="stage" data-v="${cur.stage}">${t('step_n', { n: st.indexOf(cur) + 1 })}: ${esc(tr(stageDef(cur.stage).t))}${ic('chev')}</button></div>` : ''}
      ${tabs('job')}`;
  }
  // коробки по комнатам и вещи: сколько в бусе, сколько на месте
  function summary(j, mode) {
    const bx = boxesOf(j), it = j.items || [];
    if (!bx.length && !it.length) return '';
    const by = meta().rooms.map((r) => [r, bx.filter((b) => b.room === r.id).length]).filter(([, c]) => c);
    return `<button class="card card--press" data-act="${bx.length ? 'scan' : 'go'}" data-v="${bx.length ? mode : 'items'}">
      ${bx.length ? `<div class="row row--sb"><span class="k">${t('boxes')}</span><span class="badge badge--tape">${bx.length}${j.boxes_planned ? ` / ${j.boxes_planned}` : ''}</span></div>
        <div class="chips">${by.map(([r, c]) => `<span class="chip" style="--c:${r.c}"><i></i>${esc(tr(r.n))} ${c}</span>`).join('')}</div>
        <p class="small muted">${t('in_van')}: <b>${bx.filter((b) => LOADED.includes(b.status)).length}</b> · ${t('in_place')}: <b>${bx.filter((b) => UNLOADED.includes(b.status)).length}</b></p>` : ''}
      ${it.length ? `<p class="small">${t('hand_items', { n: it.filter((x) => x.step >= x.stepNames.length).length, of: it.length })}</p>` : ''}</button>`;
  }
  function chBadge(c) {
    if (c.status === 'proposed') return `<span class="badge badge--amber">${t('ch_wait')}</span>`;
    if (c.status === 'approved') return `<span class="badge badge--tape">${t('ch_ok')} · +${zl(Number(c.price) * Number(c.qty))}</span>`;
    if (c.status === 'done') return `<span class="badge badge--ok">${t('done')}</span>`;
    return `<span class="badge">${t('ch_no')}</span>`;
  }
  function vNoMeta() {
    D.loadMeta().then(() => render(false)).catch(() => null);
    return `${bar(t('loading'))}<main class="view"><div class="pad"><div class="empty"><p>${D.status().net ? t('loading') : t('no_data_offline')}</p></div></div></main>`;
  }

  /* ---------- фото ---------- */
  function photoGrid(j, f, need, labels, q, max = 8) {
    const list = photosOf(j, f);
    const slots = Math.min(max, Math.max(need, list.length + 1));
    let h = '<div class="photos">';
    for (let i = 0; i < slots; i++) {
      const p = list[i], lbl = labels[i] || '';
      if (p) {
        h += `<div class="ph ph--fill"><img src="${esc(D.photoSrc(p.id))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><em>${esc(lbl || t('photo_n', { n: i + 1 }))} · ${hm(p.taken_at)}</em>
          ${D.photoLocal(p.id) ? `<button class="ph__x" data-act="ph-del" data-v="${p.id}" aria-label="${t('photo_del')}">×</button>` : ''}</div>`;
      } else {
        h += `<label class="ph">${ic('cam')}<span>${esc(lbl || (i < need ? t('photo_need') : t('photo_more')))}</span>
          <input type="file" accept="image/*" capture="environment" data-ph='${esc(JSON.stringify(q))}'></label>`;
      }
    }
    h += '</div>';
    const miss = Math.max(0, need - list.length);
    h += `<p class="need">${need ? (miss ? t('photos_left', { n: miss }) : `<b>${t('photos_ready')}</b>`) : t('photos_optional')} · ${t('photos_compress')}</p>`;
    return h;
  }

  /* ---------- шаг ---------- */
  function stageReady(j, s) {
    const d = stageDef(s.stage), k = KIND[d.key];
    const miss = [];
    if (k === 'basic' || k === 'assemble') {
      const c = chk(j.id, s.stage), left = d.check.filter((_, i) => !c.includes(i)).length;
      if (left) miss.push(t('need_check', { n: left }));
    }
    if (d.photos && k !== 'accept') {
      const have = photosOf(j, (p) => p.stage === s.stage && p.kind === d.photoKind).length;
      if (have < d.photos) miss.push(t('need_photos', { n: d.photos - have }));
    }
    if (k === 'load') { const all = boxesOf(j), n = all.filter((b) => !LOADED.includes(b.status)).length; if (n) miss.push(t('need_load', { n })); }
    if (k === 'unload') { const all = boxesOf(j), n = all.filter((b) => !UNLOADED.includes(b.status)).length; if (n) miss.push(t('need_unload', { n })); }
    return miss;
  }
  const checklistHTML = (j, s) => {
    const d = stageDef(s.stage), c = s.status === 'done' && Array.isArray(s.checklist) && s.checklist.length ? s.checklist : chk(j.id, s.stage);
    return `<div class="checks">${d.check.map((x, i) => `<button class="check${c.includes(i) ? ' on' : ''}" data-act="check" data-v="${i}" aria-pressed="${c.includes(i)}"${s.status === 'done' ? ' disabled' : ''}><i>${ic('check')}</i><span>${esc(tr(x))}</span></button>`).join('')}</div>`;
  };
  const meterHTML = (n, of, label) => `<div class="card"><div class="row row--sb"><span class="k">${label}</span><span class="badge ${of && n >= of ? 'badge--ok' : 'badge--tape'}">${of && n >= of ? t('all') : t('left_n', { n: of - n })}</span></div>
    <div class="big">${n}<span class="big__of"> ${t('of')} ${of}</span></div><div class="prog prog--lg"><i style="width:${of ? (n / of) * 100 : 0}%"></i></div></div>`;
  const chip = (b) => `<span class="chip" style="--c:${roomOf(b.room).c}"><i></i>${esc(boxLabel(b))}</span>`;
  const itemIcons = (list, okFn) => `<div class="icons">${list.map((x) => `<img src="${img3d(x.icon)}" alt="${esc(x.name)}" class="${okFn(x) ? 'on' : ''}" width="48" height="48">`).join('')}</div>`;

  function vStage(r) {
    const j = D.jobView(r.id);
    if (!j) return vLoadingJob(r.id);
    if (!D.meta()) return vNoMeta();
    const s = stageOf(j, r.n);
    if (!s) { setTimeout(() => go('job', { id: r.id }, { replace: true, back: true })); return ''; }
    const d = stageDef(s.stage), k = KIND[d.key] || 'basic';
    if (k === 'accept') return vHandover(j, s);
    const idx = j.stages.indexOf(s) + 1;
    const cur = curStage(j);
    let body = `<p class="k">${t('step_of', { n: idx, of: j.stages.length })}</p><h1 class="h">${esc(tr(d.t))}</h1><p class="muted lead">${esc(tr(d.d))}</p>`;
    if (k === 'basic') body += checklistHTML(j, s);
    if (k === 'pack') {
      const bx = boxesOf(j);
      const byRoom = meta().rooms.map((rm) => [rm, bx.filter((b) => b.room === rm.id).length]).filter(([, c]) => c);
      const dis = (j.items || []).filter((x) => ['asm', 'tv', 'conn'].includes(x.steps));
      body += `<button class="card card--press" data-act="scan" data-v="pack"><div class="row row--sb"><span class="k">${t('boxes')}</span><span class="badge badge--tape">${ic('qr', 'i14')} ${t('scanner')}</span></div>
        <div class="big">${bx.length}<span class="big__of"> ${j.boxes_planned ? t('boxes_of_planned', { of: j.boxes_planned }) : t('boxes_packed', { n: bx.length })}</span></div>
        ${byRoom.length ? `<div class="chips">${byRoom.map(([rm, c]) => `<span class="chip" style="--c:${rm.c}"><i></i>${esc(tr(rm.n))} ${c}</span>`).join('')}</div>` : `<p class="muted small">${t('pack_hint')}</p>`}</button>`;
      if (dis.length) body += `<button class="card card--press" data-act="go" data-v="items"><div class="row row--sb"><span class="k">${t('dismantle')}</span><span class="badge">${dis.filter((x) => x.step >= 1).length} ${t('of')} ${dis.length}</span></div>${itemIcons(dis, (x) => x.step >= 1)}</button>`;
    }
    if (k === 'load') {
      const bx = boxesOf(j), n = bx.filter((b) => LOADED.includes(b.status)).length, miss = bx.filter((b) => !LOADED.includes(b.status));
      body += meterHTML(n, bx.length, t('boxes_in_van'));
      if (miss.length) body += `<div class="card"><p class="k">${t('not_loaded')}</p><div class="chips">${miss.map(chip).join('')}</div></div>`;
      body += `<button class="btn btn--dark btn--block" data-act="scan" data-v="load">${ic('qr')}${t('scan_at_van')}</button><p class="muted small">${t('load_hint')}</p>`;
      const big = (j.items || []);
      if (big.length) body += `<button class="card card--press" data-act="go" data-v="items"><div class="row row--sb"><span class="k">${t('furniture')}</span><span class="badge">${big.filter(itemLoaded).length} ${t('of')} ${big.length}</span></div>${itemIcons(big, itemLoaded)}</button>`;
    }
    if (k === 'drive') {
      body += `<div class="card card--dark"><div class="route"><span class="ab">A</span><span class="route__l"></span>${ic('van')}<span class="route__l route__l--rest"></span><span class="ab ab--b">B</span></div>
        <p class="route__a">${esc(j.from?.address || '—')}</p><p class="route__a route__a--b">${esc(j.to?.address || '—')}</p></div>
        <div class="approved">${ic('check')}<div><b>${t('client_sees')}</b><small>${t('client_sees_sub')}</small></div><span></span></div>
        ${j.to?.address ? `<a class="btn btn--ghost btn--block" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(j.to.address)}" target="_blank" rel="noopener">${ic('nav')}${t('nav_to_b')}</a>` : ''}`;
    }
    if (k === 'unload') {
      const bx = boxesOf(j), n = bx.filter((b) => UNLOADED.includes(b.status)).length;
      const rooms = meta().rooms.map((rm) => [rm, bx.filter((b) => b.room === rm.id)]).filter(([, l]) => l.length);
      body += meterHTML(n, bx.length, t('boxes_in_place')) + `<button class="btn btn--dark btn--block" data-act="scan" data-v="unload">${ic('qr')}${t('scan_and_carry')}</button><p class="muted small">${t('place_hint')}</p>`;
      if (rooms.length) body += `<div class="card"><p class="k">${t('by_rooms')}</p>${rooms.map(([rm, l]) => `<div class="roomrow"><i style="background:${rm.c}"></i><b>${esc(tr(rm.n))}</b><span class="muted">${l.filter((b) => UNLOADED.includes(b.status)).length} ${t('of')} ${l.length}</span></div>`).join('')}</div>`;
    }
    if (k === 'assemble') {
      const it = j.items || [];
      if (it.length) body += `<button class="card card--press" data-act="go" data-v="items"><div class="row row--sb"><span class="k">${t('furniture')}</span><span class="badge">${it.filter((x) => x.step >= x.stepNames.length).length} ${t('of')} ${it.length}</span></div>${itemIcons(it, (x) => x.step >= x.stepNames.length)}</button>`;
      body += checklistHTML(j, s);
    }
    if (d.photos && k !== 'accept') body += `<p class="k k--gap">${t('photos')}</p>` + photoGrid(j, (p) => p.stage === s.stage && p.kind === d.photoKind, d.photos, d.labels.map(tr), { job: j.id, stage: s.stage, kind: d.photoKind });
    // бригадир: пропустить / открыть снова
    if (isLead() && s.status !== 'done') body += `<button class="link link--muted" data-act="stage-skip">${ic('skip', 'i14')} ${t('stage_skip')}</button>`;
    if (isLead() && isClosed(s)) body += `<button class="link link--muted" data-act="stage-reopen">${ic('undo', 'i14')} ${t('stage_reopen')}</button>`;
    let dock;
    if (s.status === 'done') dock = `<button class="btn btn--ghost btn--block" data-act="back">${t('stage_done_at', { t: hm(s.ended_at) })}</button>`;
    else if (s.status === 'skipped') dock = `<button class="btn btn--ghost btn--block" data-act="back">${t('skipped')}</button>`;
    else if (s.status === 'todo' && cur && cur.stage !== s.stage) dock = `<p class="dock__hint">${t('stage_not_cur', { n: j.stages.indexOf(cur) + 1 })}</p><button class="btn btn--dark btn--block" data-act="stage-start">${t('stage_start')}</button>`;
    else {
      const miss = stageReady(j, s);
      const soft = !miss.length || ((k === 'load' || k === 'unload') && isLead() && miss.length === 1);
      dock = `${miss.length ? `<p class="dock__hint">${t('to_continue')}: ${esc(miss.join(', '))}</p>` : ''}
        <button class="btn btn--tape btn--block${miss.length ? ' is-off' : ''}" data-act="stage-cta"${miss.length ? ' aria-disabled="true"' : ''}>${esc(tr(d.cta))}</button>
        ${miss.length && soft ? `<button class="link link--c" data-act="stage-force">${t('continue_anyway')}</button>` : ''}`;
    }
    return `${bar(t('step_n', { n: idx }), `${esc(j.id)} · ${esc(j.client?.name || '')}`)}<main class="view"><div class="pad pad--dock">${body}</div></main><div class="dock">${dock}</div>`;
  }

  /* ---------- приёмка (шаг 9) ---------- */
  function vHandover(j, s) {
    const d = stageDef(9), idx = j.stages.indexOf(s) + 1, h = hs(j.id);
    const bx = boxesOf(j), u = bx.filter((b) => UNLOADED.includes(b.status)).length;
    const it = j.items || [], itOk = it.filter((x) => x.step >= x.stepNames.length).length;
    const ex = (j.changes || []).filter((c) => !Number(c.included) && ['approved', 'done'].includes(c.status));
    const line = (okay, text) => `<div class="okline${okay ? '' : ' warn'}"><i>${okay ? ic('check') : ic('warn')}</i><span>${text}</span></div>`;
    const need = d.photos || 0;
    const have = photosOf(j, (p) => p.kind === 'after' && (p.stage === 9 || p.stage === 8)).length;
    const lead = isLead();
    const signed = s.status === 'done';
    const amount = h.amount !== '' ? h.amount : (j.due / 100).toFixed(2).replace(/\.00$/, '').replace('.', L === 'en' ? '.' : ',');
    let body = `<p class="k">${t('step_of', { n: idx, of: j.stages.length })}</p><h1 class="h">${esc(tr(d.t))}</h1>
      <div class="card">${line(!bx.length || u >= bx.length, bx.length ? t('hand_boxes', { n: u, of: bx.length }) : t('hand_no_boxes'))}
        ${it.length ? line(itOk >= it.length, t('hand_items', { n: itOk, of: it.length })) : ''}
        ${line(true, ex.length ? t('hand_extras', { n: ex.length }) : t('hand_no_extras'))}
        ${lead && canMat(j) && !signed ? line(!!matState(j.id), matState(j.id) ? t('hand_mat_ok') : t('hand_mat_no')) + (matState(j.id) ? '' : `<button class="link" data-act="go" data-v="materials">${t('mat_enter')}</button>`) : ''}</div>
      <p class="k k--gap">${t('after_photos')}</p>${photoGrid(j, (p) => p.kind === 'after' && (p.stage === 9 || p.stage === 8), need, d.labels.map(tr), { job: j.id, stage: 9, kind: 'after' })}`;
    if (signed) {
      body += `<div class="approved">${ic('check')}<div><b>${t('hand_signed')}</b><small>${t('done_at', { t: hm(s.ended_at) })}${j.rating ? ` · ${t('rating')}: ${j.rating}/5` : ''}</small></div><span></span></div>`;
    } else {
      body += `<p class="k k--gap">${t('client_notes')}</p><textarea class="ta" data-el="hand-note" placeholder="${esc(t('client_notes_ph'))}">${esc(h.note)}</textarea>
        <p class="k">${t('rating')}</p><div class="stars" role="group" aria-label="${t('rating')}">${[1, 2, 3, 4, 5].map((n) => `<button class="${h.rating >= n ? 'on' : ''}" data-act="rate" data-v="${n}" aria-label="${n}/5" aria-pressed="${h.rating >= n}">${ic('star')}</button>`).join('')}</div>`;
      if (lead) {
        body += `<div class="card sum"><p><span>${t('price_offer')}</span><b>${zl(j.price)}</b></p>${Number(j.extras_total) ? `<p><span>${t('extras_agreed')}</span><b>+${zl(j.extras_total)}</b></p>` : ''}
          ${Number(j.paid) ? `<p><span>${t('paid')}</span><b>−${zl(j.paid)}</b></p>` : ''}<p class="tot"><span>${t('due')}</span><b>${zl(j.due)}</b></p></div>`;
        if (j.due > 0) {
          body += `<p class="k">${t('pay_terminal')}</p><div class="pay">${meta().pay_methods.map((pm) => `<button data-act="pay" data-v="${pm.id}" aria-pressed="${h.method === pm.id}">${esc(tr(pm.t))}</button>`).join('')}</div>
            <label class="fld"><span>${t('pay_amount')}</span><span class="fld__in"><input type="text" inputmode="decimal" data-el="hand-amount" value="${esc(amount)}"><em>zł</em></span></label>`;
        } else body += `<div class="approved">${ic('check')}<div><b>${t('nothing_due')}</b><small>${t('nothing_due_sub')}</small></div><span></span></div>`;
      } else body += `<div class="note note--info"><b>${t('hand_lead_t')}</b>${t('hand_lead')}</div>`;
    }
    let dock = '';
    if (signed) {
      const nx = nextStage(j, 9);
      dock = nx ? `<button class="btn btn--tape btn--block" data-act="stage" data-v="${nx.stage}">${t('step_n', { n: j.stages.indexOf(nx) + 1 })}: ${esc(tr(stageDef(nx.stage).t))}${ic('chev')}</button>` : `<button class="btn btn--ghost btn--block" data-act="back">${t('back')}</button>`;
    } else if (lead) {
      const miss = [];
      if (have < need) miss.push(t('need_photos', { n: need - have }));
      if (j.due > 0 && !h.method) miss.push(t('need_method'));
      dock = `${miss.length ? `<p class="dock__hint">${t('to_continue')}: ${esc(miss.join(', '))}</p>` : ''}<button class="btn btn--tape btn--block${miss.length ? ' is-off' : ''}" data-act="hand-sign"${miss.length ? ' aria-disabled="true"' : ''}>${ic('pen')}${t('client_signs')}</button>`;
    }
    return `${bar(t('step_n', { n: idx }), `${esc(j.id)} · ${esc(j.client?.name || '')}`)}<main class="view"><div class="pad pad--dock">${body}</div></main>${dock ? `<div class="dock">${dock}</div>` : ''}`;
  }
  const amountGr = (v) => { const n = parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };

  /* ---------- вещи ---------- */
  function vItems(r) {
    const j = D.jobView(r.id);
    if (!j) return vLoadingJob(r.id);
    const list = j.items || [];
    return `${bar(t('items_t'), esc(j.id))}<main class="view"><div class="pad"><h1 class="h">${t('items_t')}</h1><p class="muted lead">${t('items_sub')}</p>
      ${list.length ? list.map((x) => {
        const last = x.step >= x.stepNames.length;
        const dmg = (j.incidents || []).some((i) => i.item_id === x.id);
        return `<button class="item" data-act="item" data-v="${esc(x.id)}"><img src="${img3d(x.icon)}" alt="" width="56" height="56"><span><span class="item__t">${esc(x.name)}${Number(x.qty) > 1 ? ` × ${x.qty}` : ''}</span>
          <span class="item__s">${esc(x.spec || '')}${dmg ? ` · <b class="warn-t">${t('damage_mark')}</b>` : ''}</span></span>
          <span class="badge ${last ? 'badge--ok' : x.step ? 'badge--tape' : ''}">${esc(x.step ? x.stepNames[x.step - 1] : t('item_listed'))}</span></button>`;
      }).join('') : `<div class="empty"><p>${t('no_items')}</p></div>`}</div></main>`;
  }
  function itemSheet(id) {
    const j = D.jobView(curJobId());
    const x = j && (j.items || []).find((i) => i.id === id);
    if (!x) return;
    const st = curStage(j);
    sheet(`<div class="row"><img src="${img3d(x.icon)}" alt="" width="64" height="64" class="sheet__img"><div><p class="sheet__t">${esc(x.name)}${Number(x.qty) > 1 ? ` × ${x.qty}` : ''}</p><span class="muted small">${esc(x.spec || '')}</span></div></div>
      <div class="ladder">${x.stepNames.map((n, i) => `<button class="${i < x.step ? 'is-done' : ''}${i === x.step ? ' is-next' : ''}" data-act="item-st" data-v="${esc(id)}" data-i="${i}"><i>${i < x.step ? ic('check') : i + 1}</i>${esc(n)}</button>`).join('')}</div>
      <p class="k">${t('photos')}</p>${photoGrid(j, (p) => p.item_id === id && p.kind === 'item', 0, [], { job: j.id, stage: st ? st.stage : '', kind: 'item', item: id }, 4)}
      ${(j.incidents || []).filter((i) => i.item_id === id).map((i) => `<div class="approved approved--red">${ic('warn')}<div><b>${esc(incName(i.kind))} · ${hm(i.reported_at)}</b><small>${esc(i.text || '')}</small></div><span></span></div>`).join('')}
      <div class="grid2"><button class="btn btn--red" data-act="incident" data-v="${esc(id)}">${ic('warn')}${t('damage')}</button><button class="btn btn--dark" data-act="sheet-close">${t('ready')}</button></div>`, 'sheet--item');
    ov.querySelector('.sheet').dataset.item = id;
  }
  const incName = (k) => tr(meta().incidents.find((i) => i.id === k)?.t) || k;

  /* ---------- доп. работы ---------- */
  function vExtra(r) {
    const j = D.jobView(r.id);
    if (!j) return vLoadingJob(r.id);
    if (!D.meta()) return vNoMeta();
    const x = xs(j.id);
    const extras = (j.changes || []).filter((c) => !Number(c.included));
    const waiting = extras.filter((c) => c.status === 'proposed');
    const other = extras.filter((c) => c.status !== 'proposed');
    const cat = meta().extras;
    const sum = cat.reduce((a, e) => a + (x.sel[e.id] || 0) * e.price, 0) + x.custom.reduce((a, c) => a + c.price, 0);
    const n = Object.values(x.sel).reduce((a, q) => a + q, 0) + x.custom.length;
    return `${bar(t('extra_t'), esc(j.id))}<main class="view"><div class="pad pad--dock"><h1 class="h">${t('extra_h')}</h1><p class="muted lead">${t('extra_sub')}</p>
      ${waiting.length ? `<div class="card card--amber"><p class="k">${t('wait_sign')}</p>${waiting.map((c) => `<div class="chrow"><span><b>${esc(c.title)}${Number(c.qty) > 1 ? ` × ${c.qty}` : ''}</b><small>${zl(Number(c.price) * Number(c.qty))}</small></span>
        <button class="btn btn--dark btn--sm" data-act="ch-sign" data-v="${esc(c.id)}">${ic('pen')}${t('sign')}</button></div>`).join('')}</div>` : ''}
      ${other.map((c) => `<div class="approved${c.status === 'rejected' ? ' approved--off' : ''}">${c.status === 'rejected' ? ic('x') : ic('check')}<div><b>${esc(c.title)}${Number(c.qty) > 1 ? ` × ${c.qty}` : ''}</b>
        <small>${c.status === 'rejected' ? t('ch_declined') : `${t('ch_signed')}${c.approved_at ? ` · ${hm(c.approved_at)}` : ''}`}</small></div>
        ${c.status === 'approved' ? `<button class="btn btn--ghost btn--sm" data-act="ch-done" data-v="${esc(c.id)}">${t('mark_done')}</button>` : c.status === 'done' ? `<span class="badge badge--ok">${t('done')}</span>` : '<span></span>'}</div>`).join('')}
      <p class="k k--gap">${t('catalog')}</p>
      ${cat.map((e) => { const q = x.sel[e.id] || 0; return `<div class="xitem${q ? ' on' : ''}"><img src="${img3d(e.icon)}" alt="" width="48" height="48"><span><b>${esc(tr(e.name))}</b><small>${zl(e.price)}${e.unit ? ` ${esc(tr(e.unit))}` : ''}</small></span>
        <span class="qty">${q ? `<button class="ib ib--l" data-act="x-dec" data-v="${e.id}" aria-label="${t('less')}">${ic('minus')}</button><b>${q}</b>` : ''}<button class="ib ib--d" data-act="x-inc" data-v="${e.id}" aria-label="${t('add')}">${ic('plus')}</button></span></div>`; }).join('')}
      <p class="k k--gap">${t('custom_work')}</p>
      <div class="card"><label class="fld"><span>${t('custom_title')}</span><input type="text" data-el="x-title" value="${esc(x.title)}" maxlength="120" placeholder="${esc(t('custom_title_ph'))}"></label>
        <label class="fld"><span>${t('custom_price')}</span><span class="fld__in"><input type="text" inputmode="decimal" data-el="x-price" value="${esc(x.price)}" placeholder="0"><em>zł</em></span></label>
        <button class="btn btn--ghost btn--block" data-act="x-custom">${ic('plus')}${t('add')}</button>
        ${x.custom.map((c, i) => `<div class="chrow"><span><b>${esc(c.title)}</b><small>${zl(c.price)}</small></span><button class="ib ib--l" data-act="x-custom-del" data-v="${i}" aria-label="${t('remove')}">${ic('x')}</button></div>`).join('')}</div>
      </div></main>
      <div class="dock">${n ? '' : `<p class="dock__hint">${t('extra_pick')}</p>`}<button class="btn btn--tape btn--block${n ? '' : ' is-off'}" data-act="x-sign"${n ? '' : ' aria-disabled="true"'}>${ic('pen')}${t('client_signs')}${n ? ` · +${zl(sum)}` : ''}</button></div>`;
  }

  /* ---------- подпись клиента (лист) ---------- */
  function signSheet(o) {
    // o: { kind: 'extra'|'change'|'hand', job, lines:[{title, sum}], total, name }
    U.sign = { ...o, data: false };
    const s = sheet(`<p class="sheet__t">${o.kind === 'hand' ? t('hand_sign_t') : t('extra_sign_t')}</p>
      <p class="muted small">${o.kind === 'hand' ? t('hand_sign_sub') : t('extra_sign_sub')}</p>
      ${o.lines.length ? `<div class="card sum">${o.lines.map((l) => `<p><span>${esc(l.title)}</span><b>${l.sum == null ? '' : `+${zl(l.sum)}`}</b></p>`).join('')}
        ${o.total != null ? `<p class="tot"><span>${o.kind === 'hand' ? t('pay_now') : t('total')}</span><b>${zl(o.total)}</b></p>` : ''}</div>` : ''}
      <label class="fld"><span>${t('client_name')}</span><input type="text" data-el="sg-name" value="${esc(o.name || '')}" maxlength="80" autocomplete="off"></label>
      <div class="sig" data-sig><canvas aria-label="${t('sig_field')}"></canvas><button class="sig__clr" type="button" data-act="sg-clear">${t('clear')}</button><span class="sig__ph">${t('sig_ph')}</span></div>
      ${o.kind === 'hand'
        ? `<button class="btn btn--tape btn--block is-off" data-act="sg-yes" aria-disabled="true">${t('hand_confirm')}</button>`
        : `<div class="grid2"><button class="btn btn--ghost" data-act="sg-no">${t('client_declines')}</button><button class="btn btn--tape is-off" data-act="sg-yes" aria-disabled="true">${t('client_agrees')}</button></div>`}`, 'sheet--sign');
    sigPad(s.querySelector('[data-sig]'));
  }
  function sigPad(box) {
    const cv = box.querySelector('canvas'), dpr = Math.min(2, devicePixelRatio || 1), ph = box.querySelector('.sig__ph');
    const rc = box.getBoundingClientRect();
    cv.width = Math.round(rc.width * dpr); cv.height = Math.round(rc.height * dpr);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr); g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#10161D';
    let down = false, lx = 0, ly = 0, len = 0;
    const mark = (on) => {
      box.classList.toggle('signed', on); ph.textContent = on ? t('sig_ok') : t('sig_ph');
      if (U.sign) U.sign.data = on;
      const y = ov.querySelector('[data-act="sg-yes"]');
      if (y) { y.classList.toggle('is-off', !on); y.toggleAttribute('aria-disabled', !on); }
    };
    const pt = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.addEventListener('pointerdown', (e) => { down = true; [lx, ly] = pt(e); cv.setPointerCapture?.(e.pointerId); g.beginPath(); g.arc(lx, ly, 1.2, 0, 7); g.fillStyle = '#10161D'; g.fill(); });
    cv.addEventListener('pointermove', (e) => {
      if (!down) return;
      const [x, y] = pt(e);
      g.beginPath(); g.moveTo(lx, ly); g.lineTo(x, y); g.stroke();
      len += Math.hypot(x - lx, y - ly); lx = x; ly = y;
      if (len > 60 && !box.classList.contains('signed')) mark(true);
    });
    const up = () => { down = false; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    box._clear = () => { g.clearRect(0, 0, cv.width, cv.height); len = 0; mark(false); };
  }
  async function sigPhoto(job, stage) {
    const cv = ov.querySelector('[data-sig] canvas');
    const blobs = await D.fromCanvas(cv);
    return D.addPhoto({ job, stage, kind: 'signature' }, blobs);
  }

  /* ---------- происшествие ---------- */
  function incidentSheet(itemId) {
    const j = D.jobView(curJobId());
    if (!j) return;
    U.inc = U.inc && U.inc.item === (itemId || '') ? U.inc : { kind: itemId ? 'damage' : '', sev: 2, text: '', item: itemId || '', ph: null };
    const c = U.inc;
    const items = j.items || [];
    sheet(`<p class="sheet__t">${t('incident_t')}</p><p class="muted small">${t('incident_sub')}</p>
      <div class="chips chips--pick" role="group" aria-label="${t('incident_kind')}">${meta().incidents.map((i) => `<button class="pick" data-act="in-kind" data-v="${i.id}" aria-pressed="${c.kind === i.id}">${esc(tr(i.t))}</button>`).join('')}</div>
      <div class="seg seg--l" role="group" aria-label="${t('severity')}">${[1, 2, 3].map((n) => `<button data-act="in-sev" data-v="${n}" aria-pressed="${c.sev === n}">${t(`sev_${n}`)}</button>`).join('')}</div>
      ${items.length ? `<label class="fld"><span>${t('incident_item')}</span><select data-el="in-item"><option value="">—</option>${items.map((x) => `<option value="${esc(x.id)}"${c.item === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
      <textarea class="ta" data-el="in-text" placeholder="${esc(t('incident_ph'))}">${esc(c.text)}</textarea>
      <div class="photos">${c.ph ? `<div class="ph ph--fill"><img src="${c.ph.url}" alt=""><button class="ph__x" data-act="in-ph-del" aria-label="${t('photo_del')}">×</button></div>` : `<label class="ph">${ic('cam')}<span>${t('photo_opt')}</span><input type="file" accept="image/*" capture="environment" data-inph></label>`}</div>
      <button class="btn btn--dark btn--block${c.kind && (c.text.trim() || c.ph) ? '' : ' is-off'}" data-act="in-send">${t('incident_send')}</button>`, 'sheet--inc');
  }

  /* ═══════ этап 2: проверка буса, материалы, наличные, выходные ═══════ */
  const num = (n) => new Intl.NumberFormat('ru-RU').format(Number(n) || 0).replace(/[\u00A0\u202F]/g, ' ');
  const dt = (at) => new Intl.DateTimeFormat(LOC[L], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(at));
  // проверку буса делает водитель или бригадир (по должности или по роли в сегодняшнем заказе)
  const canVan = () => ['driver', 'lead', ...OFFICE].includes(me().role) || (D.list()?.jobs || []).some((j) => j.date === today() && ['driver', 'lead'].includes(j.my_role));
  const kitData = () => D.res('kit').data || null;
  const kitList = () => kitData()?.kit || meta().van_kit || [];
  function vanList() {
    const k = kitData();
    if (k?.vans?.length) return k.vans;
    const seen = new Map();   // без сети и без кэша — хотя бы бус из своих заказов
    for (const j of D.list()?.jobs || []) if (j.my_van_id && !seen.has(j.my_van_id)) seen.set(j.my_van_id, { id: j.my_van_id, name: '', plate: j.my_plate || '', odometer: null });
    return [...seen.values()];
  }
  const myVan = () => kitData()?.my_van || (D.list()?.jobs || []).find((j) => j.date === today() && j.my_van_id)?.my_van_id || (vanList().length === 1 ? vanList()[0].id : '');
  /** проверка буса за этот рабочий день: из очереди телефона, с сервера или из памяти телефона */
  function vanChecked() {
    const live = (at) => Date.now() - Date.parse(at) < 16 * 3.6e6;
    const q = D.queued('van_check').pop();
    if (q) return { at: q.at, van: q.p.van, missing: q.p.missing || [], ok: q.p.ok || [], odo: q.p.odo || null, fuel: q.p.fuel ?? null, note: q.p.note || '' };
    const c = kitData()?.last_check;
    if (c && live(c.at)) return { at: c.at, van: c.van_id, missing: c.missing || [], ok: c.ok || [], odo: c.odo || null, fuel: c.fuel ?? null, note: c.note || '' };
    const l = lsJ(`mos-app-van:${me().id}`);
    return l && live(l.at) ? l : null;
  }
  function vanDraft() {
    if (!U.van) {
      const c = vanChecked();
      U.van = lsJ('mos-app-van-d') || (c ? { van: c.van, odo: c.odo ? String(c.odo) : '', fuel: c.fuel, ok: [...c.ok], note: c.note || '' } : { van: '', odo: '', fuel: null, ok: [], note: '' });
    }
    if (!U.van.van) U.van.van = myVan() || '';
    return U.van;
  }
  const saveVan = () => lsJ('mos-app-van-d', U.van);
  const vanBox = () => {
    if (!canVan()) return '';
    const c = vanChecked();
    return c ? `<button class="vanbox vanbox--ok" data-act="go-van"><span><b>${t('van_done_at', { t: hm(c.at) })}</b>${c.missing.length ? t('van_done_miss', { n: c.missing.length }) : t('van_done_ok')}</span>${ic('chev', 'i18')}</button>`
      : `<div class="vanbox"><span><b>${t('van_todo')}</b></span><button class="btn btn--tape btn--sm" data-act="go-van">${t('van_todo_btn')}</button></div>`;
  };
  function vVan() {
    const kr = need('kit', 5 * 60e3), d = vanDraft(), kit = kitList(), vans = vanList(), done = vanChecked();
    const van = vans.find((v) => v.id === d.van);
    if (!kit.length || !vans.length) {   // первый запуск без сети: нет ни списка снаряжения, ни бусов
      return `${bar(t('van_t'))}<main class="view"><div class="pad">${kr.loading || (!kr.error && !kr.t) ? skel(5, 'sks--rows') : kr.error && kr.error !== 'offline' ? errBox('kit')
        : `<div class="empty">${ic('warn', 'empty__ic')}<p>${t('van_no_vans')}</p><button class="btn btn--ghost" data-act="retry" data-v="kit">${ic('sync')}${t('retry')}</button></div>`}</div></main>`;
    }
    const miss = kit.filter((x) => !d.ok.includes(x.i)).length, none = miss === kit.length;
    const low = d.odo && van?.odometer && Number(d.odo) < Number(van.odometer);
    const hint = !van ? t('van_pick_need') : none ? t('van_need_kit') : miss ? t('van_missing_hint', { n: miss }) : '';
    const off = !van || none;
    return `${bar(t('van_t'), van ? esc([van.name, van.plate].filter(Boolean).join(' · ')) : '')}
      <main class="view"><div class="pad pad--dock"><h1 class="h">${t('van_t')}</h1><p class="muted lead">${t('van_sub')}</p>
      ${done ? `<div class="note note--info">${t('van_again', { t: hm(done.at) })}</div>` : ''}
      ${vans.length > 1 || !van ? `<p class="k">${t('van_pick')}</p><div class="vans" role="group" aria-label="${t('van_pick')}">${vans.map((v) => `<button class="pick" data-act="van-pick" data-v="${esc(v.id)}" aria-pressed="${v.id === d.van}">${esc(v.plate || v.name)}${v.name && v.plate ? `<small>${esc(v.name)}</small>` : ''}</button>`).join('')}</div>` : ''}
      <div class="card"><label class="fld"><span>${t('van_odo')}</span><span class="fld__in"><input type="text" inputmode="numeric" data-el="van-odo" value="${esc(d.odo)}" maxlength="7" placeholder="${van?.odometer ? esc(String(van.odometer)) : '0'}" autocomplete="off"><em>${t('km')}</em></span></label>
        <p class="${low ? 'hint-warn' : 'muted small'}" data-el="van-odo-hint">${van?.odometer ? t(low ? 'van_odo_low' : 'van_odo_last', { n: num(van.odometer) }) : ''}</p>
        <p class="k">${t('van_fuel')}</p>
        <div class="fuel" role="group" aria-label="${t('van_fuel')}">${[0, 1, 2, 3, 4].map((n) => `<button data-act="van-fuel" data-v="${n}" aria-pressed="${d.fuel === n}"><i style="--f:${n * 25}%"></i>${t(`fuel_${n}`)}</button>`).join('')}</div></div>
      <div class="row row--sb"><p class="k">${t('van_kit')}</p><button class="btn btn--ghost btn--sm" data-act="van-all">${ic('check')}${miss ? t('van_all') : t('van_none')}</button></div>
      <div class="checks">${kit.map((x) => `<button class="check${d.ok.includes(x.i) ? ' on' : ''}" data-act="van-kit" data-v="${x.i}" aria-pressed="${d.ok.includes(x.i)}"><i>${ic('check')}</i><span>${esc(tr(x.t))}</span></button>`).join('')}</div>
      <label class="fld"><span>${t('van_note')}</span><textarea class="ta" data-el="van-note" maxlength="500" placeholder="${esc(t('van_note_ph'))}">${esc(d.note)}</textarea></label>
      </div></main>
      <div class="dock">${hint ? `<p class="dock__hint">${hint}</p>` : ''}
        <button class="btn btn--tape btn--block${off ? ' is-off' : ''}" data-act="van-send"${off ? ' aria-disabled="true"' : ''}>${miss && !none ? t('van_send_miss', { n: miss }) : ic('check') + t('van_send_ok')}</button></div>`;
  }

  // «сколько ушло материалов» — только бригадир, после выгрузки (сервер: событие materials)
  const matList = () => kitData()?.materials || [];
  const canMat = (j) => isLead() && Number(j.level) > 1;
  function matState(id) {
    const q = D.queued('materials').filter((e) => e.job === id).pop();
    if (q) { const items = (q.p.items || []).filter((x) => Number(x.qty) > 0); return { at: q.at, q: Object.fromEntries(items.map((x) => [x.item_id, x.qty])), none: !items.length }; }
    return lsJ(`mos-app-mat:${id}`);
  }
  function matDraft(j) {
    const prev = matState(j.id);
    const m = (U.mat[j.id] ||= { q: { ...(prev?.q || {}) }, first: !prev });
    if (m.first && !m.pre && matList().length) {   // подсказка: белых коробок ушло столько, сколько наклеек на заказе
      const std = matList().find((x) => x.code === 'box_std'), n = boxesOf(j).length;
      m.pre = true;
      if (std && n && m.q[std.id] == null) m.q[std.id] = n;
    }
    return m;
  }
  const matCard = (j) => {
    const s7 = stageOf(j, 7);
    if (!canMat(j) || !s7 || !isClosed(s7)) return '';
    const s = matState(j.id);
    return `<button class="card card--press" data-act="go" data-v="materials"><div class="row row--sb"><span class="k">${t('mat_t')}</span>
      <span class="badge ${s ? 'badge--ok' : 'badge--amber'}">${s ? (s.none ? t('mat_none') : t('mat_done', { t: hm(s.at) })) : t('mat_todo')}</span></div><p class="small muted">${t('mat_card_sub')}</p></button>`;
  };
  function vMaterials(r) {
    const j = D.jobView(r.id);
    if (!j) return vLoadingJob(r.id);
    if (!canMat(j)) { setTimeout(() => go('job', { id: r.id }, { replace: true, back: true })); return ''; }
    const kr = need('kit', 5 * 60e3), list = matList();
    const head = `${bar(t('mat_t'), `${esc(j.id)} · ${esc(j.client?.name || '')}`)}<main class="view"><div class="pad pad--dock"><h1 class="h">${t('mat_h')}</h1><p class="muted lead">${t('mat_sub')}</p>`;
    if (!list.length) return `${head}${kr.error ? errBox('kit', kr.error === 'offline') : skel(5, 'sks--rows')}</div></main>`;
    const m = matDraft(j), any = list.some((x) => Number(m.q[x.id]) > 0);
    return `${head}${list.map((x) => {
      const q = Number(m.q[x.id]) || 0;
      return `<div class="mrow${q ? ' on' : ''}"><span><b>${esc(tr(x.name))}</b><small>${esc(tr(x.unit))}</small></span>
        <span class="stp"><button class="ib ib--l" data-act="mat-dec" data-v="${esc(x.id)}" aria-label="${t('less')}"${q ? '' : ' disabled'}>${ic('minus')}</button>
          <input type="text" inputmode="decimal" data-el="mat-q" data-id="${esc(x.id)}" value="${q ? String(q).replace('.', L === 'en' ? '.' : ',') : ''}" placeholder="0" maxlength="6" aria-label="${esc(tr(x.name))}" autocomplete="off">
          <button class="ib ib--d" data-act="mat-inc" data-v="${esc(x.id)}" aria-label="${t('add')}">${ic('plus')}</button></span></div>`;
    }).join('')}</div></main>
      <div class="dock"><p class="dock__hint"${any ? ' hidden' : ''}>${t('mat_hint')}</p><button class="btn btn--tape btn--block${any ? '' : ' is-off'}" data-act="mat-send"${any ? '' : ' aria-disabled="true"'}>${t('mat_save')}</button>
        <button class="link link--c" data-act="mat-none">${t('mat_none')}</button></div>`;
  }

  // наличные на руках — только бригадир (оплаты cash, принятые в приложении, минус сданное менеджеру)
  function vCash() {
    if (!isLead()) { setTimeout(() => go('today', {}, { root: true, back: true })); return ''; }
    const r = need('cash', 30e3), c = r.data;
    const wait = D.queued('payment').filter((e) => e.pending && e.p.method === 'cash').reduce((a, e) => a + Number(e.p.amount || 0), 0);
    const lst = (rows) => `<div class="lst">${rows.join('')}</div>`;
    return `${bar(t('cash_t'))}<main class="view">
      <section class="hello"><p class="hello__d">${t('cash_left')}</p><div class="hello__t hello__t--n" data-cash>${c ? zl(c.left) : '—'}</div>
        ${c ? `<p class="hello__r">${t('cash_sum', { a: zl(c.taken), b: zl(c.handed) })}</p>` : ''}${wait ? `<p class="hello__warn">${ic('sync')}${t('cash_pending', { a: zl(wait) })}</p>` : ''}</section>
      <div class="pad">${resBody('cash', r, (x) => `<div class="note note--info"><b>${t('cash_how_t')}</b>${t('cash_how')}</div>
        <div class="card"><p class="k">${t('cash_in')}</p>${(x.payments || []).length ? lst(x.payments.map((p) => `<div class="lst__r"><span><b>${esc(p.client || '—')}</b><small>${esc(dt(p.paid_at))} · ${esc(p.job_id)}</small></span><span>+${zl(p.amount)}</span></div>`)) : `<p class="muted small">${t('cash_in_empty')}</p>`}</div>
        <div class="card"><p class="k">${t('cash_out')}</p>${(x.handovers || []).length ? lst(x.handovers.map((h) => `<div class="lst__r"><span><b>${esc(dt(h.at))}</b><small>${[h.by_name ? t('cash_to', { n: h.by_name }) : '', h.note || ''].filter(Boolean).map(esc).join(' · ')}</small></span><span class="minus">−${zl(h.amount)}</span></div>`)) : `<p class="muted small">${t('cash_out_empty')}</p>`}</div>`, 4)}</div></main>`;
  }

  // выходной и отпуск: свои просьбы и их статус; новая просьба — событие off_ask (уходит и без сети — из очереди)
  const dRange = (a, b) => (!b || a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);
  const dayCount = (a, b) => Math.round((Date.parse(`${b || a}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5) + 1;
  function offItems() {
    const srv = D.res('off').data?.off || [], ids = new Set(srv.map((x) => x.id));
    const local = D.queued('off_ask').filter((e) => !ids.has(e.id)).map((e) => ({ id: e.id, from_date: e.p.from, to_date: e.p.to || e.p.from, kind: e.p.kind || 'off', note: e.p.note || '', status: e.pending ? 'queue' : 'asked' }));
    return [...local.reverse(), ...srv];
  }
  function vOff() {
    const r = need('off', 30e3), list = offItems();
    const cls = { ok: 'badge--ok', no: 'badge--red', asked: 'badge--amber' };
    const row = (x) => `<div class="lst__r"><span><b>${esc(dRange(x.from_date, x.to_date))}</b><small>${t(`off_k_${['off', 'vacation', 'sick'].includes(x.kind) ? x.kind : 'off'}`)} · ${tn('days_n', dayCount(x.from_date, x.to_date))}${x.note ? ` · ${esc(x.note)}` : ''}</small></span>
      <span class="badge ${cls[x.status] || ''}">${t(`off_s_${['ok', 'no', 'asked', 'queue'].includes(x.status) ? x.status : 'asked'}`)}</span></div>`;
    const body = list.length ? `<div class="card"><div class="lst">${list.map(row).join('')}</div></div>`
      : r.data ? `<div class="empty"><img src="${img3d('calendar')}" alt="" width="96" height="96"><p><b>${t('off_empty')}</b><br>${t('off_empty_sub')}</p></div>`
        : r.error ? errBox('off', r.error === 'offline') : skel(3, 'sks--rows');
    return `${bar(t('off_t'))}<main class="view"><div class="pad pad--dock"><h1 class="h">${t('off_t')}</h1><p class="muted lead">${t('off_sub')}</p>${body}</div></main>
      <div class="dock"><button class="btn btn--tape btn--block" data-act="off-new">${ic('plus')}${t('off_new')}</button></div>`;
  }
  function offSheet() {
    const o = (U.off ||= { kind: 'off', from: addDays(today(), 1), to: addDays(today(), 1), note: '' });
    sheet(`<p class="sheet__t">${t('off_new')}</p>
      <div class="seg seg--l" role="group" aria-label="${t('off_kind')}">${['off', 'vacation', 'sick'].map((k) => `<button data-act="off-kind" data-v="${k}" aria-pressed="${o.kind === k}">${t(`off_k_${k}`)}</button>`).join('')}</div>
      <div class="grid2"><label class="fld"><span>${t('off_from')}</span><input type="date" data-el="off-from" value="${esc(o.from)}" min="${addDays(today(), -30)}"></label>
        <label class="fld"><span>${t('off_to')}</span><input type="date" data-el="off-to" value="${esc(o.to || o.from)}" min="${esc(o.from)}"></label></div>
      <label class="fld"><span>${t('off_note')}</span><input type="text" data-el="off-note" maxlength="300" value="${esc(o.note)}" placeholder="${esc(t('off_note_ph'))}" autocomplete="off"></label>
      <button class="btn btn--tape btn--block" data-act="off-send">${t('off_send')}</button>`, 'sheet--off');
  }

  /* ---------- «Мой день» ---------- */
  const monday = (ymd) => addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7));
  const wdShort = (ymd) => new Intl.DateTimeFormat(LOC[L], { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
  const place = (a) => String(a || '—').replace(/^Warszawa,\s*/i, '');
  const agenda = (rows) => `<div class="agenda">${rows.map((j) => `<button class="ag" data-act="open-job" data-v="${esc(j.id)}"><span class="ag__d">${Number(j.date.slice(8))}<small>${esc(wdShort(j.date))}</small></span>
    <span class="ag__t"><b>${esc(j.window || '—')} · ${esc(j.client || '—')}</b><small>${esc(place(j.addr_from))} → ${esc(place(j.addr_to))} · ${esc(levelName(j.level))}</small></span>${ic('chev')}</button>`).join('')}</div>`;
  function vTime() {
    const d = dayState(), td = today(), week = U.timeTab === 'week';
    const hr = need('hours'), days = hr.data?.days || [];
    const started = d.state !== 'none', live = d.state === 'running' || d.state === 'break';
    const runDate = live ? wDate(new Date(d.start)) : '';
    // «день не закрыт» — с сервера (app/hours: open), кроме дня, который идёт сейчас
    const open = days.filter((x) => x.open && x.date !== runDate).map((x) => x.date);
    if (d.stale && !open.includes(d.stale)) open.push(d.stale);
    const warnOpen = open.length ? `<p class="hello__warn" data-open-day>${ic('warn')}${t('day_stale', { d: open.map(shortDate).join(', ') })}</p>` : '';
    const seg = `<div class="seg2" role="group" aria-label="${t('my_day')}"><button data-act="time-tab" data-v="day" aria-pressed="${!week}">${t('today')}</button><button data-act="time-tab" data-v="week" aria-pressed="${week}">${t('seg_week')}</button></div>`;
    const list = D.list()?.jobs || [];
    let hero, body;
    if (!week) {
      const mine = list.filter((j) => j.date === td);
      hero = `<p class="hello__d">${t('worked_today')}</p><div class="hello__t hello__t--n" data-clock>${started ? hms(d.worked()) : '0:00:00'}</div>
        <p class="hello__r">${started ? `${t('started_at', { t: hm(d.start) })}${d.breaks ? ` · ${tn('breaks_n', d.breaks)}` : ''}${d.end ? ` · ${t('ended_at', { t: hm(d.end) })}` : ''}` : t('day_not_started')}</p>${warnOpen}
        ${live ? `<div class="grid2"><button class="btn btn--ghost-d" data-act="break">${d.state === 'break' ? ic('play') + t('break_end') : ic('pause') + t('break_start')}</button><button class="btn btn--tape" data-act="day-end">${t('day_end')}</button></div>`
          : `<button class="btn btn--tape btn--block" data-act="day-start">${ic('play')}${d.state === 'ended' ? t('day_again') : t('day_start')}</button>`}
        ${started && canVan() ? vanBox() : ''}`;
      body = `<div class="row row--sb"><h2 class="h h--s">${t('today')}</h2><span class="muted small">${tn('jobs_n', mine.length)}</span></div>
        ${mine.length ? agenda(mine) : `<p class="muted small" data-empty="day">${t('no_jobs_today')}</p>`}
        <p class="muted small">${t('geo_note')}</p>`;
    } else {
      need('off', 5 * 60e3);
      const mon = monday(td), hOf = (ymd) => (ymd === runDate ? d.worked() / 3.6e6 : Number(days.find((x) => x.date === ymd)?.hours || 0));
      const wk = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
      const max = Math.max(8, ...wk.map(hOf)), total = wk.reduce((a, x) => a + hOf(x), 0);
      const month = days.filter((x) => x.date.startsWith(td.slice(0, 7))).reduce((a, x) => a + (x.date === runDate ? hOf(x.date) : Number(x.hours || 0)), 0);
      const offs = (D.res('off').data?.off || []).filter((o) => o.status === 'ok');
      const rows = wk.map((x) => {
        const h = hOf(x), o = offs.find((y) => y.from_date <= x && y.to_date >= x);
        return `<div class="wk__r${x === td ? ' is-today' : ''}${h ? '' : ' is-zero'}"><span>${esc(longDate(x))}${open.includes(x) ? ` <em class="badge badge--amber">${t('day_open_badge')}</em>` : ''}${o ? ` <em class="badge badge--tape">${t(`off_k_${['off', 'vacation', 'sick'].includes(o.kind) ? o.kind : 'off'}`)}</em>` : ''}</span>
          <b>${h ? fmtH(h) : '—'}</b>${h ? `<div class="wk__bar"><i style="width:${Math.min(100, (h / max) * 100).toFixed(1)}%"></i></div>` : ''}</div>`;
      }).join('');
      const next = list.filter((j) => j.date >= td);
      hero = `<p class="hello__d">${t('week_t')} · ${esc(dRange(mon, wk[6]))}</p><div class="hello__t hello__t--n" data-week-total>${hr.data ? fmtH(total) : '—'}</div>
        <p class="hello__r">${t('this_month')}: ${hr.data ? fmtH(month) : '—'}</p>${warnOpen}`;
      body = `${hr.data ? `<div class="card"><div class="wk">${rows}</div><p class="muted small">${t('hours_note')}</p></div>` : hr.error ? errBox('hours', hr.error === 'offline') : skel(4, 'sks--rows')}
        <div class="row row--sb"><h2 class="h h--s">${t('week_jobs')}</h2><span class="muted small">${next.length ? tn('jobs_n', next.length) : ''}</span></div>
        ${next.length ? agenda(next) : `<p class="muted small" data-empty="week">${t('week_no_jobs')}</p>`}`;
    }
    return `${bar(t('my_day'), esc(longDate(td)), false)}<main class="view"><section class="hello">${seg}${hero}</section><div class="pad">${body}</div></main>${tabs('time')}`;
  }

  /* ---------- «Ещё»: профиль, наличные, проверка буса, выходные, Telegram, стандарты, язык, выход ---------- */
  const APP_V = '2.0';
  const tgCard = (m) => (m.tg
    ? `<div class="card" data-tg="on"><div class="row"><span class="rowb__i">${ic('tg')}</span><span class="rowb__t"><b>${t('tg_on')}</b></span></div><p class="small muted">${t('tg_on_sub')}</p>
        <button class="btn btn--ghost btn--block" data-act="tg-off">${t('tg_unlink')}</button></div>`
    : `<div class="card" data-tg="off"><div class="row"><span class="rowb__i">${ic('tg')}</span><span class="rowb__t"><b>${t('tg_offer')}</b></span></div><p class="small muted">${t('tg_offer_sub')}</p>
        <button class="btn btn--dark btn--block" data-act="tg-link">${ic('tg')}${t('tg_link')}</button></div>`);
  function vMore() {
    const m = me(), st = D.status(), pub = need('pub', 10 * 60e3).data;
    if (isLead()) need('cash', 60e3);
    if (canVan()) need('kit', 10 * 60e3);
    need('off', 5 * 60e3);
    const cash = D.res('cash').data, vc = canVan() ? vanChecked() : null;
    const wait = offItems().filter((x) => x.status === 'asked' || x.status === 'queue').length;
    const row = (act, v, icon, title, sub) => `<button class="rowb" data-act="${act}"${v ? ` data-v="${v}"` : ''}><span class="rowb__i">${ic(icon)}</span><span class="rowb__t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span></span>${ic('chev')}</button>`;
    return `${bar(t('tab_more'), '', false)}<main class="view"><div class="pad">
      <div class="card who"><span class="who__i">${esc(String(m.name || '?').slice(0, 1))}</span><span><b>${esc(m.name)}</b><small>${esc(roleName(m.role))}${m.phone ? ` · ${esc(m.phone)}` : ''}</small></span></div>
      <div class="card rows">
        ${isLead() ? row('go-x', 'cash', 'cash', t('cash_t'), cash ? t('more_cash_sub', { a: zl(cash.left) }) : '') : ''}
        ${canVan() ? row('go-van', '', 'van', t('van_t'), vc ? `${t('van_done_at', { t: hm(vc.at) })} · ${vc.missing.length ? t('van_done_miss', { n: vc.missing.length }) : t('van_done_ok')}` : t('more_van_no')) : ''}
        ${row('go-x', 'off', 'cal', t('off_t'), wait ? t('more_off_wait', { n: wait }) : t('more_off_ask'))}
        ${row('go-x', 'rules', 'book', t('rules_t'), t('more_rules_sub'))}
        ${row('sync-now', '', 'sync', t('send_now'), st.pending ? t('net_waiting', { n: st.pending }) : t('sync_clean'))}
      </div>
      ${pub?.tg_bot && !U.tgGone ? tgCard(m) : ''}
      <div class="card"><p class="k">${t('language')}</p><div class="langs" role="group" aria-label="${t('language')}">${LANGS.map((l) => `<button data-act="lang" data-v="${l}" aria-pressed="${l === L}">${LNAME[l]}</button>`).join('')}</div></div>
      <button class="btn btn--ghost btn--block" data-act="logout">${ic('out')}${t('logout')}</button>
      <p class="ver">MELBUS · ${APP_V}</p></div></main>${tabs('more')}`;
  }
  function tgSheet(url, minutes) {
    sheet(`<p class="sheet__t">${t('tg_sheet_t')}</p><ol class="tgs"><li>${t('tg_step1')}</li><li>${t('tg_step2')}</li></ol><p class="muted small">${t('tg_valid', { n: minutes })}</p>
      <a class="btn btn--tape btn--block" href="${esc(url)}" target="_blank" rel="noopener" data-tg-url>${ic('tg')}${t('tg_open')}</a>
      <button class="btn btn--ghost btn--block" data-act="tg-done">${t('ready')}</button>`, 'sheet--tg');
    tgPoll();
  }
  // пока открыт лист со ссылкой (и когда человек вернулся из Telegram) — проверяем, привязался ли
  let tgT = 0, tgN = 0;
  function tgPoll(once) {
    clearTimeout(tgT);
    if (!once) tgN = 0;
    const tick = async () => {
      const m = await D.loadMe().catch(() => null);
      if (m?.tg) { if (ov.querySelector('.sheet--tg')) closeSheet(); render(false); toast(t('tg_on')); return; }
      if (!once && ov.querySelector('.sheet--tg') && ++tgN < 40) tgT = setTimeout(tick, 3000);
    };
    tgT = setTimeout(tick, once ? 0 : 3000);
  }
  /* ---------- «Стандарты MELBUS»: 12 правил (тексты в i18n.js — открываются без сети) ---------- */
  function vRules() {
    return `${bar(t('rules_t'))}<main class="view"><div class="pad"><h1 class="h">${t('rules_t')}</h1><p class="muted lead">${t('rules_sub')}</p>
      <ol class="rules">${(DICT.rules || []).map((x, i) => `<li><span>${pad2(i + 1)}</span><p>${esc(x[L] || x.pl)}</p></li>`).join('')}</ol></div></main>`;
  }
  const LNAME = { pl: 'Polski', en: 'English', ru: 'Русский', uk: 'Українська' };

  /* ---------- отрисовка ---------- */
  const VIEWS = { today: vToday, job: vJob, stage: vStage, items: vItems, extra: vExtra, time: vTime, van: vVan, materials: vMaterials, cash: vCash, off: vOff, more: vMore, rules: vRules };
  let dirty = false, softT = 0;
  function render(anim = 'fwd') {
    dirty = false;
    if (!D.me() || D.S.needLogin || U.login) {
      scr.innerHTML = vLogin();
      return;
    }
    const r = route();
    const prev = scr.querySelector('.view'), keep = anim === false && prev ? prev.scrollTop : 0;
    scr.innerHTML = (VIEWS[r.name] || vToday)(r);
    bindFiles(scr);
    updateNet();
    const view = scr.querySelector('.view');
    if (view) {
      if (anim === 'fwd' || anim === 'back') view.classList.add(anim === 'back' ? 'in-back' : 'in-fwd');
      else view.scrollTop = keep;
    }
    if (window.OS && anim !== false) {
      OS.grain('.hello, .jhead');
      OS.enter(scr, { heads: '.hello__t:not(.hello__t--n), .view h1.h', rise: '.view .card, .view .job, .view .item, .view .xitem', drums: '.timer b:not([data-jobclock]), .big, .sum .tot b' });
    }
    after(r);
  }
  // фоновые обновления (сервер прислал новое) — не мешаем вводу текста и открытым листам
  function softRender() {
    clearTimeout(softT);
    softT = setTimeout(() => {
      const a = document.activeElement;
      if ((a && scr.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || ov.querySelector('.sheet')) { dirty = true; return; }
      render(false);
      if (U.sc) scanFill();
    }, 150);
  }
  scr.addEventListener('focusout', () => { if (dirty) setTimeout(() => { if (dirty) softRender(); }, 200); });

  // шаг открыт и он текущий → «начат» (с координатами в этот момент)
  function after(r) {
    if (r.name !== 'stage') return;
    const j = D.jobView(r.id);
    const s = j && stageOf(j, r.n);
    const cur = j && curStage(j);
    if (s && s.status === 'todo' && cur && cur.stage === s.stage) startStage(j, s);
  }
  function startStage(j, s) {
    D.act('stage_start', j.id, { stage: s.stage }, { geo: true });
    setTimeout(() => render(false), 0);
  }

  function go(name, params = {}, opt = {}) {
    closeOverlays();
    U.lockT = Date.now() + 320;
    const r = { name, ...params };
    if (opt.root) U.R = name === 'today' ? [r] : [{ name: 'today' }, r];
    else if (opt.replace) U.R[U.R.length - 1] = r;
    else U.R.push(r);
    if (r.id) { U.cur = r.id; ls('mos-app-cur', r.id); D.focus(r.id); fresh(r.id); }
    render(opt.back ? 'back' : 'fwd');
  }
  // свежая карточка заказа с сервера (не чаще раза в 5 с)
  function fresh(id, force) {
    const c = D.S.jobs[id];
    if (!force && c && ((Date.now() - c.t < 5000 && c.lang === L) || !D.status().net)) return;   // без сети — то, что в телефоне
    delete U.jobErr[id];
    D.refreshJob(id).then(() => { if (!c && route().id === id) render(false); }).catch((e) => {
      if (e.status === 404 && route().id === id) { toast(t('job_gone'), 'warn'); go('today', {}, { root: true, back: true }); return; }
      if (!D.S.jobs[id]) { U.jobErr[id] = e.code === 'offline' ? 'offline' : 'error'; if (route().id === id) render(false); }
    });
  }
  function back() {
    if (closeTop()) return;
    if (U.R.length > 1) { U.R.pop(); const r = route(); if (r.id) D.focus(r.id); render('back'); } else if (route().name !== 'today') go('today', {}, { root: true, back: true });
  }
  function closeTop() {
    if (ov.querySelector('.menu')) { closeMenu(); return true; }
    if (ov.querySelector('.sheet')) { closeSheet(); return true; }
    if (U.sc) { stopScan(); render(false); return true; }
    if (ov.querySelector('.done')) { ov.querySelector('.done').remove(); go('today', {}, { root: true, back: true }); return true; }
    return false;
  }

  /* ---------- меню ---------- */
  function menuOpen() {
    closeMenu();
    const n = D.pending();
    ov.insertAdjacentHTML('beforeend', `<div class="menu-bg" data-act="menu-close"></div><div class="menu" role="menu">
      <p class="menu__h">${ic('globe', 'i16')}${t('language')}</p><div class="langs langs--m">${LANGS.map((l) => `<button data-act="lang" data-v="${l}" aria-pressed="${l === L}">${l.toUpperCase()}</button>`).join('')}</div>
      <button data-act="sync-now" role="menuitem">${ic('sync', 'i18')}<span>${t('send_now')}</span>${n ? `<b class="menu__n">${n}</b>` : ''}</button>
      <button data-act="go-x" data-v="rules" role="menuitem">${ic('book', 'i18')}<span>${t('rules_t')}</span></button>
      <button data-act="logout" role="menuitem">${ic('out', 'i18')}<span>${t('logout')}</span></button></div>`);
  }

  /* ---------- день ---------- */
  function dayStart() {
    const key = `mos-consent-${me().id}`;
    const go2 = (consent) => {
      D.act('day_start', null, consent ? { consent: true } : {}, { geo: true });
      buzz(true); render(false);
      toast(t('day_started', { t: hm(new Date()) }));
      if (canVan() && !vanChecked()) go('van');   // водитель и бригадир: сразу проверка буса (можно отложить кнопкой «назад»)
    };
    if (ls(key) || me().monitoring_ok) { go2(false); return; }
    const s = sheet(`<img src="${img3d('pin')}" alt="" width="72" height="72" class="sheet__img"><p class="sheet__t">${t('consent_t')}</p>
      <p class="consent">${t('consent_p1')}</p><p class="consent">${t('consent_p2')}</p><p class="consent muted">${t('consent_p3')}</p>
      <button class="btn btn--tape btn--block" data-act="consent-ok">${t('consent_ok')}</button>`, 'sheet--consent');
    s.querySelector('[data-act="consent-ok"]').addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() < U.lockT) return; ls(key, new Date().toISOString()); closeSheet(); go2(true); });
  }
  function dayEnd() {
    const d = dayState();
    confirmSheet(t('day_end_q', { t: hmm(d.worked ? d.worked() : 0) }), t('day_end'), () => {
      D.act('day_end', null, {}, { geo: true });
      buzz(true);
      doneScreen('day');
    }, true);
  }

  /* ---------- экран «готово» ---------- */
  function doneScreen(kind, jobId) {
    stopScan(); closeSheet();
    let html;
    if (kind === 'job') {
      const j = D.jobView(jobId);
      const st = (j?.stages || []).map((s) => s.started_at).filter(Boolean).sort()[0];
      const ms = st ? Date.now() - Date.parse(st) : 0;
      html = `<div class="done" role="dialog"><div class="done__tape"><span>MELBUS · ${esc(t('done_tape'))} · MELBUS · ${esc(t('done_tape'))} · MELBUS · ${esc(t('done_tape'))}</span></div>
        <h2 class="done__t">${t('job_closed')}</h2><p class="done__p">${esc(j?.client?.name || '')}${j?.to?.address ? ` · ${esc(j.to.address)}` : ''}</p>
        <div class="stats"><div><b>${hmm(ms)}</b><span>${t('t_on_job')}${j?.plan_hours ? ` · ${t('plan')} ${fmtH(j.plan_hours)}` : ''}</span></div><div><b>${boxesOf(j || {}).length}</b><span>${t('boxes_qr')}</span></div>
          <div><b>${(j?.photos || []).length}</b><span>${t('photos_l')}</span></div><div><b>${j?.rating ? `${j.rating}/5` : '—'}</b><span>${t('rating')}</span></div></div>
        <button class="btn btn--tape btn--block" data-act="done-close">${t('to_today')}</button></div>`;
    } else {
      const d = dayState();
      html = `<div class="done" role="dialog"><div class="done__tape"><span>MELBUS · ${esc(t('day_tape'))} · MELBUS · ${esc(t('day_tape'))} · MELBUS · ${esc(t('day_tape'))}</span></div>
        <h2 class="done__t">${t('thanks')},<br>${esc(firstName(me().name))}</h2><p class="done__p">${d.start ? `${t('started_at', { t: hm(d.start) })} · ${t('ended_at', { t: hm(d.end || Date.now()) })}` : ''}<br>${t('day_sent')}</p>
        <div class="stats"><div><b>${hmm(d.worked ? d.worked() : 0)}</b><span>${t('worked')}</span></div><div><b>${d.breaks || 0}</b><span>${t('breaks_l')}</span></div></div>
        <button class="btn btn--tape btn--block" data-act="done-close">${t('ready')}</button></div>`;
    }
    ov.insertAdjacentHTML('beforeend', html);
    buzz(true);
    if (window.OS) { OS.grain('.done'); OS.enter(ov.querySelector('.done'), { heads: '.done__t', drums: '.stats b' }); }
  }

  /* ---------- сканер коробок ---------- */
  const CODE_RE = /^MB-[A-HJ-NP-Z2-9]{5}$/;
  function parseCode(raw) {
    const s = String(raw || '').trim().toUpperCase();
    const m = s.match(/\/B\/(MB-[A-HJ-NP-Z2-9]{5})(?![A-Z0-9])/) || s.match(/(?:^|[^A-Z0-9])(MB-[A-HJ-NP-Z2-9]{5})(?![A-Z0-9])/);
    if (m) return m[1];
    let x = s.replace(/[^A-Z0-9]/g, '');
    if (x.length === 7 && x.startsWith('MB')) x = x.slice(2);
    return x.length === 5 && CODE_RE.test(`MB-${x}`) ? `MB-${x}` : null;
  }
  let cam = null;
  function openScan(mode) {
    const id = curJobId();
    if (!id || !D.jobView(id)) { toast(t('no_job_scan'), 'warn'); return; }
    if (!D.meta()) { toast(t('no_data_offline'), 'warn'); return; }
    stopScan(); closeMenu();
    U.sc = { job: id, mode: mode || scanModeFor(D.jobView(id)), room: ls('mos-app-room') || 'kitchen', last: '', lastT: 0, hit: null };
    const j = D.jobView(id);
    ov.insertAdjacentHTML('beforeend', `<div class="scan" data-scan role="dialog" aria-label="${t('scanner')}">
      <div class="scan__top"><button class="ib" data-act="sc-close" aria-label="${t('close')}">${ic('x')}</button><div class="bar__t">${t('scanner')}<small>${esc(j.id)} · ${esc(j.client?.name || '')}</small></div></div>
      <div class="seg" role="group" aria-label="${t('mode')}" data-sc-seg></div><div data-sc-rooms></div>
      <div class="cam" data-cam><video playsinline muted autoplay></video><div class="cam__frame"><b></b><b></b><b></b><b></b><span class="cam__line"></span></div><p class="cam__msg" data-cam-msg>${t('cam_on')}</p></div>
      <form class="code" data-form="code" autocomplete="off"><span>MB-</span><input data-el="code" maxlength="8" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="7F3K2" aria-label="${t('code_manual')}"><button class="btn btn--tape btn--sm" type="submit">${t('ok')}</button></form>
      <div class="scan__bot" data-sc-bot></div></div>`);
    scanFill();
    startCam();
  }
  function scanFill() {
    const sc = U.sc, el = ov.querySelector('[data-scan]');
    if (!sc || !el) return;
    const j = D.jobView(sc.job);
    if (!j) return;
    const bx = boxesOf(j);
    el.querySelector('[data-sc-seg]').innerHTML = ['pack', 'load', 'unload'].map((m) => `<button data-act="sc-mode" data-v="${m}" aria-pressed="${sc.mode === m}">${t(`mode_${m}`)}</button>`).join('');
    el.querySelector('[data-sc-rooms]').innerHTML = sc.mode === 'pack'
      ? `<div class="rooms">${meta().rooms.map((r) => `<button class="room" style="--c:${r.c}" data-act="sc-room" data-v="${r.id}" aria-pressed="${sc.room === r.id}"><i></i>${esc(tr(r.n))}</button>`).join('')}</div>` : '';
    let h = '';
    if (sc.mode === 'pack') {
      const by = meta().rooms.map((r) => [r, bx.filter((b) => b.room === r.id).length]).filter(([, c]) => c);
      h = `<div class="meter"><div class="meter__n">${bx.length} <small>${t('boxes_packed', { n: bx.length })}</small></div>
        ${by.length ? `<div class="miss">${by.map(([r, c]) => `<span style="--c:${r.c}"><i></i>${esc(tr(r.n))} ${c}</span>`).join('')}</div>` : `<p class="scan__hint">${t('pack_scan_hint')}</p>`}</div>`;
    } else {
      const okSet = sc.mode === 'load' ? LOADED : UNLOADED;
      const n = bx.filter((b) => okSet.includes(b.status)).length, miss = bx.filter((b) => !okSet.includes(b.status));
      h = `<div class="meter"><div class="meter__n">${n}<small> ${t('of')} ${bx.length} · ${sc.mode === 'load' ? t('in_van') : t('in_place')}</small></div>
        <div class="meter__bar"><i style="width:${bx.length ? (n / bx.length) * 100 : 0}%"></i></div>
        ${sc.mode === 'unload' && bx.some((b) => ['placed', 'unpacked'].includes(b.status)) ? `<p class="scan__hint">${t('in_rooms')}: ${bx.filter((b) => ['placed', 'unpacked'].includes(b.status)).length}</p>` : ''}
        ${miss.length && sc.mode === 'load' ? `<div class="miss">${miss.slice(0, 5).map((b) => `<span style="--c:${roomOf(b.room).c}"><i></i>${esc(boxLabel(b))}</span>`).join('')}${miss.length > 5 ? `<span>+${miss.length - 5}</span>` : ''}</div>` : ''}</div>`;
      if (sc.mode === 'unload' && sc.hit) {
        const b = bx.find((x) => x.code === sc.hit) || { code: sc.hit };
        const r = roomOf(b.room);
        h = `<div class="roomcard" style="--c:${r.c};color:${darkText(r.c) ? '#10161D' : '#fff'}"><small>${t('carry_to')}</small><b>${b.room ? esc(tr(r.n)) : esc(b.code)}</b>
          <span>${b.num ? `№ ${pad2(b.num)} · ` : ''}${esc(b.code)}${b.contents ? ` · ${esc(b.contents)}` : ''}${b.fragile ? ` · ${t('fragile')}` : ''}${b.first_night ? ` · ${t('first_night')}` : ''}</span></div>` + h;
      }
    }
    el.querySelector('[data-sc-bot]').innerHTML = `${h}<button class="btn btn--tape btn--block" data-act="sc-close">${t('ready')}</button>`;
  }
  function stopScan() {
    if (cam) { cam.alive = false; cam.stream?.getTracks().forEach((x) => x.stop()); cam = null; }
    ov.querySelector('[data-scan]')?.remove();
    U.sc = null;
  }
  const camMsg = (text) => { const m = ov.querySelector('[data-cam-msg]'); if (m) m.textContent = text; };
  async function startCam() {
    if (!ov.querySelector('[data-scan]')) return;
    if (!navigator.mediaDevices?.getUserMedia) { camMsg(t('cam_none')); return; }
    const c = { alive: true, stream: null, det: null };
    cam = c;
    try {
      c.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      if (!c.alive) { c.stream.getTracks().forEach((x) => x.stop()); return; }
      const v = ov.querySelector('[data-scan] video');
      v.srcObject = c.stream;
      await v.play().catch(() => null);
      camMsg(t('cam_aim'));
      if ('BarcodeDetector' in window) {
        try { const f = await window.BarcodeDetector.getSupportedFormats?.(); if (!f || f.includes('qr_code')) c.det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { c.det = null; }
      }
      if (!c.det) await loadJsQR();
      const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
      const loop = async () => {
        if (!c.alive) return;
        const vid = ov.querySelector('[data-scan] video');
        if (vid && vid.readyState >= 2 && !ov.querySelector('.sheet')) {
          let val = '';
          try {
            if (c.det) { const r = await c.det.detect(vid); if (r[0]) val = r[0].rawValue; }
            else if (window.jsQR) {
              const w = 480, h = Math.round((vid.videoHeight / vid.videoWidth) * w) || 480;
              cv.width = w; cv.height = h; g.drawImage(vid, 0, 0, w, h);
              const r = window.jsQR(g.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
              if (r) val = r.data;
            }
          } catch (e) { /* кадр не распознан */ }
          if (val && U.sc && (val !== U.sc.last || Date.now() - U.sc.lastT > 2500)) { U.sc.last = val; U.sc.lastT = Date.now(); onScan(val); }
        }
        setTimeout(loop, 180);
      };
      loop();
    } catch (e) { camMsg(t('cam_denied')); }
  }
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((res) => { const s = document.createElement('script'); s.src = '/os/jsqr.js'; s.onload = res; s.onerror = res; document.head.append(s); });
  }
  function flash() { const c = ov.querySelector('[data-cam]'); if (!c) return; c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); }
  function onScan(raw, manual) {
    const sc = U.sc;
    if (!sc) return;
    const code = parseCode(raw);
    if (!code) { buzz(false); toast(t('not_our_qr'), 'warn'); return; }
    const j = D.jobView(sc.job);
    flash();
    const b = (j.boxes || []).find((x) => x.code === code && x.status && x.status !== 'free');
    if (sc.mode === 'pack') {
      buzz(true);
      U.bx = b
        ? { code, room: b.room || sc.room, note: b.contents || '', fragile: !!Number(b.fragile), first: !!Number(b.first_night), ph: [], edit: true }
        : { code, room: sc.room, note: '', fragile: false, first: false, ph: [], edit: false };
      if (b) toast(t('box_already', { box: boxLabel(b) }));
      boxSheet();
      return;
    }
    if (sc.mode === 'load') {
      if (b && LOADED.includes(b.status)) { buzz(false); toast(t('box_in_van_already', { box: boxLabel(b) })); return; }
      const c = myCrew(j);
      D.act('box_load', j.id, c?.van_id ? { code, van: c.van_id } : { code });
      stat('boxes');
      buzz(true);
      toast(b ? `${esc(boxLabel(b))} → ${t('in_van')}` : t('box_unknown', { code }), b ? '' : 'warn');
    } else {
      sc.hit = code;
      if (b && b.status === 'unloaded') {
        // второй скан — коробка уже в комнате (с камеры — не раньше чем через 15 с после выгрузки, чтобы не сработало у буса)
        if (!manual && Date.now() - (Date.parse(b.unloaded_at) || 0) < 15000) { scanFill(); return; }
        D.act('box_place', j.id, { code });
        buzz(true); scanFill(); render(false);
        toast(t('box_placed', { box: esc(boxLabel(b)) }));
        return;
      }
      if (b && UNLOADED.includes(b.status)) { buzz(false); scanFill(); toast(t('box_in_place_already', { box: boxLabel(b) })); return; }
      D.act('box_unload', j.id, { code });
      stat('boxes');
      buzz(true);
      if (!b) toast(t('box_unknown', { code }), 'warn');
    }
    scanFill(); render(false);
    const all = boxesOf(D.jobView(sc.job)), set = sc.mode === 'load' ? LOADED : UNLOADED;
    if (all.length && all.every((x) => set.includes(x.status))) setTimeout(() => toast(sc.mode === 'load' ? t('all_loaded', { n: all.length }) : t('all_unloaded', { n: all.length })), 900);
  }
  function boxSheet() {
    const d = U.bx, j = D.jobView(U.sc?.job || curJobId());
    if (!d || !j) return;
    const r = roomOf(d.room);
    const same = (j.boxes || []).find((b) => b.code === d.code);
    const num = same && same.room === d.room && same.num ? same.num : Math.max(0, ...(j.boxes || []).filter((b) => b.room === d.room && b.code !== d.code).map((b) => Number(b.num) || 0)) + 1;
    sheet(`<div class="boxid" style="--c:${r.c}"><div><p class="boxid__room">${esc(tr(r.n))} · ${pad2(num)}</p><p class="boxid__code">${esc(d.code)}${d.edit ? ` · ${t('box_edit')}` : ''}</p></div>${ic('box', 'boxid__ic')}</div>
      <div class="rooms rooms--l">${meta().rooms.map((x) => `<button class="room" style="--c:${x.c}" data-act="bx-room" data-v="${x.id}" aria-pressed="${d.room === x.id}"><i></i>${esc(tr(x.n))}</button>`).join('')}</div>
      <textarea class="ta" data-el="bx-note" maxlength="300" placeholder="${esc(t('box_contents_ph'))}">${esc(d.note)}</textarea>
      <button class="toggle${d.fragile ? ' on' : ''}" data-act="bx-tg" data-v="fragile" aria-pressed="${d.fragile}"><span><b>${t('fragile')}</b><small>${t('fragile_sub')}</small></span><i></i></button>
      <button class="toggle${d.first ? ' on' : ''}" data-act="bx-tg" data-v="first" aria-pressed="${d.first}"><span><b>${t('first_night')}</b><small>${t('first_night_sub')}</small></span><i></i></button>
      <p class="k">${t('box_photo')}</p>
      <div class="photos">${d.ph.map((p, i) => `<div class="ph ph--fill"><img src="${p.url}" alt=""><button class="ph__x" data-act="bx-ph-del" data-v="${i}" aria-label="${t('photo_del')}">×</button></div>`).join('')}
        ${d.ph.length < 3 ? `<label class="ph">${ic('cam')}<span>${d.ph.length ? t('photo_more') : t('box_photo_add')}</span><input type="file" accept="image/*" capture="environment" data-bxph></label>` : ''}</div>
      <div class="grid2"><button class="btn btn--ghost" data-act="sheet-close">${t('cancel')}</button><button class="btn btn--tape" data-act="bx-save">${t('box_save')}</button></div>`, 'sheet--box');
  }

  /* ---------- маленькая статистика дня (для экрана «день закончен») ---------- */
  function stat(k) { const key = `mos-app-stat:${today()}`; const s = lsJ(key) || {}; s[k] = (s[k] || 0) + 1; lsJ(key, s); }

  /* ---------- предупреждения от сервера ---------- */
  function warnText(code, x = {}) {
    const box = x.box ? ` ${x.box}` : '';
    if (x.type === 'photo') return ({ photo_size: t('w_photo_size'), photo_job: t('w_photo_job') })[code] || t('w_photo', { code: String(code).replace(/^photo_/, '') });
    if (code === 'item' && x.type === 'materials') return t('w_mat_item');
    return ({
      box_other_job: t('w_box_other', { code: box }), box_not_packed: t('w_box_not_packed', { code: box }), box_code: t('w_box_code', { code: box }),
      role: t('w_role'), job: t('w_job'), stage: t('w_stage'), item: t('w_item'), change: t('w_change'), signature: t('w_signature'),
      price: t('w_price'), title: t('w_title'), method: t('w_method'), amount: t('w_amount'),
      van: t('w_van'), fuel: t('w_fuel'), items: t('w_items'), qty: t('w_qty'), dates: t('w_dates'),
    })[code] || t('w_generic', { code });
  }
  function warn({ code, ev, photo }) {
    toast(esc(warnText(code, { type: photo ? 'photo' : ev?.type, box: ev?.p?.code })), 'warn');
    buzz(false);
  }
  // действия, которые нельзя выполнить дважды подряд (двойное касание в перчатках)
  const ONCE = new Set(['day-start', 'day-end', 'break', 'stage-cta', 'stage-force', 'stage-skip', 'stage-reopen', 'stage-start', 'bx-save', 'in-send', 'sg-yes', 'sg-no',
    'ch-done', 'hand-sign', 'x-sign', 'x-custom', 'logout', 'van-send', 'mat-send', 'mat-none', 'off-send', 'tg-link', 'tg-off', 'rej-ok', 'done-close']);

  /* ---------- действия ---------- */
  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.classList.contains('is-off')) { buzz(false); return; }
    const a = b.dataset.act, v = b.dataset.v, now = Date.now();
    // второе касание сразу после перехода на экран или открытия листа — случайное: главная кнопка стоит там же, где прежняя
    if (now < U.lockT && b.closest('.dock, .sheet, .sheet-bg, .done')) return;
    if (ONCE.has(a)) { if (now - (U.last[a] || 0) < 700) return; U.last[a] = now; }
    const r = route(), jid = r.id || U.sc?.job || curJobId();
    switch (a) {
      /* вход */
      case 'key': {
        if (v === 'c') U.pin = U.pin.slice(0, -1);
        else if (v === 'ok') { doLogin(); return; } else if (U.pin.length < 6) U.pin += v;
        if (U.msgKind === 'err') loginMsg('', 'info');
        pinPaint();
        return;
      }
      case 'lang': {
        saveLang(v, D.me()); setLang(v);
        closeMenu(); render(false);
        if (D.me()) D.refreshAll(true).catch(() => null);
        return;
      }
      /* навигация */
      case 'back': back(); return;
      case 'tab': {
        if (v === 'scan') { const id = curJobId(); if (id) { U.cur = id; openScan(); } else toast(t('no_job_scan'), 'warn'); return; }
        if (v === 'job') { const id = curJobId(); if (id) go('job', { id }, { root: true }); else toast(t('no_job'), 'warn'); return; }
        go(v, {}, { root: true });
        return;
      }
      case 'open-job': go('job', { id: v }); return;
      case 'go': go(v, { id: jid }); return;
      case 'go-time': go('time', {}, { root: true }); return;
      case 'menu': menuOpen(); return;
      case 'menu-close': closeMenu(); return;
      case 'sheet-close': closeSheet(); if (U.sc) scanFill(); return;
      case 'sync-now': closeMenu(); toast(D.status().net ? t('sending') : t('net_off')); D.syncNow(true); return;
      case 'retry': {
        if (v === 'list') { D.S.listErr = null; D.refreshAll(true).catch(() => null); } else if (v === 'job') fresh(jid, true); else D.load(v, true);
        render(false);
        return;
      }
      case 'rejected': rejectedSheet(); return;
      case 'rej-ok': D.clearRejected(); closeSheet(); return;
      case 'logout': {
        closeMenu();
        const n = D.pendingAll();
        confirmSheet(n ? t('logout_q_pending', { n }) : t('logout_q'), t('logout'), async () => {
          try { await M.api('POST', 'auth/logout', {}); } catch (err) { ls('mos-app-out', '1'); }
          stopScan();
          await D.forget();
          U.R = [{ name: 'today' }]; U.pin = ''; U.msg = ''; U.login = true;
          render();
        }, true);
        return;
      }
      /* день */
      case 'day-start': dayStart(); return;
      case 'day-end': dayEnd(); return;
      case 'break': {
        const d = dayState();
        D.act(d.state === 'break' ? 'break_end' : 'break_start', null, {});
        buzz(true); render(false);
        toast(d.state === 'break' ? t('break_over') : t('break_on'));
        return;
      }
      /* заказ и шаги */
      case 'stage': go('stage', { id: jid, n: Number(v) }); return;
      case 'stage-start': { const j = D.jobView(jid), s = j && stageOf(j, r.n); if (s) startStage(j, s); return; }
      case 'check': {
        const n = r.n, i = Number(v), c = chk(jid, n);
        const k = c.indexOf(i);
        if (k >= 0) c.splice(k, 1); else c.push(i);
        lsJ(`mos-chk:${jid}:${n}`, c.sort((x, y) => x - y));
        render(false);
        return;
      }
      case 'stage-cta': case 'stage-force': {
        const j = D.jobView(jid), s = j && stageOf(j, r.n);
        if (!s || s.status === 'done') return;
        if (a === 'stage-force') { confirmSheet(t('force_q'), t('continue_anyway'), () => finishStage(j, s, true)); return; }
        finishStage(j, s);
        return;
      }
      case 'stage-skip': {
        const j = D.jobView(jid), s = j && stageOf(j, r.n);
        if (!s) return;
        confirmSheet(t('skip_q', { s: tr(stageDef(s.stage).t) }), t('stage_skip'), () => {
          D.act('stage_skip', jid, { stage: s.stage });
          const nx = nextStage(D.jobView(jid), s.stage);
          if (nx) go('stage', { id: jid, n: nx.stage }, { replace: true }); else go('job', { id: jid }, { replace: true, back: true });
        });
        return;
      }
      case 'stage-reopen': { D.act('stage_reopen', jid, { stage: r.n }); render(false); toast(t('reopened')); return; }
      case 'ph-del': { if (await D.dropPhoto(v)) { if (ov.querySelector('.sheet--item')) itemSheet(ov.querySelector('.sheet').dataset.item); render(false); } else toast(t('photo_sent_already')); return; }
      case 'scan': openScan(v); return;
      /* сканер */
      case 'sc-close': stopScan(); render(false); return;
      case 'sc-mode': U.sc.mode = v; U.sc.hit = null; scanFill(); return;
      case 'sc-room': U.sc.room = v; ls('mos-app-room', v); scanFill(); return;
      /* коробка */
      case 'bx-room': U.bx.room = v; boxSheet(); return;
      case 'bx-tg': U.bx[v] = !U.bx[v]; b.classList.toggle('on', U.bx[v]); b.setAttribute('aria-pressed', String(U.bx[v])); return;
      case 'bx-ph-del': { const p = U.bx.ph.splice(Number(v), 1)[0]; if (p) URL.revokeObjectURL(p.url); boxSheet(); return; }
      case 'bx-save': {
        const d = U.bx, j = D.jobView(jid);
        if (!d || !j || d.saving) return;
        d.saving = true;
        d.note = ov.querySelector('[data-el="bx-note"]')?.value || d.note;
        await D.act('box_pack', j.id, { code: d.code, room: d.room, contents: d.note.trim() || undefined, fragile: d.fragile, first_night: d.first });
        for (const p of d.ph) await D.addPhoto({ job: j.id, stage: stageOf(j, 4) ? 4 : '', kind: 'box', box: d.code }, p.blobs);
        if (!d.edit) stat('boxes');
        const nb = (D.jobView(j.id).boxes || []).find((x) => x.code === d.code);
        U.bx = null; d.ph.forEach((p) => setTimeout(() => URL.revokeObjectURL(p.url), 5000));
        closeSheet(); scanFill(); render(false); buzz(true);
        toast(`${esc(nb ? boxLabel(nb) : d.code)} · ${d.edit ? t('box_updated') : t('box_saved')}${d.first ? ` · ${t('first_night')}` : ''}`);
        return;
      }
      /* вещи */
      case 'item': itemSheet(v); return;
      case 'item-st': {
        const j = D.jobView(jid), x = (j?.items || []).find((i) => i.id === v);
        if (!x) return;
        const i = Number(b.dataset.i), step = i < x.step ? i : i + 1;
        D.act('item_step', jid, { item: x.id, step });
        buzz(true); itemSheet(v); render(false);
        return;
      }
      /* происшествие */
      case 'incident': incidentSheet(v || ''); return;
      case 'in-kind': U.inc.kind = v; incidentSheet(U.inc.item); return;
      case 'in-sev': U.inc.sev = Number(v); incidentSheet(U.inc.item); return;
      case 'in-ph-del': URL.revokeObjectURL(U.inc.ph.url); U.inc.ph = null; incidentSheet(U.inc.item); return;
      case 'in-send': {
        const c = U.inc, j = D.jobView(jid);
        if (!c || !j || c.saving) return;
        c.saving = true;
        const st = curStage(j);
        const iid = M.uuid().toLowerCase();
        await D.act('incident', j.id, { iid, kind: c.kind, severity: c.sev, text: c.text.trim(), ...(c.item ? { item: c.item } : {}) });
        if (c.ph) await D.addPhoto({ job: j.id, stage: st ? st.stage : '', kind: 'damage', item: c.item, incident: iid }, c.ph.blobs);
        closeSheet(); render(false); buzz(true);
        toast(D.status().net ? t('incident_sent') : t('incident_saved'));
        return;
      }
      /* доп. работы */
      case 'x-inc': case 'x-dec': { const x = xs(jid); x.sel[v] = Math.max(0, (x.sel[v] || 0) + (a === 'x-inc' ? 1 : -1)); if (!x.sel[v]) delete x.sel[v]; render(false); return; }
      case 'x-custom': {
        const x = xs(jid), price = amountGr(x.price);
        if (!x.title.trim()) { toast(t('custom_need_title'), 'warn'); scr.querySelector('[data-el="x-title"]')?.focus(); return; }
        if (!price) { toast(t('custom_need_price'), 'warn'); scr.querySelector('[data-el="x-price"]')?.focus(); return; }
        x.custom.push({ title: x.title.trim().slice(0, 120), price }); x.title = ''; x.price = '';
        render(false);
        return;
      }
      case 'x-custom-del': xs(jid).custom.splice(Number(v), 1); render(false); return;
      case 'x-sign': {
        const j = D.jobView(jid), x = xs(jid);
        const lines = [...meta().extras.filter((e) => x.sel[e.id]).map((e) => ({ title: `${tr(e.name)}${x.sel[e.id] > 1 ? ` × ${x.sel[e.id]}` : ''}`, sum: e.price * x.sel[e.id] })), ...x.custom.map((c) => ({ title: c.title, sum: c.price }))];
        if (!lines.length) return;
        signSheet({ kind: 'extra', job: jid, lines, total: lines.reduce((s, l) => s + l.sum, 0), name: j?.client?.name || '' });
        return;
      }
      case 'ch-sign': {
        const j = D.jobView(jid), c = (j?.changes || []).find((x) => x.id === v);
        if (!c) return;
        signSheet({ kind: 'change', cid: c.id, job: jid, lines: [{ title: `${c.title}${Number(c.qty) > 1 ? ` × ${c.qty}` : ''}`, sum: Number(c.price) * Number(c.qty) }], total: Number(c.price) * Number(c.qty), name: j?.client?.name || '' });
        return;
      }
      case 'ch-done': D.act('change_done', jid, { cid: v }); buzz(true); render(false); toast(t('marked_done')); return;
      case 'sg-clear': ov.querySelector('[data-sig]')?._clear?.(); return;
      case 'sg-yes': case 'sg-no': await signDone(a === 'sg-yes'); return;
      /* приёмка */
      case 'rate': { const h = hs(jid); h.rating = Number(v); saveH(jid); scr.querySelectorAll('.stars button').forEach((s, i) => { s.classList.toggle('on', i < h.rating); s.setAttribute('aria-pressed', String(i < h.rating)); }); return; }
      case 'pay': { const h = hs(jid); h.method = v; saveH(jid); render(false); return; }
      case 'hand-sign': {
        const j = D.jobView(jid), h = hs(jid);
        const amt = j.due > 0 ? amountGr(h.amount !== '' ? h.amount : j.due / 100) : 0;
        const pm = meta().pay_methods.find((x) => x.id === h.method);
        const lines = amt ? [{ title: `${t('payment')} · ${tr(pm?.t) || ''}`, sum: null }] : [];
        signSheet({ kind: 'hand', job: jid, lines, total: amt || null, amount: amt, name: j?.client?.name || '' });
        return;
      }
      case 'done-close': ov.querySelector('.done')?.remove(); go('today', {}, { root: true, back: true }); return;
      /* этап 2: проверка буса */
      case 'go-van': closeMenu(); go('van'); return;
      case 'week': U.timeTab = 'week'; go('time', {}, { root: true }); return;
      case 'time-tab': U.timeTab = v; render(false); return;
      /* Telegram: ссылка привязки → человек нажимает Start у бота → здесь появляется «подключён» */
      case 'tg-link': {
        if (U.busy) return;
        U.busy = true; b.classList.add('is-busy');
        try {
          const x = await M.api('POST', 'app/tg/link', {});
          tgSheet(x.url, x.minutes || 30);
        } catch (e) {
          if (e.code === 'tg_off' || e.code === 'tg_no_token') { U.tgGone = true; render(false); toast(t('tg_gone'), 'warn'); }   // бот отключили — блок скрываем
          else toast(e.code === 'offline' ? t('need_net') : t('tg_fail'), 'warn');
        } finally { U.busy = false; b.classList.remove('is-busy'); }
        return;
      }
      case 'tg-off': confirmSheet(t('tg_unlink_q'), t('tg_unlink'), async () => {
        try { await M.api('DELETE', 'app/tg/link'); await D.loadMe(); render(false); toast(t('tg_unlinked')); } catch (e) { toast(e.code === 'offline' ? t('need_net') : t('tg_fail'), 'warn'); }
      }, true); return;
      case 'tg-done': closeSheet(); tgPoll(true); return;
      case 'go-x': closeMenu(); go(v); return;
      case 'van-pick': vanDraft().van = v; saveVan(); render(false); return;
      case 'van-fuel': { const d = vanDraft(); d.fuel = d.fuel === Number(v) ? null : Number(v); saveVan(); render(false); return; }
      case 'van-kit': { const d = vanDraft(), i = Number(v), k = d.ok.indexOf(i); if (k >= 0) d.ok.splice(k, 1); else d.ok.push(i); saveVan(); render(false); return; }
      case 'van-all': { const d = vanDraft(), all = kitList().map((x) => x.i); d.ok = all.every((i) => d.ok.includes(i)) ? [] : all; saveVan(); render(false); return; }
      case 'van-send': {
        const d = vanDraft(), kit = kitList().map((x) => x.i);
        if (!d.van || !kit.length) return;
        const ok = kit.filter((i) => d.ok.includes(i)), missing = kit.filter((i) => !d.ok.includes(i));
        const odo = Number(String(d.odo).replace(/\D/g, '')) || 0, note = d.note.trim().slice(0, 500);
        D.act('van_check', null, { van: d.van, ok, missing, ...(odo ? { odo } : {}), ...(d.fuel != null ? { fuel: d.fuel } : {}), ...(note ? { note } : {}) });
        lsJ(`mos-app-van:${me().id}`, { at: new Date().toISOString(), van: d.van, ok, missing, odo: odo || null, fuel: d.fuel, note });
        U.van = null; lsJ('mos-app-van-d', null);
        buzz(true);
        back();
        toast(D.status().net ? t('van_sent') : t('van_saved_off'));
        return;
      }
      /* этап 2: материалы */
      case 'mat-inc': case 'mat-dec': {
        const j = D.jobView(jid); if (!j) return;
        const m = matDraft(j);
        m.q[v] = Math.max(0, Math.round(((Number(m.q[v]) || 0) + (a === 'mat-inc' ? 1 : -1)) * 100) / 100);
        render(false);
        return;
      }
      case 'mat-send': case 'mat-none': {
        const j = D.jobView(jid);
        if (!j || !canMat(j)) return;
        const m = matDraft(j), prev = matState(j.id);
        let items = a === 'mat-none' ? [] : matList().map((x) => ({ item_id: x.id, qty: Number(m.q[x.id]) || 0 })).filter((x) => x.qty > 0);
        if (a === 'mat-send' && !items.length) return;
        // раньше что-то отправляли, а теперь этой позиции нет — отправляем ноль, чтобы менеджер видел правку
        const zero = Object.keys(prev?.q || {}).filter((id) => !items.some((x) => x.item_id === id)).map((id) => ({ item_id: id, qty: 0 }));
        if (items.length || zero.length) D.act('materials', j.id, { items: [...items, ...zero] });
        lsJ(`mos-app-mat:${j.id}`, { at: new Date().toISOString(), q: Object.fromEntries(items.map((x) => [x.item_id, x.qty])), none: !items.length });
        delete U.mat[j.id];
        buzz(true);
        const nx = curStage(D.jobView(j.id));
        if (r.next && nx) go('stage', { id: j.id, n: nx.stage }, { replace: true }); else back();
        toast(t('mat_saved'));
        return;
      }
      /* этап 2: выходной и отпуск */
      case 'off-new': offSheet(); return;
      case 'off-kind': if (U.off) { U.off.kind = v; offSheet(); } return;
      case 'off-send': {
        const o = U.off;
        if (!o) return;
        const from = o.from, to = o.to && o.to >= o.from ? o.to : o.from;
        const days = /^\d{4}-\d\d-\d\d$/.test(from || '') ? Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) : -1;
        if (days < 0 || days > 60) { toast(t('off_bad_dates'), 'warn'); buzz(false); return; }
        D.act('off_ask', null, { from, to, kind: o.kind, ...(o.note.trim() ? { note: o.note.trim().slice(0, 300) } : {}) });
        U.off = null; closeSheet(); render(false); buzz(true);
        toast(D.status().net ? t('off_sent') : t('off_saved_off'));
        return;
      }
      default:
    }
  }
  function finishStage(j, s, forced) {
    const d = stageDef(s.stage);
    const c = Array.isArray(s.checklist) && s.status === 'done' ? s.checklist : chk(j.id, s.stage);
    D.act('stage_done', j.id, { stage: s.stage, checklist: c });
    if (d.key === 'arrive') D.act('arrive', j.id, {}, { geo: true });
    if (forced) D.act('note', j.id, { text: t('note_forced', { s: tr(d.t), n: stageReady(j, s).join(', ') }) });
    buzz(true);
    const v = D.jobView(j.id);
    const nx = nextStage(v, s.stage) || curStage(v);
    if (!nx) { doneScreen('job', j.id); return; }
    toast(t('stage_ok', { s: esc(tr(d.t)), t: hm(new Date()) }));
    // бригадир после выгрузки: «сколько ушло материалов» (один раз; потом — с карточки заказа)
    if (d.key === 'unload' && canMat(j) && !matState(j.id)) { go('materials', { id: j.id, next: 1 }, { replace: true }); return; }
    go('stage', { id: j.id, n: nx.stage }, { replace: true });
  }
  async function signDone(approve) {
    const o = U.sign;
    if (!o || U.busy) return;
    if (approve && !o.data) { buzz(false); return; }
    U.busy = true;
    try {
      const name = (ov.querySelector('[data-el="sg-name"]')?.value || '').trim();
      const j = D.jobView(o.job);
      const st = curStage(j);
      const sig = approve ? await sigPhoto(o.job, o.kind === 'hand' ? 9 : st ? st.stage : '') : null;
      if (o.kind === 'extra') {
        const x = xs(o.job);
        const list = [...meta().extras.filter((e) => x.sel[e.id]).map((e) => ({ extra: e.id, qty: x.sel[e.id] })), ...x.custom.map((c) => ({ title: c.title, price: c.price, qty: 1 }))];
        for (const it of list) {
          const cid = M.uuid().toLowerCase();
          await D.act('change_propose', o.job, { cid, ...it });
          await D.act('change_sign', o.job, approve ? { cid, approve: true, signature: sig, name } : { cid, approve: false, name });
        }
        U.x[o.job] = { sel: {}, custom: [], title: '', price: '' };
        toast(approve ? t('extra_agreed', { t: hm(new Date()) }) : t('extra_declined'), approve ? '' : 'warn');
      } else if (o.kind === 'change') {
        await D.act('change_sign', o.job, approve ? { cid: o.cid, approve: true, signature: sig, name } : { cid: o.cid, approve: false, name });
        toast(approve ? t('extra_agreed', { t: hm(new Date()) }) : t('extra_declined'), approve ? '' : 'warn');
      } else if (o.kind === 'hand') {
        const h = hs(o.job);
        if (o.amount > 0) await D.act('payment', o.job, { pid: M.uuid().toLowerCase(), method: h.method, amount: o.amount, kind: 'final' });
        await D.act('handover', o.job, { signature: sig, name, ...(h.rating ? { rating: h.rating } : {}), ...(h.note.trim() ? { note: h.note.trim() } : {}) });
        D.act('leave', o.job, {}, { geo: true });
        ls(`mos-app-h:${o.job}`, null); delete U.h[o.job];
        toast(t('hand_ok'));
      }
      buzz(approve);
      U.sign = null;
      closeSheet();
      if (o.kind === 'hand') {
        const nx = nextStage(D.jobView(o.job), 9);
        if (nx) go('stage', { id: o.job, n: nx.stage }, { replace: true }); else doneScreen('job', o.job);
      } else render(false);
    } finally { U.busy = false; }
  }

  // Пока открыта камера, экран мог перерисоваться (пришли свежие данные) — и поле выбора файла уже не на странице.
  // Поэтому слушаем само поле: снимок не теряется, даже если его «родной» экран заменён.
  function bindFiles(root) {
    root.querySelectorAll('input[type=file]').forEach((inp) => {
      if (inp._bound) return;
      inp._bound = true;
      inp.addEventListener('change', (e) => { e.stopPropagation(); onChange(e); });
    });
  }
  // фото: камера / галерея → сжатие → очередь
  async function onChange(e) {
    const inp = e.target;
    if (inp.matches?.('[data-el="in-item"]')) { if (U.inc) U.inc.item = inp.value; return; }
    if (!(inp instanceof HTMLInputElement) || inp.type !== 'file' || !inp.files?.length) return;
    const files = [...inp.files];
    inp.value = '';
    const tile = inp.closest('.ph');
    tile?.classList.add('is-busy');   // пока фото сжимается — на плитке «крутилка»
    for (const file of files) {
      let blobs;
      try { blobs = await D.compress(file); } catch (err) { tile?.classList.remove('is-busy'); toast(t('photo_bad'), 'warn'); continue; }
      const from = fsize(file.size), to = fsize(blobs.main.size);
      if (inp.hasAttribute('data-bxph') && U.bx) { U.bx.ph.push({ blobs, url: URL.createObjectURL(blobs.thumb) }); boxSheet(); continue; }
      if (inp.hasAttribute('data-inph') && U.inc) { U.inc.ph = { blobs, url: URL.createObjectURL(blobs.thumb) }; incidentSheet(U.inc.item); continue; }
      const q = JSON.parse(inp.dataset.ph || '{}');
      await D.addPhoto(q, blobs);
      stat('photos');
      toast(t('photo_saved', { from, to }));
    }
    if (ov.querySelector('.sheet--item')) itemSheet(ov.querySelector('.sheet').dataset.item);
    render(false);
  }
  const fsize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', L === 'en' ? '.' : ',')} ${t('mb')}` : `${Math.max(1, Math.round(b / 1024))} ${t('kb')}`);
  function onInput(e) {
    const el = e.target.closest?.('[data-el]');
    if (!el) return;
    const k = el.dataset.el, jid = route().id;
    if (k === 'phone') U.phone = el.value;
    if (k === 'hand-note' && jid) { hs(jid).note = el.value; saveH(jid); }
    if (k === 'hand-amount' && jid) { hs(jid).amount = el.value; saveH(jid); }
    if (k === 'x-title' && jid) xs(jid).title = el.value;
    if (k === 'x-price' && jid) xs(jid).price = el.value;
    if (k === 'bx-note' && U.bx) U.bx.note = el.value;
    if (k === 'in-text' && U.inc) {
      U.inc.text = el.value;
      ov.querySelector('[data-act="in-send"]')?.classList.toggle('is-off', !(U.inc.kind && (U.inc.text.trim() || U.inc.ph)));
    }
    if (k === 'code') { const c = el.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (c !== el.value) el.value = c; }
    if (k === 'van-odo') {
      const c = el.value.replace(/\D/g, '').slice(0, 7); if (c !== el.value) el.value = c;
      const d = vanDraft(); d.odo = c; saveVan();
      const van = vanList().find((x) => x.id === d.van), hint = scr.querySelector('[data-el="van-odo-hint"]');
      if (hint && van?.odometer) { const low = c && Number(c) < Number(van.odometer); hint.className = low ? 'hint-warn' : 'muted small'; hint.textContent = t(low ? 'van_odo_low' : 'van_odo_last', { n: num(van.odometer) }); }
    }
    if (k === 'van-note') { vanDraft().note = el.value; saveVan(); }
    if (k === 'mat-q' && jid) {
      const j = D.jobView(jid); if (!j) return;
      const m = matDraft(j), n = Math.min(9999, Math.max(0, parseFloat(el.value.replace(',', '.')) || 0));
      m.q[el.dataset.id] = Math.round(n * 100) / 100;
      const row = el.closest('.mrow'), any = matList().some((x) => Number(m.q[x.id]) > 0), btn = scr.querySelector('[data-act="mat-send"]');
      row?.classList.toggle('on', n > 0); row?.querySelector('[data-act="mat-dec"]')?.toggleAttribute('disabled', !(n > 0));
      if (btn) { btn.classList.toggle('is-off', !any); btn.toggleAttribute('aria-disabled', !any); }
      scr.querySelector('.dock .dock__hint')?.toggleAttribute('hidden', any);
    }
    if (k === 'off-from' && U.off) {
      U.off.from = el.value;
      const to = ov.querySelector('[data-el="off-to"]');
      if (to) { to.min = el.value; if (!U.off.to || U.off.to < el.value) { U.off.to = el.value; to.value = el.value; } }
    }
    if (k === 'off-to' && U.off) U.off.to = el.value;
    if (k === 'off-note' && U.off) U.off.note = el.value;
  }
  function onSubmit(e) {
    const f = e.target.closest('[data-form="code"]');
    if (!f) return;
    e.preventDefault();
    const inp = f.querySelector('input');
    const code = parseCode(inp.value);
    if (!code) { buzz(false); toast(t('code_bad'), 'warn'); inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); return; }
    inp.value = '';
    inp.blur();
    onScan(code, true);
  }

  app.addEventListener('click', onClick);
  app.addEventListener('change', onChange);
  app.addEventListener('input', onInput);
  app.addEventListener('submit', onSubmit);
  // клавиатура на компьютере: цифры PIN
  addEventListener('keydown', (e) => {
    if (D.me() && !D.S.needLogin && !U.login) { if (e.key === 'Escape') closeTop(); return; }
    if (e.target.matches?.('input, textarea')) { if (e.key === 'Enter' && e.target.dataset.el === 'phone') { e.target.blur(); } return; }
    if (/^\d$/.test(e.key) && U.pin.length < 6) { U.pin += e.key; pinPaint(); }
    else if (e.key === 'Backspace') { U.pin = U.pin.slice(0, -1); pinPaint(); }
    else if (e.key === 'Enter') doLogin();
  });
  // кнопка «назад» Android: закрыть лист / сканер / вернуться на экран назад
  addEventListener('popstate', () => {
    const handled = D.me() && (ov.querySelector('.menu, .sheet, [data-scan], .done') || U.R.length > 1);
    if (handled) { back(); history.pushState({ app: 1 }, ''); }
  });

  // часы: день и заказ, каждую секунду
  setInterval(() => {
    if (!D.me()) return;
    const d = dayState();
    if (d.state === 'running' || d.state === 'break') {
      const txt = hms(d.worked()), short = hmm(d.worked());
      scr.querySelectorAll('[data-clock]').forEach((x) => { if (x.textContent !== txt) x.textContent = txt; });
      scr.querySelectorAll('[data-clockm]').forEach((x) => { if (x.textContent !== short) x.textContent = short; });
    }
    const jc = scr.querySelector('[data-jobclock]');
    if (jc && jc.dataset.since && !jc.dataset.until) jc.textContent = hmm(Date.now() - Date.parse(jc.dataset.since));
  }, 1000);
  // камера не работает в фоне
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && cam) { cam.alive = false; cam.stream?.getTracks().forEach((x) => x.stop()); cam = null; }
    else if (document.visibilityState === 'visible' && U.sc && !cam) startCam();
    if (document.visibilityState === 'visible' && ov.querySelector('.sheet--tg')) tgPoll(true);
  });

  D.on((kind, x) => {
    if (kind === 'data') softRender();
    else if (kind === 'queue') updateNet();
    else if (kind === 'net') { updateNet(); softRender(); }
    else if (kind === 'res') softRender();
    else if (kind === 'warn') { warn(x); softRender(); }
    else if (kind === 'login') { stopScan(); closeSheet(); U.msg = t('session_lost'); U.msgKind = 'info'; render(); }
  });

  /* ---------- старт ---------- */
  async function start() {
    setLang(pickLang(null));
    await D.boot();
    if (D.me()) setLang(pickLang(D.me()));
    history.replaceState({ app: 0 }, '');
    history.pushState({ app: 1 }, '');
    if (ls('mos-app-out')) {
      // вышли без сети: сессия на сервере могла остаться — сначала закрываем её
      try { await M.api('POST', 'auth/logout', {}); ls('mos-app-out', null); } catch (e) { /* позже */ }
      await D.forget();
    }
    if (D.me()) {
      render('fwd');
      D.loadMeta().catch(() => null);
      D.loadMe().then((m) => { if (m) { setLang(pickLang(m)); D.syncNow(true); } }).catch(() => null);
    } else {
      U.login = true;
      render();
      try {
        const m = await D.loadMe();
        if (m) { U.login = false; setLang(pickLang(m)); await D.loadMeta().catch(() => null); render('fwd'); D.syncNow(true); }
      } catch (e) { if (e.code === 'offline') { loginMsg(t('err_offline'), 'info'); } }
      D.loadMeta().catch(() => null);
    }
  }
  start();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    addEventListener('load', () => navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => null));
  }
})();
