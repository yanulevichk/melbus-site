/*
 * MELBUS OS — общий клиент для всех приложений системы (бригада /app/, Пульт /team/, клиент /t/ и /b/).
 * Подключение: <script src="/os/api.js"></script> → window.MOS. Описание API сервера — docs/crm/API.md.
 *   MOS.api(method, path, body?)  — запрос к /api/os/<path>; ответ {ok:true,…}; ошибка — throw MOS.Err {status, code}
 *   MOS.meta()                    — справочники (комнаты, шаги, допы…) — кэш в памяти и localStorage (работает без сети)
 *   MOS.t(rec, lang)              — текст из записи {ru,pl,uk,en}
 *   MOS.zl(grosze, lang)          — «1 890 zł» (все суммы API — в грошах)
 *   MOS.esc(s), MOS.uuid(), MOS.qrSvg(text, opt) — экранирование, UUID, QR-код SVG (нужен /os/qrcode.js)
 */
(() => {
  'use strict';
  class Err extends Error {
    constructor(status, code) { super(code); this.status = status; this.code = code; }
  }
  async function api(method, path, body, opt = {}) {
    let r;
    try {
      r = await fetch(`/api/os/${path}`, {
        method, credentials: 'same-origin', signal: opt.signal,
        headers: { 'x-mos': '1', ...(body !== undefined && !(body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...(opt.headers || {}) },
        body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
      });
    } catch (e) { throw new Err(0, 'offline'); }
    let d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok || !d || d.ok === false) throw new Err(r.status, (d && d.error) || `http_${r.status}`);
    return d;
  }

  const META_KEY = 'mos-meta-v1';
  let metaP = null;
  function meta() {
    if (!metaP) metaP = api('GET', 'meta').then((m) => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { /* без хранилища */ } return m; })
      .catch((e) => { try { const m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); if (m) return m; } catch (x) { /* пусто */ } metaP = null; throw e; });
    return metaP;
  }

  const t = (rec, lang) => (rec == null ? '' : typeof rec === 'string' ? rec : rec[lang] || rec.pl || rec.ru || rec.en || '');
  const LOC = { ru: 'ru-RU', pl: 'pl-PL', uk: 'uk-UA', en: 'en-GB' };
  const zl = (gr, lang = 'pl', dec = false) => {
    const n = Number(gr || 0) / 100;
    // польский формат: пробел в тысячах (как на сайте), даже для 4 цифр
    const s = new Intl.NumberFormat(lang === 'pl' ? 'ru-RU' : LOC[lang] || 'ru-RU', { minimumFractionDigits: dec && n % 1 ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(n);
    return `${s.replace(/ /g, ' ')} zł`;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = crypto.getRandomValues(new Uint8Array(1))[0] % 16; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

  /** QR-код как SVG-строка (ошибкоустойчивость M). opt: { margin: 0, color: '#10161D' } */
  function qrSvg(text, opt = {}) {
    if (!window.qrcode) return '';
    const q = window.qrcode(0, opt.level || 'M');
    q.addData(text); q.make();
    const n = q.getModuleCount(), m = opt.margin ?? 0, size = n + m * 2;
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + m} ${y + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}" fill="${opt.color || '#10161D'}"/></svg>`;
  }

  /** язык: ?lang= → сохранённый → язык телефона → pl */
  function pickLang(key, def = 'pl') {
    const ok = ['pl', 'en', 'ru', 'uk'];
    const q = new URLSearchParams(location.search).get('lang');
    if (ok.includes(q)) { try { localStorage.setItem(key, q); } catch (e) { /* */ } return q; }
    try { const s = localStorage.getItem(key); if (ok.includes(s)) return s; } catch (e) { /* */ }
    const n = (navigator.language || '').slice(0, 2).toLowerCase();
    return ok.includes(n) ? n : n === 'ua' ? 'uk' : def;
  }

  window.MOS = { api, meta, t, zl, esc, uuid, qrSvg, pickLang, Err };
})();
