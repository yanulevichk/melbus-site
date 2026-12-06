/*
 * MELBUS Ekipa — слой данных приложения бригады (06.12.2026). API сервера — docs/crm/API.md.
 *   • кэш для работы без сети: я, справочники, список заказов, карточки заказов (IndexedDB «melbus-app», хранилище kv);
 *   • очередь действий (ev) и фото (ph) — каждое действие = событие с UUID с телефона; без сети копится, потом уходит пачкой;
 *   • на экране заказ = карточка с сервера + ещё не отправленные (и только что принятые) действия поверх (apply) — UI обновляется сразу;
 *   • синхронизация: при загрузке, при появлении сети, при возврате в приложение и каждые 20 с.
 * Подключение: после /os/api.js. Наружу — window.AppStore.
 */
(() => {
  'use strict';
  const M = window.MOS;

  /* ---------- IndexedDB: три хранилища «ключ → значение»; без IndexedDB (старый Safari в приватном режиме) — память ---------- */
  const STORES = ['kv', 'ev', 'ph'];
  const mem = { kv: new Map(), ev: new Map(), ph: new Map() };
  let dbp = null;
  const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  function db() {
    if (!dbp) dbp = new Promise((res) => {
      try {
        const r = indexedDB.open('melbus-app', 1);
        r.onupgradeneeded = () => STORES.forEach((s) => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); });
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
        r.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  async function iget(s, k) {
    const d = await db();
    if (!d) return mem[s].get(k);
    try { return await rq(d.transaction(s).objectStore(s).get(k)); } catch (e) { return mem[s].get(k); }
  }
  function iwrite(s, fn) {
    return db().then((d) => new Promise((res) => {
      if (!d) { fn(null); res(); return; }
      try {
        const tx = d.transaction(s, 'readwrite');
        fn(tx.objectStore(s));
        tx.oncomplete = () => res();
        tx.onerror = tx.onabort = () => { fn(null); res(); };
      } catch (e) { fn(null); res(); }
    }));
  }
  const iput = (s, k, v) => iwrite(s, (st) => (st ? st.put(v, k) : mem[s].set(k, v)));
  const idel = (s, k) => iwrite(s, (st) => (st ? st.delete(k) : mem[s].delete(k)));
  async function iall(s) {
    const d = await db();
    if (!d) return [...mem[s].values()];
    try { return await rq(d.transaction(s).objectStore(s).getAll()); } catch (e) { return [...mem[s].values()]; }
  }

  /* ---------- состояние ---------- */
  const S = {
    me: null, meta: null, list: null, jobs: {}, hours: null,
    ev: [], ph: [], acked: [],          // acked — принятые сервером за последнюю минуту (пока не пришла свежая карточка)
    lang: 'pl', focus: null,             // focus — открытый заказ (обновляется при каждой синхронизации)
    net: navigator.onLine !== false, sending: false, storageOff: false, needLogin: false, lastRefresh: 0,
  };
  let ver = 0, seqN = Date.now();
  const memo = new Map();
  const bump = () => { ver++; memo.clear(); };
  const subs = new Set();
  const emit = (kind, x) => subs.forEach((f) => { try { f(kind, x); } catch (e) { console.error(e); } });
  const bySeq = (a, b) => a.seq - b.seq;
  const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
  const urls = new Map();   // id фото → blob:URL превью (локальные фото видны без сети)

  function setNet(on) { if (S.net !== on) { S.net = on; emit('net'); } }
  async function call(method, path, body) {
    try {
      const r = await M.api(method, path, body);
      setNet(true);
      return r;
    } catch (e) {
      if (e.code === 'offline') setNet(false);
      else setNet(true);
      if (e.status === 401 && S.me) { S.needLogin = true; emit('login'); }
      throw e;
    }
  }

  /* ---------- запуск: всё из телефона ---------- */
  async function boot() {
    const [me, list, meta, ids, hours] = await Promise.all([iget('kv', 'me'), iget('kv', 'list'), iget('kv', 'meta'), iget('kv', 'jobs'), iget('kv', 'hours')]);
    S.me = me || null; S.list = list || null; S.meta = meta || null; S.hours = hours || null;
    if (!S.meta) { try { S.meta = JSON.parse(localStorage.getItem('mos-meta-v1') || 'null'); } catch (e) { S.meta = null; } }
    for (const id of ids || []) { const j = await iget('kv', `job:${id}`); if (j) S.jobs[id] = j; }
    S.ev = (await iall('ev')).sort(bySeq);
    S.ph = (await iall('ph')).sort(bySeq);
    seqN = Math.max(seqN, ...S.ev.map((e) => e.seq), ...S.ph.map((p) => p.seq));
    // отправленные фото держим 3 дня (превью без сети), потом удаляем из телефона
    for (const p of S.ph.filter((x) => x.sent && Date.now() - (x.sentT || 0) > 3 * 864e5)) { S.ph.splice(S.ph.indexOf(p), 1); idel('ph', p.id); }
    try { navigator.storage?.persist?.(); } catch (e) { /* не страшно */ }
    bump();
  }

  async function loadMe() {
    const r = await call('GET', 'me');
    S.storageOff = r.storage === false;
    if (!r.me) {
      if (S.me) { S.needLogin = true; emit('login'); }
      return null;
    }
    await setMe(r.me);
    return r.me;
  }
  async function setMe(me) {
    const other = S.me && S.me.id !== me.id;
    S.me = me; S.needLogin = false;
    if (other) { S.list = null; S.jobs = {}; S.hours = null; await iput('kv', 'jobs', []); await iput('kv', 'list', null); }
    await iput('kv', 'me', me);
    bump(); emit('data');
  }
  async function loadMeta() {
    try { S.meta = await M.meta(); await iput('kv', 'meta', S.meta); bump(); emit('data'); } catch (e) { if (!S.meta) throw e; }
    return S.meta;
  }
  async function forget() {
    // выход: чужие данные с телефона убираем, очередь (с отметкой «чьё») остаётся до входа того же человека
    for (const id of Object.keys(S.jobs)) idel('kv', `job:${id}`);
    S.me = null; S.list = null; S.jobs = {}; S.hours = null;
    await Promise.all([iput('kv', 'me', null), iput('kv', 'list', null), iput('kv', 'jobs', []), iput('kv', 'hours', null)]);
    bump(); emit('data');
  }

  /* ---------- сервер → кэш ---------- */
  async function refreshList() {
    const r = await call('GET', 'app/jobs?days=7');
    const same = S.list && JSON.stringify([S.list.today, S.list.jobs, S.list.time]) === JSON.stringify([r.today, r.jobs || [], r.time || []]);
    S.list = { today: r.today, jobs: r.jobs || [], time: r.time || [], t: Date.now() };
    await iput('kv', 'list', S.list);
    // карточки заказов, которых больше нет в списке и которые старше 3 дней, — убираем
    const keep = new Set(S.list.jobs.map((j) => j.id));
    for (const id of Object.keys(S.jobs)) if (!keep.has(id) && Date.now() - S.jobs[id].t > 3 * 864e5) { delete S.jobs[id]; idel('kv', `job:${id}`); }
    await iput('kv', 'jobs', Object.keys(S.jobs));
    if (!same) { bump(); emit('data'); }   // без изменений — экран не перерисовываем (не мешаем нажатиям)
    return S.list;
  }
  async function refreshJob(id) {
    const r = await call('GET', `app/job/${encodeURIComponent(id)}?lang=${S.lang}`);
    if (!r.job) return null;
    const old = S.jobs[id];
    const same = old && old.lang === S.lang && JSON.stringify(old.job) === JSON.stringify(r.job);
    S.jobs[id] = { job: r.job, t: Date.now(), lang: S.lang };
    await iput('kv', `job:${id}`, S.jobs[id]);
    await iput('kv', 'jobs', Object.keys(S.jobs));
    if (!same) { bump(); emit('data', id); }
    return r.job;
  }
  async function refreshAll(force) {
    if (!force && Date.now() - S.lastRefresh < 15000) return;
    S.lastRefresh = Date.now();
    await refreshList();
    for (const j of S.list.jobs) {
      const c = S.jobs[j.id];
      if (j.id === S.focus || !c || c.lang !== S.lang || Date.now() - c.t > 10 * 60e3) await refreshJob(j.id).catch(() => null);
    }
  }
  async function loadHours(from) {
    const r = await call('GET', `app/hours?from=${from}`);
    S.hours = { from: r.from, days: r.days || [], total: r.total || 0, t: Date.now() };
    await iput('kv', 'hours', S.hours);
    emit('data');
    return S.hours;
  }

  /* ---------- действия: применить к карточке заказа (так же, как сделает сервер) ---------- */
  const BOX_ORDER = ['free', 'packed', 'loaded', 'unloaded', 'placed', 'unpacked'];
  const STAMP = { loaded: 'loaded_at', unloaded: 'unloaded_at', placed: 'placed_at', unpacked: 'placed_at' };
  function money(j) { j.total = Number(j.price || 0) + Number(j.extras_total || 0); j.due = Math.max(0, j.total - Number(j.paid || 0)); }
  function apply(j, e) {
    const p = e.p || {}, at = e.at;
    const stage = (n) => (j.stages || []).find((s) => s.stage === Number(n));
    switch (e.type) {
      case 'stage_start': {
        const s = stage(p.stage);
        if (s && s.status === 'todo') { s.status = 'active'; s.started_at = s.started_at || at; }
        if (s && ['booked', 'confirmed'].includes(j.status)) j.status = 'in_progress';
        break;
      }
      case 'stage_done': {
        const s = stage(p.stage);
        if (s) { s.status = 'done'; s.started_at = s.started_at || at; s.ended_at = s.ended_at || at; if (Array.isArray(p.checklist)) s.checklist = p.checklist; }
        if (Number(p.stage) === 10 && j.status === 'in_progress') { j.status = 'done'; j.done_at = j.done_at || at; }
        break;
      }
      case 'stage_skip': { const s = stage(p.stage); if (s && s.status !== 'done') { s.status = 'skipped'; s.ended_at = at; } break; }
      case 'stage_reopen': { const s = stage(p.stage); if (s) { s.status = 'active'; s.ended_at = null; } break; }
      case 'box_pack': {
        const code = String(p.code || '').toUpperCase();
        const boxes = (j.boxes ||= []);
        const b = boxes.find((x) => x.code === code);
        const room = p.room || b?.room || 'other';
        const next = () => Math.max(0, ...boxes.filter((x) => x.room === room && x.code !== code).map((x) => Number(x.num) || 0)) + 1;
        if (b) {
          if (b.room !== room || !b.num) { b.room = room; b.num = next(); }
          Object.assign(b, { contents: p.contents || null, fragile: p.fragile ? 1 : 0, first_night: p.first_night ? 1 : 0 });
          if (!b.status || b.status === 'free') b.status = 'packed';
          b.packed_at = b.packed_at || at;
        } else boxes.push({ code, room, num: next(), contents: p.contents || null, fragile: p.fragile ? 1 : 0, first_night: p.first_night ? 1 : 0, status: 'packed', packed_at: at, local: 1 });
        break;
      }
      case 'box_load': case 'box_unload': case 'box_place': case 'box_unpack': {
        const to = { box_load: 'loaded', box_unload: 'unloaded', box_place: 'placed', box_unpack: 'unpacked' }[e.type];
        const code = String(p.code || '').toUpperCase();
        const boxes = (j.boxes ||= []);
        let b = boxes.find((x) => x.code === code);
        // коробку мог упаковать коллега с другого телефона — показываем сразу, сервер проверит
        if (!b) { b = { code, room: null, num: null, status: 'packed', unknown: 1 }; boxes.push(b); }
        if (BOX_ORDER.indexOf(to) > BOX_ORDER.indexOf(b.status)) { b.status = to; b[STAMP[to]] = b[STAMP[to]] || at; if (to === 'loaded' && p.van) b.van_id = p.van; }
        break;
      }
      case 'item_step': { const it = (j.items || []).find((x) => x.id === p.item); if (it) it.step = Number(p.step); break; }
      case 'change_propose': {
        const ch = (j.changes ||= []);
        if (ch.some((c) => c.id === p.cid)) break;
        const ex = (S.meta?.extras || []).find((x) => x.id === p.extra);
        ch.push({ id: p.cid, extra_key: ex ? ex.id : null, title: ex ? M.t(ex.name, S.lang) : String(p.title || ''), qty: Number(p.qty) || 1,
          price: ex ? ex.price : Number(p.price) || 0, included: 0, status: 'proposed', created_at: at, proposed_by: e.by, local: 1 });
        break;
      }
      case 'change_sign': {
        const c = (j.changes || []).find((x) => x.id === p.cid);
        if (!c || c.status !== 'proposed') break;
        c.status = p.approve ? 'approved' : 'rejected'; c.approved_at = at; c.approved_via = 'signature'; c.approved_name = p.name || null; c.signature_photo = p.signature || null;
        if (p.approve) { j.extras_total = Number(j.extras_total || 0) + Number(c.price) * Number(c.qty); money(j); }
        break;
      }
      case 'change_done': { const c = (j.changes || []).find((x) => x.id === p.cid); if (c && c.status === 'approved') c.status = 'done'; break; }
      case 'incident': {
        const inc = (j.incidents ||= []);
        if (!inc.some((x) => x.id === p.iid)) inc.push({ id: p.iid, kind: p.kind, severity: p.severity, text: p.text, item_id: p.item || null, reported_at: at, local: 1 });
        break;
      }
      case 'payment': {
        const pay = (j.payments ||= []);
        if (pay.some((x) => x.id === p.pid)) break;
        pay.push({ id: p.pid, kind: p.kind || 'final', method: p.method, amount: Number(p.amount), status: 'paid', paid_at: at, local: 1 });
        j.paid = Number(j.paid || 0) + Number(p.amount); money(j);
        break;
      }
      case 'handover': {
        const s = stage(9);
        if (s) { s.status = 'done'; s.started_at = s.started_at || at; s.ended_at = s.ended_at || at; }
        if (['booked', 'confirmed', 'in_progress'].includes(j.status)) { j.status = 'done'; j.done_at = j.done_at || at; }
        if (p.rating) j.rating = p.rating;
        break;
      }
      default:
    }
  }
  function addPh(j, r) {
    const list = (j.photos ||= []);
    if (list.some((x) => x.id === r.id)) return;
    list.push({ id: r.id, stage: r.q.stage ? Number(r.q.stage) : null, kind: r.q.kind, box_code: r.q.box || null, item_id: r.q.item || null, has_thumb: 1, taken_at: r.q.at, local: r.sent ? 0 : 1 });
  }
  const overlay = () => [...S.acked, ...S.ev].sort(bySeq);

  /** заказ, каким его видит бригада сейчас: с сервера + действия из очереди */
  function jobView(id) {
    if (memo.has(id)) return memo.get(id);
    const b = S.jobs[id];
    if (!b) return null;
    const j = clone(b.job);
    for (const e of overlay()) if (e.job === id) apply(j, e);
    for (const r of S.ph) if (r.job === id) addPh(j, r);
    memo.set(id, j);
    return j;
  }
  /** мои отметки времени (со вчера): сервер + очередь, по порядку */
  function times() {
    const seen = new Set(), out = [];
    const add = (kind, at) => { const k = `${kind}|${at}`; if (!seen.has(k)) { seen.add(k); out.push({ kind, at }); } };
    for (const x of S.list?.time || []) add(x.kind, new Date(x.at).toISOString());
    for (const e of overlay()) if (e.by === S.me?.id && /^(day|break)_/.test(e.type)) add(e.type, e.at);
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }

  /* ---------- очередь ---------- */
  async function act(type, job, p = {}, opt = {}) {
    const ev = { id: M.uuid().toLowerCase(), type, job: job || null, at: new Date().toISOString(), p, by: S.me?.id || '', seq: ++seqN };
    if (opt.geo) ev.hold = Date.now();
    S.ev.push(ev); bump();
    await iput('ev', ev.id, ev);
    emit('queue');
    if (opt.geo) {
      geoFix().then(async (g) => {
        if (g) Object.assign(ev, g);
        delete ev.hold;
        if (S.ev.includes(ev)) await iput('ev', ev.id, ev);
        kick();
      });
    } else kick();
    return ev;
  }
  /** координаты — только в момент действия, не дольше 8 с; ошибка не мешает действию */
  function geoFix() {
    return new Promise((res) => {
      if (!navigator.geolocation) { res(null); return; }
      let done = false;
      const fin = (v) => { if (!done) { done = true; clearTimeout(tm); res(v); } };
      const tm = setTimeout(() => fin(null), 8000);
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => fin({ lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), acc: Math.round(pos.coords.accuracy) }),
          () => fin(null), { enableHighAccuracy: true, timeout: 7500, maximumAge: 60000 });
      } catch (e) { fin(null); }
    });
  }

  /* ---------- фото: сжатие на телефоне ---------- */
  function loadImg(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      im.src = url;
    });
  }
  const toBlob = (c, type, q) => new Promise((res) => { try { c.toBlob((b) => res(b), type, q); } catch (e) { res(null); } });
  /** WebP, если браузер его правда сделал (iOS Safari не умеет — тогда JPEG) */
  async function encode(c, q) {
    let b = await toBlob(c, 'image/webp', q);
    if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', q);
    return b;
  }
  function scaled(src, w, h, max, bg) {
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  async function blobsFrom(src, w, h, bg) {
    let main = await encode(scaled(src, w, h, 1600, bg), 0.8);
    if (main && main.size > 2.8 * 1024 * 1024) main = await encode(scaled(src, w, h, 1280, bg), 0.6);
    const thumb = await encode(scaled(src, w, h, 400, bg), 0.72);
    if (!main || !thumb) throw new Error('encode');
    return { main, thumb };
  }
  async function compress(file) {
    const im = await loadImg(file);
    return blobsFrom(im, im.naturalWidth, im.naturalHeight);
  }
  /** подпись (canvas) → картинка на белом фоне */
  const fromCanvas = (c) => blobsFrom(c, c.width, c.height, '#ffffff');

  async function addPhoto(q, blobs) {
    const id = M.uuid().toLowerCase();
    const rec = {
      id, job: q.job, by: S.me?.id || '', seq: ++seqN, t: Date.now(), mainDone: false, sent: false,
      q: { stage: q.stage || '', kind: q.kind || 'other', box: q.box || '', item: q.item || '', ...(q.incident ? { incident: q.incident } : {}), at: new Date().toISOString() },
      main: { buf: await blobs.main.arrayBuffer(), type: blobs.main.type }, thumb: { buf: await blobs.thumb.arrayBuffer(), type: blobs.thumb.type },
    };
    urls.set(id, URL.createObjectURL(blobs.thumb));
    S.ph.push(rec); bump();
    await iput('ph', id, rec);
    emit('queue'); kick();
    return id;
  }
  async function dropPhoto(id) {
    const r = S.ph.find((x) => x.id === id);
    if (!r || r.sent || r.mainDone) return false;
    S.ph.splice(S.ph.indexOf(r), 1); bump();
    await idel('ph', id);
    emit('queue');
    return true;
  }
  function photoSrc(id, big) {
    if (!big && urls.has(id)) return urls.get(id);
    const r = S.ph.find((x) => x.id === id);
    if (r) {
      const src = big && r.main ? r.main : r.thumb;
      if (src) { const u = URL.createObjectURL(new Blob([src.buf], { type: src.type })); if (!big) urls.set(id, u); return u; }
    }
    return `/api/os/media/${id}${big ? '' : '?thumb=1'}`;
  }
  const photoLocal = (id) => { const r = S.ph.find((x) => x.id === id); return !!(r && !r.sent && !r.mainDone); };

  /* ---------- отправка ---------- */
  let running = false, again = false, kickT = 0;
  function kick(delay = 300) { clearTimeout(kickT); kickT = setTimeout(() => syncNow(), delay); }
  const strip = (e) => ({ id: e.id, type: e.type, job: e.job, at: e.at, lat: e.lat, lng: e.lng, acc: e.acc, p: e.p });
  const STOP = { stop: true };

  async function drop(e) { S.ev.splice(S.ev.indexOf(e), 1); await idel('ev', e.id); }
  async function sendEvents() {
    for (;;) {
      const now = Date.now(), ready = [];
      for (const e of S.ev.filter((x) => x.by === S.me.id).sort(bySeq)) {
        if (e.hold && now - e.hold < 10000) break;   // ждём координаты (порядок действий важен)
        ready.push(e);
        if (ready.length >= 200) break;
      }
      if (!ready.length) return;
      S.sending = true; emit('queue');
      let r;
      try { r = await call('POST', 'app/sync', { events: ready.map(strip) }); } catch (e) { throw STOP; }
      const res = new Map((r.results || []).map((x) => [String(x.id).toLowerCase(), x]));
      let moved = false;
      for (const e of ready) {
        const x = res.get(e.id);
        if (!x || (!x.ok && x.error === 'server')) continue;   // временная ошибка сервера — повторим позже
        await drop(e);
        moved = true;
        if (x.ok) S.acked.push({ ...e, ackT: Date.now() });
        else emit('warn', { code: x.error, ev: e });
      }
      bump(); emit('queue');
      if (!moved) return;
    }
  }
  const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  async function sendPhotos() {
    for (const rec of S.ph.filter((p) => !p.sent && p.by === S.me.id).sort(bySeq)) {
      S.sending = true; emit('queue');
      try {
        if (!rec.mainDone) {
          await call('PUT', `app/photo/${rec.id}?${qs({ job: rec.job, ...rec.q })}`, new Blob([rec.main.buf], { type: rec.main.type }));
          rec.mainDone = true;
          await iput('ph', rec.id, rec);
        }
        await call('PUT', `app/photo/${rec.id}?${qs({ job: rec.job, thumb: 1 })}`, new Blob([rec.thumb.buf], { type: rec.thumb.type }));
        rec.sent = true; rec.sentT = Date.now(); rec.main = null;
        S.storageOff = false;
        await iput('ph', rec.id, rec);
        bump(); emit('queue');
      } catch (e) {
        if (e.code === 'storage_off') { S.storageOff = true; emit('queue'); return; }
        if (e.code === 'main_first') { rec.mainDone = false; await iput('ph', rec.id, rec); return; }
        if (e.code === 'offline' || e.status === 401 || e.status === 429 || e.status >= 500 || !e.status) return;
        // ошибка навсегда (чужой заказ, слишком большой файл…) — убираем и показываем
        S.ph.splice(S.ph.indexOf(rec), 1); await idel('ph', rec.id); bump();
        emit('warn', { code: `photo_${e.code}`, photo: rec });
      }
    }
  }
  async function syncNow(force) {
    if (!S.me || S.needLogin) return;
    if (running) { again = true; return; }
    running = true;
    try {
      S.acked = S.acked.filter((e) => Date.now() - e.ackT < 90e3);
      await sendEvents();
      await sendPhotos();
      await refreshAll(force);
    } catch (e) {
      if (e !== STOP && e.code !== 'offline' && e.status !== 401) console.warn('sync', e);
    } finally {
      running = false;
      S.sending = false;
      emit('queue');
      if (again) { again = false; kick(400); }
    }
  }
  const pending = () => S.ev.filter((e) => e.by === S.me?.id).length + S.ph.filter((p) => !p.sent && p.by === S.me?.id).length;
  const pendingAll = () => S.ev.length + S.ph.filter((p) => !p.sent).length;

  addEventListener('online', () => { setNet(true); kick(100); });
  addEventListener('offline', () => setNet(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(100); });
  setInterval(() => { if (document.visibilityState !== 'hidden') syncNow(); }, 20000);

  window.AppStore = {
    S, boot, loadMe, setMe, loadMeta, forget, refreshList, refreshJob, refreshAll, loadHours,
    jobView, times, act, addPhoto, dropPhoto, photoSrc, photoLocal, compress, fromCanvas,
    syncNow, kick, pending, pendingAll,
    on: (f) => { subs.add(f); return () => subs.delete(f); },
    me: () => S.me, meta: () => S.meta, list: () => S.list,
    setLang(l) { if (S.lang !== l) { S.lang = l; bump(); } },
    focus(id) { S.focus = id; },
    status: () => ({ net: S.net, sending: S.sending, storageOff: S.storageOff, pending: pending() }),
    version: () => ver,
  };
})();
