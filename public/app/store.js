/*
 * MELBUS Ekipa — слой данных приложения бригады (06.12.2026). API сервера — docs/crm/API.md.
 *   • кэш для работы без сети: я, справочники, список заказов, карточки заказов (IndexedDB «melbus-app», хранилище kv);
 *   • очередь действий (ev) и фото (ph) — каждое действие = событие с UUID с телефона; без сети копится, потом уходит пачкой;
 *   • на экране заказ = карточка с сервера + ещё не отправленные (и только что принятые) действия поверх (apply) — UI обновляется сразу;
 *   • синхронизация: при загрузке, при появлении сети, при возврате в приложение и каждые 20 с;
 *     события — пачками до 8 (сервер может обработать меньше и ответить more: true — остальное уходит следующим запросом),
 *     фото — отдельно от событий, сбой одного не держит остальные; повторы — с нарастающей паузой;
 *   • этап 2: данные экранов «Мой день», «Наличные», «Выходные», проверки буса (res) — тоже в кэше телефона.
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
    me: null, meta: null, list: null, jobs: {}, listErr: null,
    res: {},                             // часы, снаряжение, наличные, выходные, контакты фирмы: { имя: { data, t, by } }
    rejected: [],                        // действия, которые сервер не принял навсегда (показываем, пока не нажмут «Понятно»)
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
    const [me, list, meta, ids, rej] = await Promise.all([iget('kv', 'me'), iget('kv', 'list'), iget('kv', 'meta'), iget('kv', 'jobs'), iget('kv', 'rejected')]);
    S.me = me || null; S.list = list || null; S.meta = meta || null; S.rejected = Array.isArray(rej) ? rej : [];
    for (const n of Object.keys(RES)) { const c = await iget('kv', `res:${n}`); if (c && c.data && (!c.by || c.by === S.me?.id)) S.res[n] = c; }
    if (!S.meta) { try { S.meta = JSON.parse(localStorage.getItem('mos-meta-v1') || 'null'); } catch (e) { S.meta = null; } }
    for (const id of ids || []) { const j = await iget('kv', `job:${id}`); if (j) S.jobs[id] = j; }
    S.ev = (await iall('ev')).sort(bySeq);
    S.ph = (await iall('ph')).sort(bySeq);
    for (const x of [...S.ev, ...S.ph]) { x.nextT = 0; x.tries = 0; }   // паузы повторов — только на время одного запуска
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
    if (other) { S.list = null; S.jobs = {}; await dropRes(); await iput('kv', 'jobs', []); await iput('kv', 'list', null); }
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
    S.me = null; S.list = null; S.jobs = {};
    await Promise.all([iput('kv', 'me', null), iput('kv', 'list', null), iput('kv', 'jobs', []), dropRes()]);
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
    try { await refreshList(); if (S.listErr) { S.listErr = null; emit('data'); } } catch (e) {
      if (S.listErr !== (e.code || 'error')) { S.listErr = e.code || 'error'; emit('data'); }
      throw e;
    }
    for (const j of S.list.jobs) {
      const c = S.jobs[j.id];
      if (j.id === S.focus || !c || c.lang !== S.lang || Date.now() - c.t > 10 * 60e3) await refreshJob(j.id).catch(() => null);
    }
  }

  /* ---------- этап 2: часы, снаряжение буса, наличные, выходные, контакты фирмы (кэш — экран открывается и без сети) ---------- */
  const wDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  function hoursFrom() {
    // с понедельника этой недели или с 1-го числа — что раньше (нужны и неделя, и месяц)
    const td = S.list?.today || wDate();
    const d = new Date(`${td}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const mon = d.toISOString().slice(0, 10), first = `${td.slice(0, 7)}-01`;
    return mon < first ? mon : first;
  }
  const RES = { hours: () => `app/hours?from=${hoursFrom()}`, kit: () => 'app/kit', cash: () => 'app/cash', off: () => 'app/off', pub: () => 'public' };
  const resSt = {};
  /** загрузить и запомнить; не бросает ошибку — состояние (loading, error) читается через res(name) */
  function load(name, force) {
    const st = (resSt[name] ||= { loading: false, error: null, errT: 0, p: null });
    if (st.loading) return st.p;
    const cur = S.res[name];
    if (!force && cur && Date.now() - cur.t < 20e3) return Promise.resolve(cur.data);
    st.loading = true; emit('res', name);
    st.p = (async () => {
      try {
        const { ok, ...data } = await call('GET', RES[name]());
        S.res[name] = { data, t: Date.now(), by: name === 'pub' ? '' : S.me?.id || '' };
        st.error = null;
        await iput('kv', `res:${name}`, S.res[name]);
        return data;
      } catch (e) { st.error = e.code || 'error'; st.errT = Date.now(); return null; } finally { st.loading = false; emit('res', name); }
    })();
    return st.p;
  }
  const res = (name) => { const c = S.res[name], st = resSt[name] || {}; return { data: c ? c.data : null, t: c ? c.t : 0, loading: !!st.loading, error: st.error || null, errT: st.errT || 0 }; };
  async function dropRes() {
    for (const n of Object.keys(S.res)) if (n !== 'pub') { delete S.res[n]; await iput('kv', `res:${n}`, null); }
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
  /** мои действия этого вида, которые ещё в очереди (pending) или только что приняты сервером */
  const queued = (type) => overlay().filter((e) => e.type === type && e.by === S.me?.id).map((e) => ({ ...e, pending: S.ev.includes(e) }));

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
  const CHUNK = 8;                                        // сервер просит не больше 8 событий за запрос (docs/crm/API.md)
  const backoff = (n) => Math.min(300e3, 4000 * 2 ** Math.max(0, n - 1));   // 4 с, 8 с, 16 с … 5 мин
  let evWait = { n: 0, until: 0 };
  const sent = new Set();                                 // виды событий, принятых за этот проход (что перечитать с сервера)

  async function drop(e) { const i = S.ev.indexOf(e); if (i >= 0) S.ev.splice(i, 1); await idel('ev', e.id); }
  /** сервер отказал навсегда: действие убрано из очереди, человек видит причину на своём языке */
  function reject(e, code) {
    S.rejected.push({ id: e.id, type: e.type, job: e.job || null, code, box: e.p?.code || '', by: S.me?.id || '', at: new Date().toISOString() });
    S.rejected = S.rejected.slice(-30);
    iput('kv', 'rejected', S.rejected);
    emit('warn', { code, ev: e, photo: e.type === 'photo' });
  }
  async function clearRejected() { S.rejected = S.rejected.filter((x) => x.by !== S.me?.id); await iput('kv', 'rejected', S.rejected); emit('queue'); }

  /**
   * События: пачками до 8, по порядку внутри заказа. Ответ может быть короче пачки (more: true) — у чего нет ответа, остаётся
   * в очереди и уходит следующим запросом. Временная ошибка (error: 'server', 5xx) — повтор с нарастающей паузой.
   */
  async function pumpEvents() {
    for (let round = 0; round < 100; round++) {
      const now = Date.now();
      if (now < evWait.until) return;
      const stop = new Set(), ready = [];
      for (const e of S.ev.filter((x) => x.by === S.me.id).sort(bySeq)) {
        const lane = e.job || '-';
        if (stop.has(lane)) continue;
        // ждём координаты или паузу после сбоя — и всё, что идёт следом по этому же заказу (порядок действий важен)
        if ((e.hold && now - e.hold < 10000) || (e.nextT && now < e.nextT)) { stop.add(lane); continue; }
        ready.push(e);
        if (ready.length >= CHUNK) break;
      }
      if (!ready.length) return;
      S.sending = true; emit('queue');
      let r;
      try { r = await call('POST', 'app/sync', { events: ready.map(strip) }); } catch (e) {
        if (e.code !== 'offline' && e.status !== 401) { evWait.n++; evWait.until = Date.now() + backoff(evWait.n); }
        return;
      }
      const got = new Map((r.results || []).map((x) => [String(x.id).toLowerCase(), x]));
      let moved = 0;
      for (const e of ready) {
        const x = got.get(e.id);
        if (!x) continue;                                  // сервер до него не дошёл — остаётся в очереди
        if (!x.ok && x.error === 'server') { e.tries = (e.tries || 0) + 1; e.nextT = Date.now() + backoff(e.tries); continue; }
        await drop(e); moved++;
        if (x.ok) { S.acked.push({ ...e, ackT: Date.now() }); sent.add(e.type); } else reject(e, x.error || 'error');
      }
      bump(); emit('queue');
      if (moved) { evWait = { n: 0, until: 0 }; continue; }
      if (r.more) { evWait.n++; evWait.until = Date.now() + backoff(evWait.n); }   // сервер занят и не принял ничего — чуть позже
      return;
    }
  }
  const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  /** Фото уходят сами по себе: сбой одного не держит остальные и не держит события; повтор — с нарастающей паузой */
  async function pumpPhotos() {
    for (const rec of S.ph.filter((p) => !p.sent && p.by === S.me.id).sort(bySeq)) {
      if (!S.ph.includes(rec) || (rec.nextT && Date.now() < rec.nextT)) continue;
      S.sending = true; emit('queue');
      try {
        if (!rec.mainDone) {
          await call('PUT', `app/photo/${rec.id}?${qs({ job: rec.job, ...rec.q })}`, new Blob([rec.main.buf], { type: rec.main.type }));
          rec.mainDone = true;
          await iput('ph', rec.id, rec);
        }
        await call('PUT', `app/photo/${rec.id}?${qs({ job: rec.job, thumb: 1 })}`, new Blob([rec.thumb.buf], { type: rec.thumb.type }));
        rec.sent = true; rec.sentT = Date.now(); rec.main = null; rec.tries = 0; rec.nextT = 0;
        S.storageOff = false;
        await iput('ph', rec.id, rec);
        bump(); emit('queue');
      } catch (e) {
        if (e.code === 'offline' || e.status === 401) return;            // нет связи или вход — остальные тоже не уйдут
        if (e.code === 'storage_off') { S.storageOff = true; emit('queue'); return; }
        if (e.code === 'main_first') { rec.mainDone = false; await iput('ph', rec.id, rec); continue; }
        if (e.status === 429 || e.status >= 500 || !e.status) { rec.tries = (rec.tries || 0) + 1; rec.nextT = Date.now() + backoff(rec.tries); continue; }
        // ошибка навсегда (чужой заказ, слишком большой файл…) — убираем и показываем
        S.ph.splice(S.ph.indexOf(rec), 1); await idel('ph', rec.id); bump();
        reject({ id: rec.id, type: 'photo', job: rec.job, p: {} }, `photo_${e.code}`);
      }
    }
  }
  async function syncNow(force) {
    if (!S.me || S.needLogin) return;
    if (running) { again = true; return; }
    running = true;
    try {
      if (force) { evWait = { n: 0, until: 0 }; for (const x of [...S.ev, ...S.ph]) x.nextT = 0; }   // «Отправить сейчас» — без пауз
      S.acked = S.acked.filter((e) => Date.now() - e.ackT < 90e3);
      sent.clear();
      const oops = (e) => console.warn('sync', e);
      await Promise.all([pumpEvents().catch(oops), pumpPhotos().catch(oops)]);
      // что изменилось на сервере от наших действий — перечитать
      if (sent.has('van_check')) load('kit', true);
      if (sent.has('off_ask')) load('off', true);
      if (sent.has('payment') && S.res.cash) load('cash', true);
      if (S.res.hours && [...sent].some((x) => /^(day|break)_/.test(x))) load('hours', true);
      if (S.net) await refreshAll(force);
    } catch (e) {
      if (e.code !== 'offline' && e.status !== 401) console.warn('sync', e);
    } finally {
      running = false;
      S.sending = false;
      emit('queue');
      const waits = [evWait.until, ...S.ev.map((e) => e.nextT || 0), ...S.ph.filter((p) => !p.sent).map((p) => p.nextT || 0)].filter((x) => x > Date.now());
      if (again) { again = false; kick(400); } else if (waits.length) kick(Math.min(...waits) - Date.now() + 150);
    }
  }
  const pending = () => S.ev.filter((e) => e.by === S.me?.id).length + S.ph.filter((p) => !p.sent && p.by === S.me?.id).length;
  const pendingAll = () => S.ev.length + S.ph.filter((p) => !p.sent).length;

  addEventListener('online', () => { setNet(true); kick(100); });
  addEventListener('offline', () => setNet(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(100); });
  setInterval(() => { if (document.visibilityState !== 'hidden') syncNow(); }, 20000);

  window.AppStore = {
    S, boot, loadMe, setMe, loadMeta, forget, refreshList, refreshJob, refreshAll, load, res,
    jobView, times, queued, act, addPhoto, dropPhoto, photoSrc, photoLocal, compress, fromCanvas,
    syncNow, kick, pending, pendingAll, clearRejected,
    rejected: () => S.rejected.filter((x) => x.by === S.me?.id),
    on: (f) => { subs.add(f); return () => subs.delete(f); },
    me: () => S.me, meta: () => S.meta, list: () => S.list,
    setLang(l) { if (S.lang !== l) { S.lang = l; bump(); } },
    focus(id) { S.focus = id; },
    status: () => ({ net: S.net, sending: S.sending, storageOff: S.storageOff, pending: pending(), rejected: S.rejected.filter((x) => x.by === S.me?.id).length, listErr: S.listErr }),
    version: () => ver,
  };
})();
