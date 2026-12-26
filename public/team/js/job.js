/*
 * Пульт MELBUS — карточка заказа #/job/<id>[/вкладка]: статус, дата и цена, бригада и бусы, адреса, шаги, фото (видимость клиенту),
 * коробки по комнатам, вещи, доп. работы, оплаты, происшествия, план / факт, журнал, ссылка на кабинет клиента (/t/).
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  let job = null;
  const enc = encodeURIComponent;
  const media = (id, thumb) => `/api/os/media/${enc(id)}${thumb ? '?thumb=1' : ''}`;

  /* ---------- кабинет клиента ---------- */
  const trackUrl = (j) => `${location.origin}/t/?lang=${enc(j.client?.lang || j.lang || 'pl')}#${j.track_token}`;
  const TRACK_MSG = {
    pl: (n, u) => `Dzień dobry${n ? ', ' + n : ''}! Tu MELBUS. Tutaj widać przebieg Twojej przeprowadzki: ekipa, kroki, kartony i zdjęcia — ${u}`,
    en: (n, u) => `Hello${n ? ' ' + n : ''}! MELBUS here. Follow your move here — crew, steps, boxes and photos: ${u}`,
    ru: (n, u) => `Здравствуйте${n ? ', ' + n : ''}! Это MELBUS. Здесь видно, как идёт ваш переезд: бригада, шаги, коробки и фото — ${u}`,
    uk: (n, u) => `Вітаємо${n ? ', ' + n : ''}! Це MELBUS. Тут видно, як іде ваш переїзд: бригада, кроки, коробки й фото — ${u}`,
  };
  const trackMsg = (j) => (TRACK_MSG[j.client?.lang] || TRACK_MSG.pl)(String(j.client?.name || '').split(' ')[0], trackUrl(j));

  /* ---------- шаги ---------- */
  function lane(j) {
    const by = Object.fromEntries(j.stages.map((s) => [s.stage, s]));
    return (T.S.meta?.stages || []).map((m) => {
      const s = by[m.n];
      const state = !s ? 'skip' : s.status === 'done' ? 'done' : s.status === 'active' ? 'now' : s.status === 'skipped' ? 'skip' : 'next';
      const small = !s ? 'не нужен' : s.status === 'done' ? `${T.time(s.started_at)}–${T.time(s.ended_at)}` : s.status === 'active' ? `идёт с ${T.time(s.started_at)}` : s.status === 'skipped' ? 'пропущен' : '—';
      return `<li class="ln ln--${state}"><span class="ln__n">${state === 'done' ? ico('check') : String(m.n).padStart(2, '0')}</span><b>${esc(MOS.t(m.t, 'ru'))}</b><small>${small}</small></li>`;
    }).join('');
  }

  /* ---------- план / факт: время и деньги — всем; себестоимость и прибыль — только владельцу (менеджеру сервер их не отдаёт) ---------- */
  function pf(j) {
    const p = j.pf || {}, plan = Number(p.plan_hours) || 0, fact = Number(p.fact_hours) || 0, fin = ['done', 'closed'].includes(j.status);
    const time = `<div><span>Время работы бригады (от первого до последнего шага)</span><b>${T.hours(fact)} <small>${plan ? `из ${T.hours(plan)} по плану` : 'план не задан'}</small></b>
      <div class="bar bar--pf ${plan && fact > plan * 1.1 ? 'bar--warn' : ''}"><i style="--p:${plan ? Math.min(1, fact / plan).toFixed(3) : 0}"></i></div></div>`;
    if (!T.has(p, 'profit')) return `<div class="pf">${time}<dl class="kv kv--tight"><div><dt>Людей в бригаде</dt><dd>${p.people || 0}</dd></div><div><dt>Бусов</dt><dd>${p.vans || 0}</dd></div><div><dt>Коробок</dt><dd>${p.boxes || 0}</dd></div>
      <div><dt>Сумма заказа с VAT</dt><dd>${T.zl(p.revenue)}</dd></div><div class="kv__sum"><dt>Оплачено</dt><dd>${T.zl(p.paid)}</dd></div></dl></div>`;
    const cost = Number(p.labour) + Number(p.material) + Number(p.fuel || 0) + Number(p.expenses || 0), net = Number(p.revenue_net);
    const margin = net ? Math.round((Number(p.profit) / net) * 100) : 0;
    return `<div class="pf">${time}
      <dl class="kv kv--tight"><div><dt>Люди: ${p.people || 0} × ${T.hours(fact)}</dt><dd>${T.zl(p.labour)}</dd></div>
        <div><dt>Коробки и материалы${p.material_fact ? ' (списано со склада)' : ` (примерно, ${p.boxes || 0} кор.)`}</dt><dd>${T.zl(p.material)}</dd></div>
        <div><dt>Топливо${j.route_km != null ? ` (${T.num(j.route_km)} км, ${p.vans || 1} ${T.plural(p.vans || 1, 'бус', 'буса', 'бусов')})` : ''}</dt><dd>${T.zl(p.fuel)}</dd></div>
        ${Number(p.expenses) ? `<div><dt>Расходы, записанные на заказ</dt><dd>${T.zl(p.expenses)}</dd></div>` : ''}
        <div class="kv__sum"><dt>Себестоимость</dt><dd>${T.zl(cost)}</dd></div><div><dt>Выручка с VAT</dt><dd>${T.zl(p.revenue)}</dd></div><div><dt>Выручка без VAT (23 %)</dt><dd>${T.zl(net)}</dd></div>
        <div class="kv__profit ${Number(p.profit) < 0 ? 'is-neg' : ''}"><dt>Прибыль${fin ? '' : ' (пока, заказ не закончен)'}</dt><dd>${T.zl(p.profit)} ${fin ? `<small>${margin} %</small>` : ''}</dd></div></dl>
      <p class="hint" style="margin:0">${p.material_fact ? 'Материалы — по списанию со склада.' : 'Материалы посчитаны примерно — спишите их на вкладке «Материалы», и цифра станет точной.'} Прибыль — от выручки без VAT.</p></div>`;
  }

  /* ---------- вкладки ---------- */
  const TABS = [['overview', 'Обзор'], ['photos', 'Фото'], ['boxes', 'Коробки'], ['items', 'Вещи'], ['extra', 'Доп. работы'], ['materials', 'Материалы'], ['money', 'Оплаты'], ['log', 'Журнал']];
  let mat = null, stockAll = [];
  const printUrl = (j, doc) => `/team/print.html#job=${enc(j.id)}&doc=${doc}`;
  const dec = (v) => { const x = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); if (!x) return 0; const n = Number(x); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const boxF = { room: 'all', st: 'all', q: '' };
  const JT = {};

  JT.overview = (j) => {
    const crew = j.crew || [];
    const incOpen = j.incidents.filter((x) => (x.status ? x.status !== 'done' : !x.resolved_at));
    const msgs = j.messages || [], msgNew = msgs.filter((m) => !m.seen_at).length, cs = j.client_stats || {};
    const included = j.changes.filter((c) => c.included);
    const vans = [...new Map(crew.filter((c) => c.van_id).map((c) => [c.van_id, c])).values()];
    return `<div class="cols cols--job"><div class="stack">
      <section class="card"><div class="card__h"><h2>Бригада</h2><button class="btn btn--s" type="button" data-crew>${ico('staff')}${crew.length ? 'Изменить' : 'Назначить'}</button></div>
        ${crew.length ? `<ul class="next">${crew.map((c) => `<li><span>${T.ava(c.name)}</span><div><p>${esc(c.name)}</p><small>${esc(T.role(c.role))}${c.van_name ? ` · ${esc(c.van_name)} <span class="mono">${esc(c.plate || '')}</span>` : ''}</small></div><a class="btn btn--s" href="${T.tel(c.phone)}" aria-label="Позвонить ${esc(c.name)}">${ico('phone')}</a></li>`).join('')}</ul>`
          : T.empty('Бригада не назначена. Нажмите «Назначить» — выберите людей, роли и бусы.', 'staff', 'empty--s')}
        <p class="hint">${j.crew_size || j.vans_needed ? `Нужно по расчёту: ${j.crew_size || '—'} чел., ${j.vans_needed || '—'} ${T.plural(j.vans_needed || 0, 'бус', 'буса', 'бусов')}. ` : ''}Назначено: ${crew.length} чел., ${vans.length} ${T.plural(vans.length, 'бус', 'буса', 'бусов')}.</p></section>
      ${msgs.length ? `<section class="card"><div class="card__h"><h2>Сообщения клиента</h2>${msgNew ? `<span class="cnt">${msgNew}</span>` : '<span class="muted">все прочитаны</span>'}</div><ul class="inc-l">${msgs.map((m) => `<li class="${m.seen_at ? 'is-ok' : ''}"><header><b>${esc(T.MSG_KIND[m.kind] || 'Сообщение')}${m.kind === 'reschedule' && m.date ? ` на ${esc(T.day(m.date, false))}` : ''}</b><small>${esc(T.dt(m.at))}</small></header>${m.text ? `<p>${esc(m.text)}</p>` : ''}
        <div class="facts facts--l">${m.seen_at ? `<small>Прочитано ${esc(T.dt(m.seen_at))}</small>` : `<button class="btn btn--s" type="button" data-seen="${esc(m.id)}">${ico('check')}Прочитано</button>`}${m.kind === 'reschedule' && m.date && m.date !== j.date && !m.seen_at ? `<button class="btn btn--s" type="button" data-resched="${esc(m.date)}" data-mid="${esc(m.id)}">Перенести на ${esc(T.dm(m.date))}</button>` : ''}</div></li>`).join('')}</ul>
        <p class="hint">Клиент пишет из своего кабинета. Ответьте звонком или сообщением — кнопки вверху.</p></section>` : ''}
      <section class="card"><div class="card__h"><h2>Происшествия и рекламации</h2><div class="acts">${incOpen.length ? `<span class="cnt">${incOpen.length}</span>` : ''}<button class="btn btn--s" type="button" data-inc-add>${ico('plus')}Добавить</button></div></div>
        ${j.incidents.length ? `<ul class="inc-l">${j.incidents.map((x) => `<li class="${x.status === 'done' ? 'is-ok' : ''}"><header><b>${esc(T.incident(x.kind))}${x.severity >= 3 ? ' · серьёзно' : ''}</b><span class="tags">${T.incSt(x.status || (x.resolved_at ? 'done' : 'new'))}</span></header>${x.text ? `<p>${esc(x.text)}</p>` : ''}
          <small>${esc(T.INC_SRC[x.source] || 'Бригада')}${T.staffBy(x.reported_by) ? `: ${esc(T.staffBy(x.reported_by).name)}` : ''} · ${esc(T.dt(x.reported_at))}${Number(x.amount) ? ` · компенсация ${T.zl(x.amount)}` : ''}${x.resolution ? ` · ${esc(x.resolution)}` : ''}</small>
          ${x.client_text ? `<small>Ответ клиенту: ${esc(x.client_text)}</small>` : ''}<div><button class="btn btn--s" type="button" data-inc="${esc(x.id)}">${x.status === 'done' ? 'Открыть' : 'Разобрать'}</button></div></li>`).join('')}</ul>`
          : T.empty('Всё прошло без происшествий. Если клиент пожалуется — нажмите «Добавить».', 'check', 'empty--s')}</section>
      <section class="card note-ed"><div class="card__h"><h2>Заметки для бригады</h2></div><form data-notes><textarea name="notes" maxlength="2000" aria-label="Заметки для бригады" placeholder="Домофон, хрупкое, особые вещи — бригада увидит в приложении">${esc(j.notes || '')}</textarea><footer><button class="btn" type="submit">Сохранить</button></footer></form></section>
      ${included.length ? `<section class="card"><div class="card__h"><h2>Входит в цену</h2><span class="muted">задачи бригаде</span></div><ul class="lines">${included.map((c) => `<li>${esc(c.title)}${c.qty > 1 ? ` × ${c.qty}` : ''}</li>`).join('')}</ul></section>` : ''}
    </div><div class="stack">
      <section class="card"><div class="card__h"><h2>План / факт</h2>${['done', 'closed'].includes(j.status) ? '<span class="st st--done">итог</span>' : j.status === 'in_progress' ? '<span class="st st--live">идёт</span>' : ''}</div>${pf(j)}</section>
      <section class="card"><div class="card__h"><h2>Кабинет клиента</h2></div>
        <p class="muted" style="margin-bottom:10px">Клиент видит шаги, бригаду, коробки и фото; соглашается на доп. работы. Язык — ${esc(T.LANGS[j.client?.lang] || j.client?.lang || '')}.</p>
        <div class="linkbox"><code>${esc(trackUrl(j))}</code><button class="btn btn--s" type="button" data-copy="${esc(trackUrl(j))}" data-copy-msg="Ссылка на кабинет скопирована">${ico('copy')}Копировать</button></div>
        <div class="facts facts--l" style="margin-top:10px">${j.client?.phone ? `<button class="btn btn--s" type="button" data-msg="wa" data-job="${esc(j.id)}" data-tpl="cabinet">${ico('chat')}Отправить клиенту</button>` : ''}<a class="btn btn--s" href="${esc(trackUrl(j))}" target="_blank" rel="noopener">${ico('eye')}Открыть как клиент</a></div></section>
      <section class="card"><div class="card__h"><h2>Сводка</h2></div><dl class="kv">
        <div><dt>План времени</dt><dd>${T.hours(j.plan_hours)}</dd></div><div><dt>Людей / бусов</dt><dd>${j.crew_size || '—'} / ${j.vans_needed || '—'}</dd></div>
        <div><dt>Коробок по плану</dt><dd>${j.boxes_planned || 0}</dd></div><div><dt>Оплата</dt><dd>${j.pay === 'hourly' ? 'по часам' : 'фиксированная'}</dd></div>
        ${j.client?.id ? `<div><dt>Клиент</dt><dd><a class="lnk" href="#/client/${enc(j.client.id)}">${cs.jobs ? `уже был: ${cs.jobs} ${T.plural(cs.jobs, 'заказ', 'заказа', 'заказов')}` : 'первый заказ'}</a></dd></div>` : ''}
        <div><dt>Telegram клиента</dt><dd>${j.client_tg ? 'подключён' : 'не подключён'}</dd></div>
        <div><dt>Создан</dt><dd>${esc(T.dt(j.created_at))}</dd></div><div><dt>Заявка</dt><dd>${j.lead_id ? `<a class="lnk mono" href="#/lead/${enc(j.lead_id)}">${esc(j.lead_id)}</a>` : '—'}</dd></div>
        ${j.rating ? `<div><dt>Оценка клиента</dt><dd>${'★'.repeat(j.rating)}${'☆'.repeat(5 - j.rating)}</dd></div>` : ''}${j.client_comment ? `<div style="grid-column:1/-1"><dt>Отзыв клиента</dt><dd>${esc(j.client_comment)}</dd></div>` : ''}
      </dl></section>
    </div></div>`;
  };

  const photoCap = (j, p) => {
    const parts = [T.PHOTO_KIND[p.kind] || p.kind];
    if (p.box_code) { const b = j.boxes.find((x) => x.code === p.box_code); parts.push(b ? `${p.box_code} · ${T.room(b.room).n} ${String(b.num || '').padStart(2, '0')}` : p.box_code); }
    if (p.item_id) { const it = j.items.find((x) => x.id === p.item_id); if (it) parts.push(it.name); }
    return parts.join(' · ');
  };
  const photoMeta = (p) => [p.stage ? T.stageName(p.stage) : '', T.staffBy(p.taken_by)?.name || '', T.dtFull(p.taken_at), p.lat != null ? `координаты ${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}` : ''].filter(Boolean).join(' · ');
  JT.photos = (j) => {
    if (!T.S.storage) return `<div class="banner banner--warn">${ico('alert')}<p>Хранилище фото (R2) не включено в Cloudflare — бригада не может загружать фото.</p></div>`;
    if (!j.photos.length) return T.empty('Фото появятся, когда бригада начнёт: подъезд, «до», коробки, «после», подпись.', 'cam');
    const by = new Map();
    j.photos.forEach((p, i) => { const k = p.stage || 0; if (!by.has(k)) by.set(k, []); by.get(k).push([p, i]); });
    return `<p class="hint">Переключатель «клиенту» — видно ли фото в кабинете клиента. Подпись, чек и одометр клиенту не показываются никогда.</p>
      ${[...by.entries()].sort((a, b) => a[0] - b[0]).map(([st, ps]) => `<section class="card"><div class="card__h"><h2>${st ? `${String(st).padStart(2, '0')} · ${esc(T.stageName(st))}` : 'Без шага'}</h2><span class="muted">${ps.length} фото</span></div><div class="ph-grid">
        ${ps.map(([p, i]) => { const priv = T.PHOTO_PRIVATE.includes(p.kind), vis = !!p.visible_to_client && !priv; return `<figure class="ph-t ${p.kind === 'damage' ? 'is-dmg' : ''} ${vis ? '' : 'is-hidden'}" style="margin:0"><button type="button" data-ph="${i}" aria-label="Открыть фото"><img src="${media(p.id, p.has_thumb)}" alt="${esc(photoCap(j, p))}" loading="lazy"></button><span class="ph-t__k">${esc(T.PHOTO_KIND[p.kind] || p.kind)}</span>
          <figcaption class="ph-t__b"><span>${esc(photoCap(j, p))}</span><small>${esc(T.staffBy(p.taken_by)?.name || '')} · ${esc(T.dt(p.taken_at))}</small>
          <label class="vis" ${priv ? 'aria-disabled="true" title="Этот тип фото клиенту не показывается"' : ''}><button type="button" class="tg ${vis ? 'on' : ''}" data-vis="${esc(p.id)}" aria-pressed="${vis}" ${priv ? 'disabled' : ''} aria-label="Показывать клиенту"><i></i></button>${priv ? 'только для нас' : vis ? 'клиенту видно' : 'клиенту скрыто'}</label></figcaption></figure>`; }).join('')}</div></section>`).join('')}`;
  };

  JT.boxes = (j) => {
    const RO = (T.S.meta?.rooms || []).map((r) => r.id);
    const ri = (r) => (RO.indexOf(r) < 0 ? 99 : RO.indexOf(r));
    const boxes = [...j.boxes].sort((a, b) => ri(a.room) - ri(b.room) || Number(a.num) - Number(b.num));
    if (!boxes.length) return T.empty(j.level === 1 ? 'В пакете «Бус с водителем» коробки не учитываем — грузит клиент.' : `Коробок пока нет. Бригада сканирует наклейки при упаковке${j.boxes_planned ? ` (по плану ${j.boxes_planned})` : ''}.`, 'boxes');
    const ix = (s) => T.BOX_ORDER.indexOf(s);
    const cnt = (s) => boxes.filter((b) => ix(b.status) >= ix(s)).length;
    const rooms = [...new Set(boxes.map((b) => b.room))];
    const phOf = (code) => j.photos.filter((p) => p.box_code === code);
    const list = boxes.filter((b) => (boxF.room === 'all' || b.room === boxF.room) && (boxF.st === 'all' || b.status === boxF.st)
      && (!boxF.q || [b.code, b.contents].some((x) => String(x || '').toLowerCase().includes(boxF.q.toLowerCase()))));
    const sts = ['packed', 'loaded', 'unloaded', 'placed', 'unpacked'].filter((s) => boxes.some((b) => b.status === s));
    return `<div class="bx-sum">${[['Упаковано', 'packed'], ['В бусе', 'loaded'], ['Выгружено', 'unloaded'], ['В комнатах', 'placed']].map(([t, s]) => `<div class="bx-k"><span>${t}</span><b>${cnt(s)}<small> / ${boxes.length}</small></b><div class="bar"><i style="--p:${(cnt(s) / boxes.length).toFixed(3)}"></i></div></div>`).join('')}</div>
      <div class="bx-rooms">${rooms.map((r) => { const R = T.room(r), n = boxes.filter((b) => b.room === r).length; return `<button class="room ${boxF.room === r ? 'on' : ''}" type="button" data-room="${esc(r)}"><i style="--c:${esc(R.c)}"></i>${esc(R.n)}<em>${n}</em></button>`; }).join('')}${boxF.room !== 'all' ? '<button class="room" type="button" data-room="all">Все комнаты</button>' : ''}</div>
      <div class="card card--flush"><div class="bx-tools"><label class="sf">${ico('search')}<input data-bq type="search" placeholder="Код MB-… или что внутри" value="${esc(boxF.q)}" aria-label="Найти коробку"></label>
        <div class="chips">${[['all', 'Все'], ...sts.map((s) => [s, T.BOX_ST[s]])].map(([k, t]) => `<button class="chip ${boxF.st === k ? 'on' : ''}" type="button" data-bst="${k}">${t}</button>`).join('')}</div></div>
      <div class="tw" data-btable><table class="tbl"><thead><tr><th>Код</th><th>Комната</th><th>№</th><th>Что внутри</th><th>Статус</th><th>Фото</th><th>Упакована</th><th>Бус</th></tr></thead><tbody>
      ${list.map((b) => { const R = T.room(b.room), ph = phOf(b.code), i = ix(b.status); return `<tr><td class="mono">${esc(b.code)}</td><td><span class="rtag"><i style="--c:${esc(R.c)}"></i>${esc(R.n)}</span></td><td>${String(b.num || '').padStart(2, '0')}</td>
        <td class="wrap">${esc(b.contents || '—')}${b.fragile ? ' <span class="st st--warn">хрупкое</span>' : ''}${b.first_night ? ' <span class="st st--ok">первая ночь</span>' : ''}</td>
        <td class="nowrap"><span class="dots3" aria-hidden="true">${['loaded', 'unloaded', 'placed'].map((s) => `<i class="${i >= ix(s) ? 'on' : ''}"></i>`).join('')}</span> <small>${esc(T.BOX_ST[b.status] || b.status)}</small></td>
        <td>${ph.length ? `<button class="thumb" type="button" data-lb="${media(ph[0].id)}" data-cap="${esc(`${b.code} · ${R.n} ${String(b.num || '').padStart(2, '0')}${b.contents ? ' · ' + b.contents : ''}`)}" data-meta="${esc(photoMeta(ph[0]))}"><img src="${media(ph[0].id, ph[0].has_thumb)}" alt="" loading="lazy">${ph.length > 1 ? `<em>${ph.length}</em>` : ''}</button>` : '—'}</td>
        <td class="nowrap">${b.packed_at ? esc(T.dt(b.packed_at)) : '—'}</td><td class="nowrap">${b.van_id ? esc(T.vanBy(b.van_id)?.name || '') : '—'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">Ничего не найдено</td></tr>'}</tbody></table></div></div>`;
  };

  JT.items = (j) => {
    if (!j.items.length) return T.empty(j.level === 1 ? 'В пакете «Бус с водителем» список вещей не ведём.' : 'Списка вещей нет — заказ создан без формы. Вещи бригада отметит на месте.', 'jobs');
    const totalMin = j.items.reduce((a, it) => a + Number(it.plan_min || 0), 0);
    return `<div class="card card--flush"><div class="tw"><table class="tbl"><thead><tr><th></th><th>Вещь</th><th class="r">Шт.</th><th>Разборка</th><th>Этап</th><th class="r">Норма</th><th>Фото</th></tr></thead><tbody>
      ${j.items.map((it) => { const n = it.stepNames?.length || 0, s = Number(it.step) || 0, ph = j.photos.filter((p) => p.item_id === it.id); return `<tr><td><img class="ico" src="/img/icons/${esc(it.icon)}.webp" alt="" loading="lazy" onerror="this.style.visibility='hidden'"></td>
        <td class="wrap"><b>${esc(it.name)}</b>${it.spec ? `<br><small class="muted">${esc(it.spec)}</small>` : ''}${it.cond && it.cond !== 'ok' ? ' <span class="st st--warn">старый шкаф</span>' : ''}</td><td class="r">${it.qty}</td><td>${it.asm ? 'да' : '—'}</td>
        <td class="nowrap"><span class="pipe" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i class="${k < s ? 'on' : ''} ${k === s - 1 ? 'last' : ''}"></i>`).join('')}</span> <small>${s ? esc(it.stepNames[s - 1]) : 'не начато'}</small></td>
        <td class="r">${it.plan_min ? `${it.plan_min} мин` : '—'}</td><td>${ph.length ? `<button class="thumb" type="button" data-lb="${media(ph[0].id)}" data-cap="${esc(it.name)}" data-meta="${esc(photoMeta(ph[0]))}"><img src="${media(ph[0].id, ph[0].has_thumb)}" alt="" loading="lazy">${ph.length > 1 ? `<em>${ph.length}</em>` : ''}</button>` : ''}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td></td><td>${j.items.length} ${T.plural(j.items.length, 'позиция', 'позиции', 'позиций')}</td><td class="r">${j.items.reduce((a, it) => a + Number(it.qty || 0), 0)}</td><td colspan="3" class="r">${T.num(Math.round(totalMin / 6) / 10)} чел.-ч по нормам</td><td></td></tr></tfoot></table></div></div>
      <p class="hint" style="margin-top:12px">Этапы вещей бригада отмечает в приложении. Нормы минут — из формулы цены.</p>`;
  };

  const xRow = (c) => {
    const [t, cls] = T.CHANGE_ST[c.status] || [c.status, 'mute'];
    const via = c.approved_via ? T.VIA[c.approved_via] || c.approved_via : '';
    const acts = c.status === 'proposed' ? `<button class="btn btn--s" type="button" data-cx="${esc(c.id)}" data-to="approved">${ico('check')}Согласовано по телефону</button><button class="btn btn--s" type="button" data-cx="${esc(c.id)}" data-to="rejected">Клиент отказался</button><button class="btn btn--s" type="button" data-cprice="${esc(c.id)}">${ico('edit')}Цена</button>`
      : c.status === 'approved' ? `<button class="btn btn--s" type="button" data-cx="${esc(c.id)}" data-to="done">${ico('check')}Сделано</button><button class="btn btn--s" type="button" data-cprice="${esc(c.id)}">${ico('edit')}Цена</button>`
        : c.status === 'rejected' ? `<button class="btn btn--s" type="button" data-cx="${esc(c.id)}" data-to="proposed">Предложить снова</button>` : '';
    return `<div class="xr"><div><b>${esc(c.title)}${c.qty > 1 ? ` × ${c.qty}` : ''}</b><small>${esc([T.staffBy(c.proposed_by)?.name, T.dt(c.created_at), via ? `согласовано: ${via}${c.approved_at ? ', ' + T.dt(c.approved_at) : ''}` : '', c.approved_name ? `подписал(а): ${c.approved_name}` : ''].filter(Boolean).join(' · '))}</small></div>
      <b class="xr__p">${T.zl(Number(c.price) * Number(c.qty || 1))}</b><span class="st st--${cls}">${t}</span>
      ${c.signature_photo ? `<div class="xr__sig"><img src="${media(c.signature_photo)}" alt="Подпись клиента" loading="lazy"><small>Подпись клиента до начала работы${c.approved_at ? ' · ' + esc(T.dtFull(c.approved_at)) : ''}</small></div>` : ''}
      ${acts ? `<div class="xr__act">${acts}</div>` : ''}</div>`;
  };
  JT.extra = (j) => {
    const list = j.changes.filter((c) => !c.included), inc = j.changes.filter((c) => c.included);
    const waiting = list.filter((c) => c.status === 'proposed');
    return `<div class="banner banner--info">${ico('sign')}<p>Любая доп. работа — только с согласия клиента <b>до начала</b>: подпись на телефоне бригадира, ссылка в кабинете клиента или звонок (отметьте «Согласовано по телефону»).</p></div>
      <section class="card"><div class="card__h"><h2>Доп. работы</h2><div class="acts">${waiting.length ? `<span class="st st--warn">ждут согласия: ${waiting.length}</span>` : ''}<button class="btn btn--s btn--tape" type="button" data-addx>${ico('plus')}Добавить</button></div></div>
        ${list.length ? list.map(xRow).join('') : T.empty('Доп. работ нет. Бригадир добавляет их в приложении, менеджер — здесь.', 'wrench', 'empty--s')}
        ${list.length ? `<p class="hint">Итого согласовано: <b>${T.zl(j.extras_total)}</b> — добавлено к цене заказа.</p>` : ''}</section>
      ${inc.length ? `<section class="card"><div class="card__h"><h2>Входит в оферту</h2><span class="muted">без доплаты</span></div><ul class="lines">${inc.map((c) => `<li>${esc(c.title)}${c.qty > 1 ? ` × ${c.qty}` : ''}</li>`).join('')}</ul></section>` : ''}`;
  };

  const SRC = { crew: 'сказал бригадир', boxes: 'коробки с наклейками', norm: 'по норме расхода' };
  JT.materials = () => {
    const m = mat;
    if (!m || m.error) return T.empty(m?.error ? T.errText(m.error) : 'Материалы не загрузились. Обновите страницу.', 'stock');
    const own = T.has(m, 'cost');
    const more = stockAll.filter((s) => s.active && !m.items.some((i) => i.item_id === s.id));
    const row = (i) => ({ c: [esc(i.name), `<input class="num-in" inputmode="decimal" data-mq="${esc(i.item_id)}" value="${esc(String(m.written ? i.written : i.qty).replace('.', ','))}" aria-label="${esc(i.name)} — сколько списать"><span class="unit">${esc(i.unit || '')}</span>`,
      i.src ? `<small class="muted">${SRC[i.src] || ''}: ${T.num(i.qty)}</small>` : '', Number(i.written) ? `${T.num(i.written)} ${esc(i.unit || '')}` : '—', ...(own ? [i.price ? T.zlc(i.price) : '—', Number(i.cost) ? T.zlc(i.cost) : '—'] : [])] });
    return `<div class="banner ${m.crew ? 'banner--ok' : 'banner--info'}">${ico(m.crew ? 'check' : 'info')}<p>${m.crew ? `<b>Бригадир сообщил расход</b> — ${esc(m.crew.by_name || '')}, ${esc(T.dt(m.crew.at))}. Проверьте числа и спишите со склада.` : '<b>Бригадир ещё не сообщал расход.</b> Числа ниже — расчёт по коробкам заказа и нормам. Поправьте, если знаете точнее.'}</p></div>
      <section class="card card--flush"><div class="card__h card__h--pad"><h2>Материалы на заказ</h2><span class="muted">коробок на заказе: ${m.boxes} · вещей: ${m.things}</span></div>
        <form data-mat novalidate>${m.items.length ? T.tbl([['Материал'], ['Списать', 'r'], ['Откуда число'], ['Уже списано', 'r'], ...(own ? [['Цена', 'r'], ['Списано на', 'r']] : [])], m.items.map(row), own ? { foot: ['Всего', '', '', '', '', T.zlc(m.cost)] } : {})
          : `<div style="padding:0 20px 6px">${T.empty('Для этого заказа списывать нечего: коробок с наклейками нет, нормы не заданы. Можно добавить позицию вручную.', 'stock', 'empty--s')}</div>`}
          <div data-mextra></div>
          <div class="tools" style="padding:12px 20px 0;margin:0">${more.length ? `<select data-madd aria-label="Добавить позицию со склада"><option value="">+ Добавить позицию со склада</option>${more.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${T.num(x.qty)} ${esc(x.unit || '')})</option>`).join('')}</select>` : ''}</div>
          <p class="ferr" data-ferr hidden role="alert" style="margin:12px 20px 0"></p>
          <div class="facts facts--l" style="padding:14px 20px 18px"><button class="btn btn--tape" type="submit">${ico('check')}${m.written ? 'Сохранить изменения' : 'Списать со склада'}</button></div></form>
        <p class="hint hint--pad">${m.written ? 'По заказу уже списано. Поправьте числа и сохраните снова — система сама досчитает разницу: лишнее вернёт на склад.' : 'В поле — сколько всего ушло на этот заказ. После списания остатки на складе уменьшатся, а прибыль заказа посчитается точно.'}</p></section>`;
  };

  JT.money = (j) => {
    const pays = j.payments;
    const depPaid = pays.filter((p) => p.kind === 'deposit' && p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0);
    return `<div class="cols cols--job"><div class="stack">
      <section class="card"><div class="card__h"><h2>Оплаты</h2><button class="btn btn--s btn--tape" type="button" data-pay>${ico('plus')}Добавить оплату</button></div>
        ${pays.length ? `<ul class="pays">${pays.map((p) => `<li class="${p.kind === 'refund' ? 'is-refund' : ''}"><div><b>${esc(T.PAY_KIND[p.kind] || p.kind)}</b><small>${esc(T.dt(p.paid_at))} · ${esc(T.PAY_METHOD[p.method] || p.method)}${p.ref ? ' · ' + esc(p.ref) : ''}${p.taken_by ? ' · ' + esc(T.staffBy(p.taken_by)?.name || '') : ''}</small></div><b>${p.kind === 'refund' ? '−' : ''}${T.zlc(p.amount)}</b><span class="st st--${p.status === 'paid' ? 'ok' : p.status === 'pending' ? 'live' : 'bad'}">${{ paid: 'получено', pending: 'ожидается', failed: 'не прошла', refunded: 'возвращено' }[p.status] || p.status}</span></li>`).join('')}</ul>`
          : T.empty('Оплат ещё не было. Задаток отмечайте здесь — заказ станет «Подтверждён».', 'finance', 'empty--s')}
        ${j.due > 0 && !['cancelled'].includes(j.status) ? `<ul class="pays"><li class="is-plan"><div><b>Остаток</b><small>в день переезда · терминал у бригады: BLIK, карта, наличные</small></div><b>${T.zlc(j.due)}</b><span class="st st--mute">к оплате</span></li></ul>` : ''}</section>
      <section class="card"><div class="card__h"><h2>Сумма заказа</h2></div><dl class="kv kv--tight">
        <div><dt>Цена (фиксированная, с VAT)</dt><dd>${T.zl(j.price)}</dd></div><div><dt>Доп. работы (согласованные)</dt><dd>${T.zl(j.extras_total)}</dd></div>
        <div class="kv__sum"><dt>Итого</dt><dd>${T.zl(j.total)}</dd></div><div><dt>Задаток по договорённости</dt><dd>${T.zl(j.deposit)}${j.deposit ? (depPaid >= j.deposit ? ' <span class="st st--ok">получен</span>' : ' <span class="st st--warn">не получен</span>') : ''}</dd></div>
        <div><dt>Оплачено</dt><dd>${T.zl(j.paid)}</dd></div><div class="kv__profit ${j.due > 0 ? '' : ''}"><dt>К оплате</dt><dd>${T.zl(j.due)}</dd></div></dl></section>
    </div><div class="stack"><section class="card"><div class="card__h"><h2>${T.isOwner() ? 'План / факт и прибыль' : 'План / факт'}</h2></div>${pf(j)}</section>
      <section class="card"><div class="card__h"><h2>Фактура</h2></div><p class="muted">Фактуры (KSeF) — следующий этап: выставляются через сервис фактур после оплаты остатка.</p></section></div></div>`;
  };

  JT.log = (j) => (j.events.length ? `<section class="card"><ul class="tl-ev">${j.events.map((e) => { const who = e.actor === 'client' ? 'Клиент' : e.actor_name || 'Система'; return `<li class="${e.error ? 'is-err' : ''} ${e.actor_name || e.actor === 'client' ? '' : 'is-sys'}"><time title="${esc(T.dtFull(e.at_client || e.at_server))}">${esc(T.dt(e.at_client || e.at_server))}</time>${e.actor === 'client' ? T.ava('Клиент', 'ava--s ava--cl') : e.actor_name ? T.ava(e.actor_name, 'ava--s') : T.ava('M', 'ava--s ava--sys')}<p>${T.who(who, T.eventText(e))}${e.error ? ` <span class="st st--bad">не принято: ${esc(e.error)}</span>` : ''}${e.lat != null ? ` <small class="muted">· ${Number(e.lat).toFixed(3)}, ${Number(e.lng).toFixed(3)}</small>` : ''}</p></li>`; }).join('')}</ul></section>`
    : T.empty('Событий пока нет.', 'clock'));

  /* ---------- страница ---------- */
  T.page('job', {
    title: () => (job ? `${job.id} · ${job.client?.name || ''}` : 'Заказ'),
    tabKey: (a) => a[0] || '',
    live: 60000,
    async render([id, tab0]) {
      const tab = TABS.some((t) => t[0] === tab0) ? tab0 : 'overview';
      const [r, m, st] = await Promise.all([T.api('GET', `crm/jobs/${enc(id)}`), tab === 'materials' ? T.api('GET', `crm/jobs/${enc(id)}/materials`).catch((e) => ({ error: e })) : null,
        tab === 'materials' ? T.api('GET', 'crm/stock').catch(() => ({ items: [] })) : null, T.dir()]);
      const j = (job = r.job);
      mat = m; stockAll = st?.items || [];
      const active = j.stages.find((s) => s.status === 'active');
      const crew = j.crew || [];
      const vans = [...new Set(crew.filter((c) => c.van_name).map((c) => `${c.van_name} ${c.plate || ''}`.trim()))];
      const count = { overview: (j.messages || []).filter((x) => !x.seen_at).length, photos: j.photos.length, boxes: j.boxes.length, items: j.items.length, extra: j.changes.filter((c) => !c.included).length, money: j.payments.length, log: j.events.length };
      const A = (a, k) => `<div class="adr"><i class="${k === 'B' ? 'b' : ''}">${k}</i><div><b>${esc(a?.address || 'адрес не указан')}</b>${a?.address ? `<small>${esc([T.floor(a), T.HOUSE[a.house || 0], T.DOOR[a.door || 0]].filter(Boolean).join(' · '))}</small>` : '<small>нажмите «Адреса», чтобы указать</small>'}${a?.access_notes ? `<small>${esc(a.access_notes)}</small>` : ''}${a?.client_note ? `<small><b style="display:inline;font-weight:600">Клиент:</b> ${esc(a.client_note)}</small>` : ''}</div></div>`;
      const depOk = j.payments.some((p) => p.kind === 'deposit' && p.status === 'paid');
      const fin = ['done', 'closed'].includes(j.status);
      return `<div class="jh">
        <div class="jh__top"><a href="#/jobs" class="back">${ico('back')}Заказы</a><div class="jh__st">${T.jobSt(j.status)}${active ? `<span class="stg stg--live">${esc(T.stageName(active.stage))}</span>` : ''}<button class="btn btn--s" type="button" data-status>Статус ▾</button></div></div>
        <div class="jh__main">
          <div><p class="jh__id"><span class="mono">${esc(j.id)}</span> · ${T.pkg(j.level)}${j.pay === 'hourly' ? ' · по часам' : ''} ${T.lang(j.client?.lang)}</p><h1 class="tl">${esc(j.client?.name || 'Клиент')}</h1>
            <p class="jh__when">${j.date ? `<b>${esc(T.dayLong(j.date))}</b>${T.rel(j.date) ? ` (${T.rel(j.date)})` : ''}` : '<span class="warn-t">дата не назначена</span>'}${j.window ? ` · ${esc(j.window)}` : ''}${j.client?.phone ? ` · <a class="lnk" href="${T.tel(j.client.phone)}">${esc(T.phone(j.client.phone))}</a>` : ''}</p>
            <p class="jh__crew">${crew.length ? `<span class="avs">${crew.map((c) => T.ava(c.name, '', `${c.name} — ${T.role(c.role)}`)).join('')}</span><span>${esc(crew.map((c) => c.name).join(', '))}<br><small>${vans.length ? esc(vans.join(', ')) : '<span class="warn-t">бус не назначен</span>'}</small></span>` : '<span class="warn-t">Бригада не назначена</span>'}</p></div>
          <div class="jh__price"><small>Итого · с VAT</small><b data-drum>${T.zl(j.total)}</b><span>${j.paid ? `оплачено ${T.zl(j.paid)}` : ''}${j.paid && j.due ? ' · ' : ''}${j.due ? `к оплате ${T.zl(j.due)}` : j.total ? ' · оплачен полностью' : ''}</span>${j.deposit && !depOk ? `<span class="warn-t">задаток ${T.zl(j.deposit)} не получен</span>` : ''}</div>
        </div>
        <div class="jh__rt">${A(j.from, 'A')}<div class="adr__line" aria-hidden="true"></div>${A(j.to, 'B')}</div>
        <div class="jh__act">
          <button class="btn" type="button" data-crew>${ico('staff')}Бригада и бусы</button>
          <button class="btn" type="button" data-edit>${ico('edit')}Дата, цена</button>
          <button class="btn" type="button" data-addr>${ico('route')}Адреса</button>
          ${T.contactBtns(j.client?.phone, { job: j.id })}
          <button class="btn" type="button" data-copy="${esc(trackUrl(j))}" data-copy-msg="Ссылка на кабинет клиента скопирована">${ico('link')}Кабинет клиента</button>
          <a class="btn" href="${printUrl(j, 'sheet')}" target="_blank" rel="noopener" data-doc="sheet">${ico('print')}Лист заказа</a>
          <a class="btn" href="${printUrl(j, 'protocol')}" target="_blank" rel="noopener" data-doc="protocol" ${fin ? '' : 'title="Появится после приёмки"'}>${ico('sign')}Протокол приёмки</a>
          ${!depOk && j.deposit && j.status === 'booked' ? `<button class="btn btn--tape" type="button" data-pay>${ico('finance')}Задаток получен</button>` : ''}
        </div>
      </div>
      <ol class="lane" aria-label="Шаги переезда">${lane(j)}</ol>
      <nav class="tabs" aria-label="Разделы заказа">${TABS.map(([k, t]) => `<a href="#/job/${enc(j.id)}${k === 'overview' ? '' : '/' + k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${t}${count[k] ? ` <em>${count[k]}</em>` : ''}</a>`).join('')}</nav>
      <div class="tabp" data-tab="${tab}">${JT[tab](j)}</div>`;
    },
    after() {
      const j = job; if (!j) return;
      const $ = T.$, $$ = T.$$;
      $$('[data-crew]').forEach((b) => b.addEventListener('click', () => T.crewModal(j.id, j)));
      $('[data-edit]')?.addEventListener('click', () => editJob(j));
      $('[data-addr]')?.addEventListener('click', () => editAddr(j));
      $('[data-status]')?.addEventListener('click', (e) => statusPop(j, e.currentTarget));
      $$('[data-pay]').forEach((b) => b.addEventListener('click', () => payModal(j)));
      $$('[data-inc]').forEach((b) => b.addEventListener('click', () => T.openIncident(b.dataset.inc)));
      $('[data-inc-add]')?.addEventListener('click', () => T.addIncident(j.id));
      $$('[data-seen]').forEach((b) => b.addEventListener('click', async () => { if (await T.act(b, () => T.api('POST', `crm/msgs/${enc(b.dataset.seen)}/seen`, {}), 'Отмечено прочитанным')) { T.counts(); T.refresh(); } }));
      $$('[data-resched]').forEach((b) => b.addEventListener('click', async () => {
        const d = b.dataset.resched;
        if (!(await T.confirm({ title: `Перенести переезд на ${esc(T.day(d, false))}?`, text: 'Бригада получит сообщение о новой дате. Клиенту подтвердите перенос сами — звонком или сообщением.', ok: 'Перенести' }))) return;
        if (await T.act(b, async () => { await T.api('PATCH', `crm/jobs/${enc(j.id)}`, { date: d }); await T.api('POST', `crm/msgs/${enc(b.dataset.mid)}/seen`, {}); }, `Переезд перенесён на ${esc(T.day(d, false))}`)) { T.counts(); T.refresh(); }
      }));
      // материалы
      const mf = $('[data-mat]');
      if (mf && mat && !mat.error) {
        const err = $('[data-ferr]', mf);
        $('[data-madd]', mf)?.addEventListener('change', (e) => {
          const it = stockAll.find((x) => x.id === e.target.value); if (!it) return;
          $('[data-mextra]', mf).insertAdjacentHTML('beforeend', `<div class="tools" style="padding:10px 20px 0;margin:0"><b style="flex:1 1 160px;min-width:0">${esc(it.name)}</b><span><input class="num-in" inputmode="decimal" data-mq="${esc(it.id)}" value="1" aria-label="${esc(it.name)} — сколько списать"><span class="unit">${esc(it.unit || '')}</span></span></div>`);
          e.target.querySelector(`option[value="${CSS.escape(it.id)}"]`).remove(); e.target.value = '';
        });
        mf.addEventListener('submit', async (e) => {
          e.preventDefault(); err.hidden = true;
          const items = $$('[data-mq]', mf).map((i) => ({ item_id: i.dataset.mq, qty: dec(i.value) }));
          if (items.some((i) => Number.isNaN(i.qty))) { err.textContent = 'Количество — цифрами, например 12 или 2,5.'; err.hidden = false; return; }
          if (!items.length) { err.textContent = 'Добавьте хотя бы одну позицию.'; err.hidden = false; return; }
          const btn = $('button[type=submit]', mf); btn.disabled = true;
          try { const r2 = await T.api('POST', `crm/jobs/${enc(j.id)}/materials`, { items }); T.toast(r2.moves ? `Склад обновлён: изменений — ${r2.moves}` : 'Числа совпадают со списанным — менять нечего'); T.refresh(); }
          catch (e2) { err.textContent = T.errText(e2); err.hidden = false; } finally { if (btn.isConnected) btn.disabled = false; }
        });
      }
      $('[data-notes]')?.addEventListener('submit', async (e) => { e.preventDefault(); await T.act($('button', e.target), () => T.api('PATCH', `crm/jobs/${enc(j.id)}`, { notes: e.target.notes.value }), 'Заметки сохранены — бригада увидит их в приложении'); });
      // фото
      const list = j.photos.map((p) => ({ src: media(p.id), cap: photoCap(j, p), meta: photoMeta(p) }));
      $$('[data-ph]').forEach((b) => b.addEventListener('click', () => T.lightbox(list, +b.dataset.ph)));
      $$('[data-vis]').forEach((b) => b.addEventListener('click', async () => {
        const on = !b.classList.contains('on');
        b.disabled = true;
        try {
          await T.api('PATCH', `crm/photos/${enc(b.dataset.vis)}`, { visible_to_client: on });
          const p = j.photos.find((x) => x.id === b.dataset.vis); if (p) p.visible_to_client = on ? 1 : 0;
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
          b.closest('.ph-t').classList.toggle('is-hidden', !on);
          b.parentElement.lastChild.textContent = on ? 'клиенту видно' : 'клиенту скрыто';
          T.toast(on ? 'Фото видно клиенту' : 'Фото скрыто от клиента');
        } catch (e) { T.fail(e); } finally { b.disabled = false; }
      }));
      // коробки
      const reBoxes = () => { const tp = $('.tabp'); tp.innerHTML = JT.boxes(j); bindBoxes(); };
      const bindBoxes = () => {
        $$('[data-room]').forEach((b) => b.addEventListener('click', () => { boxF.room = boxF.room === b.dataset.room ? 'all' : b.dataset.room; reBoxes(); }));
        $$('[data-bst]').forEach((b) => b.addEventListener('click', () => { boxF.st = b.dataset.bst; reBoxes(); }));
        const q = $('[data-bq]');
        q?.addEventListener('input', () => { boxF.q = q.value; clearTimeout(q._t); q._t = setTimeout(() => { const pos = q.selectionStart; reBoxes(); const n = $('[data-bq]'); n.focus(); n.setSelectionRange(pos, pos); }, 200); });
      };
      if ($('.tabp')?.dataset.tab === 'boxes') bindBoxes();
      // доп. работы
      $('[data-addx]')?.addEventListener('click', () => addChange(j));
      $$('[data-cx]').forEach((b) => b.addEventListener('click', async () => {
        const to = b.dataset.to;
        if (to === 'approved' && !(await T.confirm({ title: 'Клиент согласился по телефону?', text: 'Сумма добавится к заказу, бригада увидит, что работу можно делать.', ok: 'Да, согласовано' }))) return;
        if (await T.act(b, () => T.api('PATCH', `crm/changes/${enc(b.dataset.cx)}`, { status: to }), { approved: 'Согласовано — сумма добавлена к заказу', rejected: 'Отмечено: клиент отказался', done: 'Отмечено сделанным', proposed: 'Снова ждёт согласия клиента' }[to])) T.refresh();
      }));
      $$('[data-cprice]').forEach((b) => b.addEventListener('click', () => {
        const c = j.changes.find((x) => x.id === b.dataset.cprice);
        T.formModal({ title: 'Цена доп. работы', sub: esc(c.title) + (c.qty > 1 ? ` × ${c.qty} — цена за единицу.` : ''),
          body: `<label class="fld fld--zl"><span>Цена с VAT</span><input name="price" inputmode="decimal" value="${T.zlInput(c.price)}" required></label>`,
          onSubmit: async (d) => { const p = T.parseZl(d.price); if (p == null || Number.isNaN(p)) T.bad('Укажите цену цифрами.'); await T.api('PATCH', `crm/changes/${enc(c.id)}`, { price: p }); T.toast('Цена сохранена'); T.refresh(); } });
      }));
    },
  });

  /* ---------- окна заказа ---------- */
  function statusPop(j, btn) {
    T.pop(btn, `<p class="pop__h">Статус заказа</p>${Object.entries(T.JOB_ST).map(([k, [t]]) => `<button type="button" data-js="${k}" ${k === j.status ? 'disabled' : ''}>${t}</button>`).join('')}`, (p) => {
      T.$$('[data-js]', p).forEach((b) => b.addEventListener('click', async () => {
        T.closePop();
        const to = b.dataset.js;
        if (to === 'cancelled' && !(await T.confirm({ title: 'Отменить заказ?', text: 'Заказ пропадёт из расписания и приложения бригады. Задаток верните отдельно (оплата «Возврат»).', ok: 'Отменить заказ', no: 'Не отменять', danger: true }))) return;
        if (await T.act(null, () => T.api('PATCH', `crm/jobs/${enc(j.id)}`, { status: to }), `Статус: ${T.JOB_ST[to][0]}`)) T.refresh();
      }));
    });
  }

  function editJob(j) {
    T.formModal({
      title: 'Дата, время и цена', cols: 'form--2',
      body: `<label class="fld"><span>Дата переезда</span><input name="date" type="date" value="${esc(j.date || '')}"></label>
        <label class="fld"><span>Время приезда</span><input name="window" maxlength="40" value="${esc(j.window || '')}" list="windows" placeholder="8:00–9:00"></label>
        <label class="fld fld--zl"><span>Цена (с VAT)</span><input name="price" inputmode="decimal" value="${T.zlInput(j.price)}"></label>
        <label class="fld fld--zl"><span>Задаток</span><input name="deposit" inputmode="decimal" value="${T.zlInput(j.deposit)}"></label>
        <label class="fld"><span>Людей нужно</span><input name="crew_size" type="number" min="1" max="20" value="${esc(j.crew_size || '')}"></label>
        <label class="fld"><span>Бусов нужно</span><input name="vans_needed" type="number" min="1" max="10" value="${esc(j.vans_needed || '')}"></label>
        <label class="fld"><span>План, часов</span><input name="plan_hours" inputmode="decimal" value="${esc(j.plan_hours ?? '')}"></label>
        <label class="fld"><span>Коробок по плану</span><input name="boxes_planned" type="number" min="0" max="500" value="${esc(j.boxes_planned ?? 0)}"></label>
        ${T.windowsList()}
        <p class="wide muted">Цена — фиксированная, которую принял клиент. Если меняете — только с его согласия.</p>`,
      onSubmit: async (d) => {
        const b = {};
        if ((d.date || null) !== (j.date || null)) b.date = d.date || null;
        if ((d.window || '') !== (j.window || '')) b.window = d.window;
        const price = T.parseZl(d.price), dep = T.parseZl(d.deposit);
        if (Number.isNaN(price) || Number.isNaN(dep)) T.bad('Суммы — только цифры, например 1890 или 1890,50.');
        if (price != null && price !== Number(j.price)) b.price = price;
        if ((dep ?? 0) !== Number(j.deposit)) b.deposit = dep ?? 0;
        if ((dep ?? 0) > (price ?? Number(j.price))) T.bad('Задаток больше цены.');
        for (const k of ['crew_size', 'vans_needed', 'boxes_planned']) if (d[k] !== '' && Number(d[k]) !== Number(j[k] ?? '')) b[k] = Number(d[k]);
        if (d.plan_hours !== '' && Number(d.plan_hours.replace(',', '.')) !== Number(j.plan_hours)) b.plan_hours = Number(d.plan_hours.replace(',', '.'));
        if (!Object.keys(b).length) return;
        await T.api('PATCH', `crm/jobs/${enc(j.id)}`, b);
        T.toast('Заказ сохранён'); T.refresh();
      },
    });
  }

  function editAddr(j) {
    T.formModal({
      title: 'Адреса', wide: true, cols: 'form--1',
      body: `${T.addrFields('from', j.from || {})}${T.addrFields('to', j.to || {})}`,
      onSubmit: async (d) => { await T.api('PUT', `crm/jobs/${enc(j.id)}/addresses`, { from: T.addrFrom(d, 'from'), to: T.addrFrom(d, 'to') }); T.toast('Адреса сохранены'); T.refresh(); },
    });
  }

  function payModal(j) {
    const depPaid = j.payments.filter((p) => p.kind === 'deposit' && p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0);
    const kind0 = j.deposit && depPaid < j.deposit ? 'deposit' : 'final';
    const suggest = (k) => (k === 'deposit' ? Math.max(0, j.deposit - depPaid) || j.deposit : k === 'final' ? j.due : k === 'extra' ? j.extras_total : 0);
    const inn = T.formModal({
      title: 'Оплата', sub: `${esc(j.id)} · итого ${T.zl(j.total)} · оплачено ${T.zl(j.paid)} · к оплате ${T.zl(j.due)}`, cols: 'form--2',
      body: `<label class="fld"><span>За что</span><select name="kind">${Object.entries(T.PAY_KIND).map(([k, t]) => `<option value="${k}" ${k === kind0 ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="fld"><span>Способ</span><select name="method">${Object.entries(T.PAY_METHOD).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
        <label class="fld fld--zl"><span>Сумма</span><input name="amount" inputmode="decimal" value="${T.zlInput(suggest(kind0))}" required></label>
        <label class="fld"><span>Номер операции, заметка</span><input name="ref" maxlength="80" placeholder="необязательно"></label>
        <p class="wide muted">Задаток переводит заказ в «Подтверждён». Возврат уменьшает оплаченную сумму.</p>`,
      submit: 'Записать оплату',
      onSubmit: async (d) => {
        const amount = T.parseZl(d.amount);
        if (!amount || Number.isNaN(amount)) T.bad('Укажите сумму больше нуля.');
        await T.api('POST', `crm/jobs/${enc(j.id)}/payments`, { kind: d.kind, method: d.method, amount, ref: d.ref });
        T.toast(`${T.PAY_KIND[d.kind]} ${T.zlc(amount)} записан${d.kind === 'deposit' ? ' · заказ подтверждён' : ''}`); T.refresh();
      },
    });
    const kind = T.$('[name=kind]', inn), amt = T.$('[name=amount]', inn);
    kind.addEventListener('change', () => { amt.value = T.zlInput(suggest(kind.value)); });
  }

  /** оплата из любого места Пульта: по номеру заказа или по карточке */
  T.payModal = async (j) => { try { if (typeof j === 'string') j = (await T.api('GET', `crm/jobs/${enc(j)}`)).job; } catch (e) { T.fail(e); return; } payModal(j); };

  function addChange(j) {
    const ex = T.S.meta?.extras || [];
    const inn = T.formModal({
      title: 'Доп. работа', sub: 'Клиент согласует в своём кабинете по ссылке. Если уже согласовал по телефону — отметьте галочку.', cols: 'form--2',
      body: `<label class="fld wide"><span>Из каталога</span><select name="cat"><option value="">Своя работа</option>${ex.map((e) => `<option value="${esc(e.id)}">${esc(MOS.t(e.name, 'ru'))} — ${T.zl(e.price)}${e.unit ? ' ' + esc(MOS.t(e.unit, 'ru')) : ''}</option>`).join('')}</select></label>
        <label class="fld wide"><span>Что сделать</span><input name="title" maxlength="120" required placeholder="Например: поднять пианино на 4 этаж"></label>
        <label class="fld fld--zl"><span>Цена за единицу (с VAT)</span><input name="price" inputmode="decimal" required></label>
        <label class="fld"><span>Количество</span><input name="qty" type="number" min="1" max="50" value="1"></label>
        <label class="chk wide"><input type="checkbox" name="phone_ok">Клиент уже согласовал по телефону</label>`,
      submit: 'Добавить',
      onSubmit: async (d) => {
        const price = T.parseZl(d.price);
        if (!d.title) T.bad('Опишите работу.');
        if (price == null || Number.isNaN(price)) T.bad('Укажите цену цифрами.');
        await T.api('POST', `crm/jobs/${enc(j.id)}/changes`, { title: d.title, price, qty: Math.max(1, Math.min(50, parseInt(d.qty, 10) || 1)), phone_ok: d.phone_ok });
        T.toast(d.phone_ok ? 'Доп. работа добавлена и согласована' : 'Доп. работа добавлена — ждёт согласия клиента'); T.refresh();
      },
    });
    const cat = T.$('[name=cat]', inn);
    cat.addEventListener('change', () => { const e = ex.find((x) => x.id === cat.value); if (e) { T.$('[name=title]', inn).value = MOS.t(e.name, 'ru'); T.$('[name=price]', inn).value = T.zlInput(e.price); } });
  }

  /* ---------- бригада и бусы ---------- */
  T.crewModal = async (id, j) => {
    let busy = {}, vbusy = {};
    try {
      await T.dir(true);
      if (!j) j = (await T.api('GET', `crm/jobs/${enc(id)}`)).job;
      if (j.date) {
        const s = await T.api('GET', `crm/schedule?from=${j.date}&to=${j.date}`);
        for (const a of s.assignments) if (a.job_id !== j.id) { busy[a.staff_id] = a.job_id; if (a.van_id) vbusy[a.van_id] = a.job_id; }
      }
    } catch (e) { T.fail(e); return; }
    const staff = (T.S.staff || []).filter((s) => s.active || j.crew.some((c) => c.staff_id === s.id));
    const crewSt = staff.filter((s) => T.CREW_ROLES.includes(s.role)), office = staff.filter((s) => !T.CREW_ROLES.includes(s.role));
    const vans = (T.S.vans || []).filter((v) => v.active || j.crew.some((c) => c.van_id === v.id));
    let rows = j.crew.map((c) => ({ staff_id: c.staff_id, role: c.role, van_id: c.van_id || '' }));
    if (!rows.length) rows = Array.from({ length: Math.max(1, Math.min(6, j.crew_size || 2)) }, (_, i) => ({ staff_id: '', role: i === 0 ? 'lead' : 'mover', van_id: '' }));
    const opt = (s) => `<option value="${esc(s.id)}">${esc(s.name)} · ${esc(T.role(s.role))}${busy[s.id] ? ` — занят: ${esc(busy[s.id])}` : ''}</option>`;
    const row = (r, i) => `<div class="crew-ed__r" data-i="${i}">
      <select data-f="staff_id" aria-label="Сотрудник"><option value="">— выберите —</option>${crewSt.length ? `<optgroup label="Бригада">${crewSt.map(opt).join('')}</optgroup>` : ''}${office.length ? `<optgroup label="Офис">${office.map(opt).join('')}</optgroup>` : ''}</select>
      <select data-f="role" aria-label="Роль">${T.CREW_ROLES.map((k) => `<option value="${k}">${esc(T.role(k))}</option>`).join('')}</select>
      <select data-f="van_id" aria-label="Бус"><option value="">без буса</option>${vans.map((v) => `<option value="${esc(v.id)}">${esc(v.name)} · ${esc(v.plate)}${vbusy[v.id] ? ` — ${esc(vbusy[v.id])}` : ''}</option>`).join('')}</select>
      <button class="ib" type="button" data-rm aria-label="Убрать">${ico('x')}</button>${r.staff_id && busy[r.staff_id] ? `<p class="crew-ed__busy">В этот день уже на заказе ${esc(busy[r.staff_id])}</p>` : ''}</div>`;
    const inn = T.formModal({
      title: 'Бригада и бусы', wide: true,
      sub: `${esc(j.id)} · ${j.date ? esc(T.day(j.date)) : 'без даты'}${j.window ? ', ' + esc(j.window) : ''}${j.crew_size || j.vans_needed ? ` · нужно ${j.crew_size || '—'} чел., ${j.vans_needed || '—'} ${T.plural(j.vans_needed || 0, 'бус', 'буса', 'бусов')}` : ''}`,
      body: `${staff.length ? '' : '<p class="ferr">Сотрудников ещё нет — добавьте их в разделе «Сотрудники».</p>'}
        <div class="crew-ed"><div class="crew-ed__h"><span>Сотрудник</span><span>Роль</span><span>Бус</span><span></span></div><div data-rows></div>
        <div><button class="btn btn--s" type="button" data-add>${ico('plus')}Ещё человек</button></div></div>
        <p class="muted">Бригада увидит заказ в приложении. Бригадир отмечает шаги, подпись клиента и оплату.</p>`,
      submit: 'Сохранить бригаду', focus: false,
      onSubmit: async () => {
        sync();
        const list = rows.filter((r) => r.staff_id);
        const ids = list.map((r) => r.staff_id);
        if (new Set(ids).size !== ids.length) T.bad('Один человек выбран дважды.');
        const res = await T.api('PUT', `crm/jobs/${enc(j.id)}/crew`, { crew: list.map((r) => ({ staff_id: r.staff_id, role: r.role, van_id: r.van_id || null })) });
        T.toast(list.length ? `Бригада сохранена: ${list.length} чел.` : 'Бригада снята с заказа');
        const c = T.cur(); if (c && ['job', 'today', 'schedule', 'jobs'].includes(c.page)) T.refresh();
        const warn = res.warnings || [];
        if (warn.length) {
          T.closeModal();
          const w = T.modal(`<h3>Бригада сохранена, но проверьте</h3><p class="muted">Система ничего не запретила — решать вам. Вот что стоит учесть:</p>
            <ul class="warns" data-warns>${warn.map((x) => `<li>${ico('alert')}<span>${esc(x.text || '')}</span></li>`).join('')}</ul>
            <div class="facts"><button class="btn" type="button" data-again>Изменить бригаду</button><button class="btn btn--tape" type="button" data-fine>Понятно, оставить так</button></div>`, { focus: false });
          T.$('[data-fine]', w).onclick = T.closeModal;
          T.$('[data-again]', w).onclick = () => { T.closeModal(); T.crewModal(j.id); };
          return false;
        }
      },
    });
    const box = T.$('[data-rows]', inn);
    const sync = () => { T.$$('.crew-ed__r', box).forEach((el) => { const r = rows[+el.dataset.i]; T.$$('[data-f]', el).forEach((s) => { r[s.dataset.f] = s.value; }); }); };
    const draw = () => {
      box.innerHTML = rows.map(row).join('');
      T.$$('.crew-ed__r', box).forEach((el) => {
        const r = rows[+el.dataset.i];
        T.$$('[data-f]', el).forEach((s) => { s.value = r[s.dataset.f] || ''; });
        T.$('[data-f=staff_id]', el).addEventListener('change', (e) => { sync(); const s = T.staffBy(e.target.value); if (s && T.CREW_ROLES.includes(s.role)) r.role = s.role; if (!r.van_id) { const other = rows.find((x) => x !== r && x.van_id); if (other) r.van_id = other.van_id; } draw(); });
        T.$('[data-rm]', el).addEventListener('click', () => { sync(); rows.splice(+el.dataset.i, 1); if (!rows.length) rows.push({ staff_id: '', role: 'mover', van_id: '' }); draw(); });
      });
    };
    T.$('[data-add]', inn).addEventListener('click', () => { sync(); rows.push({ staff_id: '', role: 'mover', van_id: rows.find((r) => r.van_id)?.van_id || '' }); draw(); });
    draw();
  };
})();
