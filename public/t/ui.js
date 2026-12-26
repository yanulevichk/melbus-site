/*
 * MELBUS — общие помощники кабинета клиента /t/ и страницы коробки /b/ (06.12.2026). window.MTU
 *   даты и время (по Варшаве), список «мои переезды» в памяти телефона, переключатель языка, иконки,
 *   путь коробки (упакована → в бусе → выгружена → в комнате → распакована), просмотр фото во весь экран,
 *   этап 2 (23.12.2026): копирование в буфер, сжатие фото на телефоне (как в приложении бригады), всплывающая подсказка, номер счёта.
 * Нужны: /os/api.js (MOS), /t/i18n.js (MT).
 */
(() => {
  'use strict';
  const { esc } = MOS;
  const t = (...a) => MT.t(...a);
  const TZ = 'Europe/Warsaw';
  const LOC = { ru: 'ru-RU', pl: 'pl-PL', uk: 'uk-UA', en: 'en-GB' };
  const LANG_KEY = 'mos-t-lang';
  const STORE = 'mos-my-moves';
  const TOKEN_RE = /^[a-z0-9]{24}$/;
  const LANGS = [['pl', 'PL'], ['en', 'EN'], ['ru', 'RU'], ['uk', 'UA']];

  /* ---------- даты ---------- */
  const ymdWarsaw = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const ymdUTC = (s) => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, (m || 1) - 1, d || 1, 12); };
  const validYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const dayDiff = (ymd) => Math.round((ymdUTC(ymd) - ymdUTC(ymdWarsaw())) / 864e5);
  const fmtDate = (ymd, opt = { weekday: 'long', day: 'numeric', month: 'long' }) =>
    new Intl.DateTimeFormat(LOC[MT.lang], { ...opt, timeZone: 'UTC' }).format(new Date(ymdUTC(ymd)));
  /** «08:40» (сегодня) или «5 gru, 08:40» */
  const fmtTime = (iso) => {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    const hm = new Intl.DateTimeFormat(LOC[MT.lang], { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
    const day = ymdWarsaw(d);
    return day === ymdWarsaw() ? hm : `${fmtDate(day, { day: 'numeric', month: 'short' })}, ${hm}`;
  };
  /** всегда с датой: «5 gru, 08:40» (протокол, сообщения) */
  const fmtDT = (iso) => {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    const hm = new Intl.DateTimeFormat(LOC[MT.lang], { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
    return `${fmtDate(ymdWarsaw(d), { day: 'numeric', month: 'short' })}, ${hm}`;
  };
  /** «2026-12-24» + n дней → «2026-12-27» */
  const addDays = (ymd, n) => new Date(ymdUTC(ymd) + n * 864e5).toISOString().slice(0, 10);
  /** «Dziś, 6 grudnia» · «Jutro, 7 grudnia» · «wtorek, 15 grudnia» */
  const whenText = (ymd) => {
    if (!validYmd(ymd)) return t('noDate');
    const d = dayDiff(ymd), dm = fmtDate(ymd, { day: 'numeric', month: 'long' });
    if (d === 0) return `${t('today')}, ${dm}`;
    if (d === 1) return `${t('tomorrow')}, ${dm}`;
    const s = fmtDate(ymd);
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  /** «Za 3 dni» — только для будущих дат дальше завтра */
  const countdown = (ymd) => {
    if (!validYmd(ymd)) return '';
    const d = dayDiff(ymd);
    // «сегодня / завтра» уже написано в шапке — здесь только «через N дней»
    return d > 1 ? t('inDays', { n: d, u: MT.plural(d, 'days') }) : '';
  };

  /* ---------- «мои переезды» на этом телефоне ---------- */
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } },
  };
  const moves = {
    list() {
      try {
        const a = JSON.parse(ls.get(STORE) || '[]');
        return Array.isArray(a) ? a.filter((m) => m && TOKEN_RE.test(m.token)) : [];
      } catch (e) { return []; }
    },
    get(token) { return moves.list().find((m) => m.token === token) || null; },
    save(rec) {
      const all = moves.list();
      const old = all.find((m) => m.token === rec.token) || {};
      ls.set(STORE, JSON.stringify([{ ...old, ...rec, saved_at: old.saved_at || new Date().toISOString() }, ...all.filter((m) => m.token !== rec.token)].slice(0, 30)));
    },
    remove(token) {
      ls.set(STORE, JSON.stringify(moves.list().filter((m) => m.token !== token)));
      ls.del(`mos-t-job-${token}`);
    },
    tokens() { return moves.list().map((m) => m.token); },
  };

  /* ---------- язык ---------- */
  const pickLang = () => MOS.pickLang(LANG_KEY);
  const setLang = (lang) => {
    MT.setLang(lang);
    ls.set(LANG_KEY, lang);
    document.documentElement.lang = lang === 'uk' ? 'uk' : lang;
    // ?lang= в адресе тоже меняем, чтобы перезагрузка не вернула старый язык (хеш с токеном не трогаем)
    const u = new URL(location.href);
    if (u.searchParams.get('lang') !== lang) { u.searchParams.set('lang', lang); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  };
  const langSwitch = () => `<div class="lang" role="group" aria-label="${esc(t('lang'))}">${LANGS.map(([id, lab]) =>
    `<button type="button" data-lang="${id}" lang="${id}" aria-pressed="${id === MT.lang}">${lab}</button>`).join('')}</div>`;

  /* ---------- иконки (линии 1.8, currentColor) ---------- */
  const sv = (d, extra = '') => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`;
  const ICON = {
    check: sv('<path d="M5 12.5l4.2 4.2L19 7"/>'),
    glass: sv('<path d="M7 3h10l-1 7a4 4 0 0 1-8 0L7 3z"/><path d="M12 14v6M8.5 21h7"/>'),
    moon: sv('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
    cam: sv('<path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>'),
    chev: sv('<path d="M9.5 6l6 6-6 6"/>'),
    back: sv('<path d="M14.5 6l-6 6 6 6"/>'),
    left: sv('<path d="M14.5 6l-6 6 6 6"/>'),
    right: sv('<path d="M9.5 6l6 6-6 6"/>'),
    x: sv('<path d="M6 6l12 12M18 6L6 18"/>'),
    box: sv('<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9"/>'),
    van: sv('<path d="M2.5 7h11v9h-11zM13.5 10h4l3 3v3h-7z"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
    star: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor"/></svg>',
    share: sv('<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 11v9h14v-9"/>'),
    phone: sv('<path d="M6.6 3.5h3l1.4 4-1.9 1.4a12 12 0 0 0 6 6l1.4-1.9 4 1.4v3a2 2 0 0 1-2.1 2A16.4 16.4 0 0 1 4.6 5.6a2 2 0 0 1 2-2.1z"/>'),
    msg: sv('<path d="M4 5h16v11.5H9.5L4 20.5z"/>'),
    wa: sv('<path d="M4 20l1.3-4.3A8 8 0 1 1 8.4 19z"/><path d="M9.3 8.7c-.3 2.5 2.8 5.7 5.5 5.7l.9-1.2-1.6-1-1 .6c-.8-.4-1.5-1.1-1.9-1.9l.6-1-1-1.7z"/>'),
    tg: sv('<path d="M20.5 4.5L3.5 11l5.5 2 2 6 3.2-4.2 4 2.7z"/><path d="M9 13l11.5-8.5"/>'),
    mail: sv('<path d="M3.5 6h17v12h-17z"/><path d="M3.5 7l8.5 6.5L20.5 7"/>'),
    copy: sv('<rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M5.5 15.5h-1v-11h11v1"/>'),
    print: sv('<path d="M7 8V4h10v4"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M7 13.5h10V20H7z"/>'),
    search: sv('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    doc: sv('<path d="M6.5 3.5h8l4 4v13h-12z"/><path d="M14.5 3.5v4h4M9.5 12h6M9.5 16h6"/>'),
    card: sv('<rect x="3" y="6" width="18" height="12.5" rx="1.5"/><path d="M3 10.5h18M7 15h3"/>'),
    plus: sv('<path d="M12 5v14M5 12h14"/>'),
    alert: sv('<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>'),
    wifi: sv('<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.5a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/><path d="M3 3l18 18"/>'),
  };

  /* ---------- коробка: путь и подписи ---------- */
  const BOX_ORDER = ['packed', 'loaded', 'unloaded', 'placed', 'unpacked'];
  const boxRank = (s) => (s === 'returned' ? 4 : BOX_ORDER.indexOf(s));
  const num2 = (n) => String(n ?? '').padStart(2, '0');
  /** путь коробки: 4 точки, время у пройденных; когда коробку привезли — ещё и «Распакована» */
  const boxPath = (b) => {
    const r = boxRank(b.status);
    const pts = [['packed', b.packed_at], ['loaded', b.loaded_at], ['unloaded', b.unloaded_at], ['placed', b.placed_at]];
    if (r >= 2) pts.push(['unpacked', b.unpacked_at]);
    const next = pts.findIndex(([k], i) => i > r);
    return `<ol class="path">${pts.map(([k, at], i) => {
      const done = i <= r, cls = done ? 'done' : i === next ? 'next' : '';
      return `<li class="${cls}"><span class="path__dot" aria-hidden="true"></span><span class="path__t">${esc(t('bt_' + k))}</span><time>${done && at ? esc(fmtTime(at)) : ''}</time></li>`;
    }).join('')}</ol>`;
  };

  /* ---------- просмотр фото во весь экран ---------- */
  let vw = null, vList = [], vI = 0;
  function viewer() {
    if (vw) return vw;
    vw = document.createElement('dialog');
    vw.className = 'viewer';
    vw.innerHTML = `<figure class="viewer__fig"><img alt="" decoding="async"><figcaption></figcaption></figure>
      <div class="viewer__bar"><button type="button" class="viewer__btn" data-v="prev"></button><span class="viewer__n"></span><button type="button" class="viewer__btn" data-v="next"></button>
      <button type="button" class="viewer__btn viewer__x" data-v="close"></button></div>`;
    document.body.append(vw);
    vw.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (b) { const v = b.dataset.v; if (v === 'close') vw.close(); else show(vI + (v === 'next' ? 1 : -1)); return; }
      if (e.target === vw) vw.close();   // по фону
    });
    vw.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(vI + 1); if (e.key === 'ArrowLeft') show(vI - 1); });
    let x0 = null;
    vw.addEventListener('pointerdown', (e) => { x0 = e.clientX; }, { passive: true });
    vw.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) show(vI + (e.clientX < x0 ? 1 : -1)); x0 = null; }, { passive: true });
    vw.addEventListener('close', () => { vw.querySelector('img').removeAttribute('src'); });
    return vw;
  }
  function show(i) {
    if (!vList.length) return;
    vI = (i + vList.length) % vList.length;
    const p = vList[vI], im = vw.querySelector('img');
    im.src = p.src; im.alt = p.cap || '';
    vw.querySelector('figcaption').textContent = p.cap || '';
    vw.querySelector('.viewer__n').textContent = vList.length > 1 ? `${vI + 1} / ${vList.length}` : '';
    vw.querySelectorAll('[data-v="prev"], [data-v="next"]').forEach((b) => { b.hidden = vList.length < 2; });
  }
  /** list: [{src, cap}] */
  function openViewer(list, i = 0) {
    const d = viewer();
    vList = list;
    d.querySelector('[data-v="prev"]').innerHTML = ICON.left; d.querySelector('[data-v="prev"]').setAttribute('aria-label', t('prev'));
    d.querySelector('[data-v="next"]').innerHTML = ICON.right; d.querySelector('[data-v="next"]').setAttribute('aria-label', t('next'));
    d.querySelector('[data-v="close"]').innerHTML = ICON.x; d.querySelector('[data-v="close"]').setAttribute('aria-label', t('close'));
    show(i);
    if (!d.open) d.showModal();
  }

  /** шрифты загружены (латиница, польские буквы, кириллица) — иначе заголовки делятся на строки по запасному шрифту; не дольше 1,2 с */
  const fontsReady = (() => {
    try {
      const s = 'AaĄąŻżЖжЇїЄє';
      return Promise.race([Promise.all(['500 20px Unbounded', '400 16px Onest'].map((f) => document.fonts.load(f, s))), new Promise((r) => setTimeout(r, 1200))]).catch(() => {});
    } catch (e) { return Promise.resolve(); }
  })();
  const media = (id, token, thumb) => `/api/os/media/${encodeURIComponent(id)}?${thumb ? 'thumb=1&' : ''}k=${encodeURIComponent(token)}`;
  const floorText = (a) => (a.floor ? t('floor', { n: a.floor }) : t('ground'));
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- этап 2: буфер обмена, подсказка, номер счёта, сжатие фото ---------- */
  /** скопировать текст; true — получилось */
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* старый браузер или нет разрешения */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
      (document.querySelector('dialog[open]') || document.body).append(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  /** короткая подсказка внизу экрана (исчезает сама; читается экранным диктором) */
  let toastEl = null, toastT = 0;
  function toast(text, kind = '') {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite'); }
    (document.querySelector('dialog[open]') || document.body).append(toastEl);   // открытое окно лежит поверх страницы
    toastEl.textContent = text;
    toastEl.dataset.kind = kind;
    toastEl.classList.remove('is-on'); void toastEl.offsetWidth; toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('is-on'), 3200);
  }
  /** «PL61109010140000071219812874» → «PL61 1090 1014 0000 0712 1981 2874» */
  const ibanNice = (s) => { const c = String(s || '').replace(/\s+/g, ''); const m = /^([A-Z]{2}\d{2}|\d{2})(.*)$/.exec(c); return m ? `${m[1]} ${m[2].replace(/(.{4})(?=.)/g, '$1 ')}` : c; };

  /* сжатие фото на телефоне — как в приложении бригады: WebP (если браузер умеет, иначе JPEG), длинная сторона 1600 px, ≤ 3 МБ + превью 400 px */
  const loadImg = (file) => new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); res(im); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    im.src = url;
  });
  const toBlob = (c, type, q) => new Promise((res) => { try { c.toBlob((b) => res(b), type, q); } catch (e) { res(null); } });
  async function encode(c, q) {
    let b = await toBlob(c, 'image/webp', q);
    if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', q);
    return b;
  }
  function scaled(src, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  /** файл с телефона → { main, thumb } (Blob). Ошибка — файл не картинка или браузер не смог сжать */
  async function compress(file) {
    const im = await loadImg(file), w = im.naturalWidth, h = im.naturalHeight;
    if (!w || !h) throw new Error('img');
    let main = await encode(scaled(im, w, h, 1600), 0.8);
    if (main && main.size > 2.8 * 1024 * 1024) main = await encode(scaled(im, w, h, 1280), 0.6);
    const thumb = await encode(scaled(im, w, h, 400), 0.72);
    if (!main || !thumb || main.size > 3 * 1024 * 1024) throw new Error('encode');
    return { main, thumb };
  }

  window.MTU = { TZ, LOC, TOKEN_RE, LANG_KEY, ls, moves, ymdWarsaw, validYmd, dayDiff, fmtDate, fmtTime, fmtDT, addDays, whenText, countdown,
    pickLang, setLang, langSwitch, fontsReady, ICON, BOX_ORDER, boxRank, num2, boxPath, openViewer, media, floorText, reduce,
    copyText, toast, ibanNice, compress };
})();
