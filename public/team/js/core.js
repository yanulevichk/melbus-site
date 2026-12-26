/*
 * Пульт MELBUS — ядро: справочники и подписи, деньги и даты, запросы к API (/os/api.js → MOS), меню и маршруты (#/…),
 * окна (модальное, всплывающее, просмотр фото, тосты), перетаскивание, поиск, вход и первый запуск.
 * Страницы регистрируются в своих файлах: T.page('leads', { title, render: async (args) => html, after(args) {} }).
 * Этап 2 (23.12.2026): меню из 14 разделов, нижняя панель на телефоне, права владельца и менеджера (T.isOwner()),
 * ошибки этапа 2 по-русски, таблицы-карточки (T.tbl), даты «23 дек, ср», всё время — по Варшаве.
 */
(() => {
  'use strict';
  const T = (window.T = { pages: {}, S: { me: null, meta: null, today: '', staff: null, vans: null, dirAt: 0 } });
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  T.$ = $; T.$$ = $$;
  const esc = (T.esc = MOS.esc);
  const OFFICE = ['owner', 'manager'];
  /** владелец видит всё; менеджеру сервер не отдаёт прибыль, себестоимость, ставки, расходы и настройки */
  T.isOwner = () => T.S.me?.role === 'owner';
  /** поле есть в ответе (у менеджера полей себестоимости нет вовсе — проверяем наличие, а не «равно ли нулю») */
  T.has = (o, k) => !!o && k in o && o[k] != null;

  /* ---------- числа и деньги (API — в грошах) ---------- */
  const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  T.num = (n) => nf.format(Number(n) || 0).replace(/ | /g, ' ');
  T.zl = (gr) => MOS.zl(gr, 'ru');
  T.zlc = (gr) => MOS.zl(gr, 'ru', true);
  /** «1 890,50» → 189050 грошей; пусто → null; ерунда → NaN */
  T.parseZl = (s) => {
    const v = String(s ?? '').replace(/[\s zł]/gi, '').replace(',', '.');
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
  };
  T.zlInput = (gr) => (gr == null || gr === '' ? '' : String(Math.round(Number(gr)) / 100).replace('.', ','));
  T.plural = (n, a, b, c) => { const m10 = Math.abs(n) % 10, m100 = Math.abs(n) % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  T.initials = (n) => String(n || '?').replace(/\(.*?\)/g, '').replace(/[^\p{L}\s-]/gu, '').split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  T.phone = (p) => { const m = String(p || '').match(/^\+48(\d{3})(\d{3})(\d{3})$/); return m ? `+48 ${m[1]} ${m[2]} ${m[3]}` : String(p || ''); };
  T.waDigits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 9 ? '48' + d : d; };
  T.wa = (phone, text) => `https://wa.me/${T.waDigits(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  T.tel = (p) => `tel:${String(p || '').replace(/[^\d+]/g, '')}`;

  /* ---------- даты: переезд — YYYY-MM-DD (Варшава), отметки — ISO UTC ---------- */
  const TZ = 'Europe/Warsaw';
  const ymdF = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
  T.ymd = (d = new Date()) => ymdF.format(d);
  const D = (ymd) => new Date(`${ymd}T12:00:00Z`);
  T.addDays = (ymd, n) => { const d = D(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  T.weekStart = (ymd) => { const d = D(ymd), w = (d.getUTCDay() + 6) % 7; return T.addDays(ymd, -w); };
  T.monthStart = (ymd) => `${ymd.slice(0, 7)}-01`;
  T.monthEnd = (ymd) => { const d = D(T.monthStart(ymd)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
  const fDayL = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  const fDM = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const fDMY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const fWd = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short' });
  const fTime = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const clean = (s) => s.replace(/\./g, '').replace(/ /g, ' ');
  T.rel = (ymd) => { if (!ymd) return ''; const t = T.S.today || T.ymd(); return ymd === t ? 'сегодня' : ymd === T.addDays(t, 1) ? 'завтра' : ymd === T.addDays(t, -1) ? 'вчера' : ''; };
  /** «23 дек, ср» (или «сегодня, 23 дек») */
  T.day = (ymd, rel = true) => { if (!ymd) return 'без даты'; const r = rel && T.rel(ymd); const dm = clean(fDM.format(D(ymd))); return r ? `${r}, ${dm}` : `${dm}, ${clean(fWd.format(D(ymd)))}`; };
  /** период «30–31 дек» / «30 дек – 2 янв» */
  T.span = (a, b) => { if (!a) return '—'; if (!b || a === b) return T.day(a, false); const A = clean(fDM.format(D(a))), B = clean(fDM.format(D(b))); return a.slice(0, 7) === b.slice(0, 7) ? `${T.dnum(a)}–${B}` : `${A} – ${B}`; };
  /** «через 10 дней», «сегодня», «просрочено 3 дня» */
  T.inDays = (n) => (n < 0 ? `просрочено на ${-n} ${T.plural(-n, 'день', 'дня', 'дней')}` : n === 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${n} ${T.plural(n, 'день', 'дня', 'дней')}`);
  T.daysTo = (ymd) => Math.round((D(ymd) - D(T.S.today || T.ymd())) / 864e5);
  T.dayLong = (ymd) => { const s = fDayL.format(D(ymd)); return s[0].toUpperCase() + s.slice(1); };
  T.dm = (ymd) => (ymd ? clean(fDM.format(D(ymd))) : '—');
  T.dmy = (ymd) => (ymd ? clean(fDMY.format(D(ymd))).replace(/ г$/, '') : '—');
  T.wd = (ymd) => clean(fWd.format(D(ymd)));
  T.dnum = (ymd) => Number(ymd.slice(8, 10));
  T.time = (iso) => (iso ? fTime.format(new Date(iso)) : '');
  /** отметка времени: «14:05» сегодня, «вчера, 14:05», «3 дек., 14:05» */
  T.dt = (iso) => { if (!iso) return '—'; const d = new Date(iso), y = T.ymd(d), r = T.rel(y); return `${r === 'сегодня' ? '' : (r || T.dm(y)) + ', '}${fTime.format(d)}`; };
  T.dtFull = (iso) => { if (!iso) return '—'; const d = new Date(iso); return `${T.dm(T.ymd(d))}, ${fTime.format(d)}`; };
  T.ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (m < 1) return 'только что'; if (m < 60) return `${m} мин назад`; const h = Math.round(m / 60); if (h < 24) return `${h} ${T.plural(h, 'час', 'часа', 'часов')} назад`; return T.dt(iso); };
  T.hours = (h) => (h == null ? '—' : `${T.num(Math.round(Number(h) * 10) / 10)} ч`);
  /** время по Варшаве → значение для <input type="datetime-local"> и обратно в ISO */
  const fLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  T.toLocalInput = (iso) => fLocal.format(new Date(iso)).replace(' ', 'T');
  T.fromLocalInput = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v || '')) return null;
    let t = Date.parse(`${v.slice(0, 16)}:00Z`);
    for (let i = 0; i < 3; i++) t -= Date.parse(`${T.toLocalInput(new Date(t).toISOString())}:00Z`) - Date.parse(`${v.slice(0, 16)}:00Z`);
    return new Date(t).toISOString();
  };

  /* ---------- подписи ---------- */
  T.LEAD_ST = [['new', 'Новые'], ['contacted', 'Связались'], ['video', 'Видео получено'], ['offer_sent', 'Оферта отправлена'], ['won', 'Принята'], ['lost', 'Потеряна']];
  T.leadSt = (s) => (T.LEAD_ST.find((x) => x[0] === s) || [s, s])[1];
  T.SRC = { site: 'Сайт', phone: 'Телефон', whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', referral: 'Рекомендация', other: 'Другое' };
  /** причина потери: id из справочника meta.lost или свой текст */
  T.lostReason = (v) => MOS.t((T.S.meta?.lost || []).find((x) => x.id === v)?.t, 'ru') || v || '';
  const metaT = (list, id) => MOS.t((T.S.meta?.[list] || []).find((x) => x.id === id)?.t, 'ru') || id || '';
  T.stockKind = (id) => metaT('stock_kinds', id);
  T.stockReason = (id) => metaT('stock_reasons', id);
  T.expCat = (id) => metaT('expense_cats', id);
  T.offKind = (id) => metaT('off_kinds', id);
  T.OFF_ST = { asked: ['Ждёт ответа', 'warn'], ok: ['Согласовано', 'ok'], no: ['Не согласовано', 'mute'] };
  T.INC_ST = { new: ['Новая', 'bad'], work: ['В работе', 'warn'], done: ['Решена', 'ok'] };
  T.incSt = (s) => { const [t, c] = T.INC_ST[s] || [s, 'mute']; return `<span class="st st--${c}">${t}</span>`; };
  T.INC_SRC = { crew: 'Бригада', client: 'Клиент', office: 'Офис' };
  T.MSG_KIND = { msg: 'Вопрос', reschedule: 'Просит перенести', cancel: 'Просит отменить' };
  T.VAN_DUE = { insp: 'техосмотр', oc: 'страховка OC' };
  T.JOB_ST = { booked: ['Ждёт задаток', 'warn'], confirmed: ['Подтверждён', 'ok'], in_progress: ['Идёт', 'live'], done: ['Выполнен', 'done'], closed: ['Закрыт', 'done'], cancelled: ['Отменён', 'mute'] };
  T.jobSt = (s) => { const [t, c] = T.JOB_ST[s] || [s, 'mute']; return `<span class="st st--${c}">${t}</span>`; };
  T.OFFER_ST = { sent: ['Отправлена', 'warn'], viewed: ['Просмотрена', 'live'], accepted: ['Принята', 'ok'], declined: ['Отклонена', 'bad'], expired: ['Истекла', 'mute'] };
  /** оферта «отправлена», но срок прошёл — для менеджера это «истекла» */
  T.offerStatus = (o) => (['sent', 'viewed'].includes(o.status) && o.valid_until && Date.parse(o.valid_until) < Date.now() ? 'expired' : o.status);
  T.offerSt = (o) => { const s = T.offerStatus(o); const [t, c] = T.OFFER_ST[s] || [s, 'mute']; return `<span class="st st--${c}">${t}</span>`; };
  T.PAY_KIND = { deposit: 'Задаток', final: 'Остаток', extra: 'Доп. работы', refund: 'Возврат' };
  T.PAY_METHOD = { blik: 'BLIK', card: 'Карта', cash: 'Наличные', transfer: 'Перевод', p24: 'Przelewy24', stripe: 'Stripe' };
  T.CHANGE_ST = { proposed: ['Ждёт согласия', 'warn'], approved: ['Согласовано', 'ok'], rejected: ['Отказ', 'mute'], done: ['Сделано', 'done'] };
  T.VIA = { offer: 'в оферте', phone: 'по телефону', link: 'клиент по ссылке', signature: 'подпись на телефоне бригадира' };
  T.BOX_ST = { free: 'Не упакована', packed: 'Упакована', loaded: 'В бусе', unloaded: 'Выгружена', placed: 'В комнате', unpacked: 'Распакована', returned: 'Возвращена' };
  T.BOX_ORDER = ['free', 'packed', 'loaded', 'unloaded', 'placed', 'unpacked'];
  T.PHOTO_KIND = { before: '«До»', after: '«После»', parking: 'Подъезд и парковка', box: 'Коробка', item: 'Вещь', damage: 'Повреждение', signature: 'Подпись клиента', receipt: 'Чек', odometer: 'Одометр', other: 'Другое' };
  T.PHOTO_PRIVATE = ['signature', 'receipt', 'odometer'];
  T.LANGS = { pl: 'Польский', en: 'Английский', ru: 'Русский', uk: 'Украинский' };
  T.HOUSE = ['Блок', 'Каменица', 'Дом'];
  T.DOOR = ['Бус у подъезда', 'До 50 м', 'Дальше 50 м'];
  T.CREW_ROLES = ['lead', 'mover', 'packer', 'driver'];
  T.role = (id) => MOS.t((T.S.meta?.roles || []).find((r) => r.id === id)?.t, 'ru') || id;
  T.level = (id) => MOS.t((T.S.meta?.levels || []).find((l) => l.id === Number(id))?.t, 'ru') || (id ? `Уровень ${id}` : '—');
  T.pkg = (id) => (id ? `<span class="pk pk-${Number(id)}">${esc(T.level(id))}</span>` : '');
  T.room = (id) => { const r = (T.S.meta?.rooms || []).find((x) => x.id === id); return r ? { id, c: r.c, n: MOS.t(r.n, 'ru') } : { id, c: '#DCE1E7', n: id ? String(id) : 'Без комнаты' }; };
  T.stageName = (n) => MOS.t(T.S.meta?.stages?.[Number(n) - 1]?.t, 'ru') || `Шаг ${n}`;
  T.incident = (id) => MOS.t((T.S.meta?.incidents || []).find((x) => x.id === id)?.t, 'ru') || id;
  T.EVENT = { lead_created: 'Заявка создана', lead_status: 'Статус заявки изменён', offer_sent: 'Оферта отправлена клиенту', offer_viewed: 'Клиент открыл оферту', payment: 'Оплата',
    lead_updated: 'Заявка изменена', client_msg: 'Сообщение клиента', client_note: 'Клиент оставил заметку для бригады', materials: 'Бригадир сообщил расход материалов', job_materials: 'Материалы списаны со склада',
    van_check: 'Проверка буса', off_ask: 'Просьба о выходном', claim: 'Рекламация клиента', incident_updated: 'Рекламация изменена', day_start: 'Начал день', day_end: 'Закончил день',
    break_start: 'Перерыв', break_end: 'Перерыв окончен', arrive: 'На месте', leave: 'Уехал', handover: 'Приёмка: клиент подписал', note: 'Заметка', box_unpack: 'Коробка распакована', rate: 'Оценка клиента' };
  T.eventText = (e) => {
    let p = {}; try { p = typeof e.payload === 'string' ? JSON.parse(e.payload) : e.payload || {}; } catch { p = {}; }
    if (e.type === 'lead_status') return `Статус: ${T.leadSt(p.status)}${p.reason ? ` — ${T.lostReason(p.reason)}` : ''}`;
    if (e.type === 'lead_created') return `Заявка создана${p.source ? ` · ${T.SRC[p.source] || p.source}` : ''}`;
    if (e.type === 'offer_sent') return `Оферта отправлена клиенту${p.total ? ` · ${T.num(p.total)} zł` : ''}`;
    if (e.type === 'payment' && p.amount) return `Оплата ${T.zlc(p.amount)} · ${T.PAY_KIND[p.kind] || ''} ${T.PAY_METHOD[p.method] || p.method || ''}`.replace(/\s+/g, ' ').trim();
    if (e.type === 'crew_set' && Array.isArray(p)) return `Назначена бригада: ${p.map((c) => T.staffBy(c.staff_id)?.name || '…').join(', ') || 'никого'}`;
    if (e.type === 'job_updated') { const keys = Object.keys(p).map((k) => ({ date: 'дата', window: 'время', status: 'статус', price: 'цена', deposit: 'задаток', notes: 'заметки', crew_size: 'людей', vans_needed: 'бусов', plan_hours: 'часы', boxes_planned: 'коробки' })[k] || k); return `Изменено в Пульте: ${keys.join(', ')}${p.status ? ` → ${(T.JOB_ST[p.status] || [p.status])[0]}` : ''}`; }
    if (e.type === 'change_propose' && p.extra) { const ex = (T.S.meta?.extras || []).find((x) => x.id === p.extra); if (ex) return `Предложена доп. работа: ${MOS.t(ex.name, 'ru')}`; }
    if (e.type === 'incident' && p.kind) return `Происшествие: ${T.incident(p.kind)}${p.text ? ` — ${p.text}` : ''}`;
    if (e.type === 'item_step') return e.text || 'Этап вещи';
    if (e.type === 'materials') return `Бригадир сообщил, сколько ушло материалов${Array.isArray(p.items) ? `: ${p.items.length} ${T.plural(p.items.length, 'позиция', 'позиции', 'позиций')}` : ''}`;
    if (e.type === 'off_ask' && p.from) return `Просьба о выходном: ${T.span(p.from, p.to)}`;
    if (e.type === 'client_msg') return `${T.MSG_KIND[p.kind] || 'Сообщение клиента'}${p.kind === 'reschedule' && p.date ? ` на ${T.day(p.date, false)}` : ''}${p.text ? `: ${p.text}` : ''}`;
    return e.text && e.text !== e.type ? e.text : T.EVENT[e.type] || 'Событие';
  };

  /** «Клиент принял оферту» — имя не повторяем, если текст уже с него начинается */
  T.who = (name, text) => (String(text).startsWith(name) ? esc(text) : `<b>${esc(name)}</b> ${esc(text)}`);

  /* ---------- иконки (линии, цвет — currentColor) ---------- */
  const P = {
    today: '<rect x="4" y="4" width="7" height="9" rx="1.5"/><rect x="13" y="4" width="7" height="5" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/><rect x="4" y="15" width="7" height="5" rx="1.5"/>',
    leads: '<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>',
    offers: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
    schedule: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    jobs: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
    staff: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c.5-3.5 3-5.5 6-5.5s5.5 2 6 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.7.7 2.7 2.4 3 5.2"/>',
    vans: '<path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    labels: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/>',
    reports: '<path d="M4 20V11M10 20V5M16 20v-6M3 20h18"/>',
    boxes: '<rect x="4" y="12" width="7" height="8" rx="1"/><rect x="13" y="12" width="7" height="8" rx="1"/><rect x="8.5" y="4" width="7" height="8" rx="1"/>',
    finance: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14.5h2"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    phone: '<path d="M7 4h3l1.5 4-2 1.3a10 10 0 0 0 5.2 5.2L16 12.5l4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 5 6a2 2 0 0 1 2-2z"/>',
    play: '<path d="M9 6.5v11l9-5.5z"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
    dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.3"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    left: '<path d="M14 6l-6 6 6 6"/>',
    right: '<path d="M10 6l6 6-6 6"/>',
    sign: '<path d="M3 17c3-1 4-8 6-8s0 8 3 8 3-5 5-5 2 3 4 3"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    send: '<path d="M4 12l16-7-5 15-3-6z"/><path d="M12 14l3-3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7 14h10v6H7z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c.8-4 4-6 8-6s7.2 2 8 6"/>',
    off: '<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
    route: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 7.5c5 1 3 7 8 9"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 20v-4h-4"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
    clients: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.7-3.8 3.4-5.8 7-5.8s6.3 2 7 5.8"/><path d="M4 4h3M4 4v3M20 4h-3M20 4v3"/>',
    stock: '<path d="M3 9l9-5 9 5v10H3z"/><path d="M8 19v-6h8v6M8 16h8"/>',
    incidents: '<path d="M5 4h14v12H10l-5 4z"/><path d="M12 7.5v3.5M12 13.5v.3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    tg: '<path d="M20.5 4.5L3.5 11l5.2 1.9 1.9 5.6 3-3.6 4.4 3.2z"/><path d="M8.7 12.9l8-5.6"/>',
    cash: '<rect x="3" y="7" width="18" height="11" rx="1.5"/><circle cx="12" cy="12.5" r="2.5"/><path d="M6 10v5M18 10v5"/>',
    down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    minus: '<path d="M5 12h14"/>',
    count: '<path d="M5 6h14M5 12h14M5 18h8"/><path d="M16 17l2 2 3-4"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M9 14h2M13 14h2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',
    star: '<path d="M12 4l2.5 5.2 5.6.8-4 4 1 5.6-5.1-2.7L6.9 19.6l1-5.6-4-4 5.6-.8z"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.3"/>',
  };
  T.ico = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
  const ico = T.ico;

  /* ---------- ошибки API — по-русски ---------- */
  const ERR = {
    login: 'Вы не вошли или вход устарел. Войдите заново.', role: 'Нет доступа: Пульт — только для владельца и менеджера.',
    not_found: 'Не найдено — возможно, запись удалили или ссылка неверная.', bad_json: 'Сервер не понял запрос. Обновите страницу.',
    csrf: 'Запрос отклонён защитой. Обновите страницу.', origin: 'Запрос отклонён защитой. Обновите страницу.',
    wrong: 'Неверный телефон или пароль.', wait: 'Слишком много попыток. Подождите 15 минут и попробуйте снова.',
    phone: 'Проверьте номер телефона.', name: 'Укажите имя.', secret: 'PIN — 4–6 цифр, пароль — не короче 8 знаков.',
    password: 'Пароль — не короче 8 знаков.', phone_taken: 'Этот телефон уже записан у другого сотрудника.',
    plate_taken: 'Бус с таким номером уже есть.', plate: 'Укажите номер буса.', storage_off: 'Хранилище фото (R2) не включено в Cloudflare.',
    db_off: 'Система ещё не подключена: в Cloudflare нужно включить хранилище R2 и дать токену право D1 — после этого Claude всё подключит.', offline: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
    done: 'Первый вход уже выполнен — войдите по телефону и паролю.', no_team_key: 'На сервере не задан пароль команды (TEAM_KEY).',
    status: 'Недопустимый статус.', kind: 'Выберите, за что оплата.', method: 'Выберите способ оплаты.', amount: 'Укажите сумму больше нуля.',
    title: 'Опишите работу.', price: 'Укажите цену.', self: 'Нельзя отключить самого себя.', client: 'Укажите имя или телефон клиента.',
    crew: 'Не получилось сохранить бригаду.', step: 'Неверный этап.', server: 'Ошибка на сервере. Попробуйте ещё раз через минуту.',
    no_route: 'Сервер не знает такой команды — обновите страницу.', http_404: 'API не найден. Сервер MELBUS OS не запущен?',
    http_500: 'Ошибка на сервере. Попробуйте ещё раз через минуту.', http_502: 'Сервер недоступен. Попробуйте позже.', http_503: 'Сервер недоступен. Попробуйте позже.',
    // этап 2
    limit: 'Слишком часто. Подождите минуту и попробуйте снова.', key: 'Эту настройку изменить нельзя. Обновите страницу.', tpl: 'Этот текст для такого случая не подходит — выберите другой.',
    ref: 'Не выбран заказ или заявка.', text: 'Напишите текст — хотя бы пару слов.', dates: 'Проверьте даты: начало должно быть раньше конца, а период — не длиннее 60 дней.',
    date: 'Проверьте дату.', at: 'Время не подходит: оно не может быть в будущем и позже 16 часов от начала дня.', reason: 'Выберите, что сделать: приход, списание или пересчёт.',
    delta: 'Укажите количество больше нуля.', qty: 'Укажите количество цифрами.', min_qty: 'Минимальный остаток — число от нуля.', item: 'Такой позиции на складе нет — обновите страницу.',
    items: 'Список материалов пуст.', cat: 'Выберите, на что потратили.', staff: 'Такого сотрудника нет — обновите страницу.', van: 'Такого буса нет — обновите страницу.',
    job: 'Заказ с таким номером не найден.', job_id: 'Заказ с таким номером не найден.', van_id: 'Такого буса нет — обновите страницу.',
    email: 'Проверьте e-mail — в нём ошибка.', account: 'Проверьте номер счёта: 26 цифр, можно с PL в начале.', review_url: 'Ссылка на отзывы должна начинаться с https://',
    deposit_pct: 'Задаток в процентах — число от 0 до 100.', deposit_min: 'Минимальный задаток — сумма цифрами.', staff_cost_hour: 'Ставка — сумма цифрами.', fuel_km: 'Топливо на километр — число цифрами.',
    km_per_job_extra: 'Запас километров — число цифрами.', jobs_per_day: 'Число бригад — от 0 до 100.', stock_norms: 'Нормы расхода — числа, например 0,05.', company: 'Проверьте контакты фирмы.', pay: 'Проверьте реквизиты.',
    rates: 'Проверьте ставки.', capacity: 'Проверьте число бригад.',
    closed: 'Уже закрыто — менять нельзя.', no_day: 'У сотрудника нет начатого рабочего дня.', claim_early: 'Рекламацию можно подать после начала переезда.',
    claim_closed: 'Срок для рекламации вышел (14 дней после переезда).', box_not_delivered: 'Коробку ещё не привезли.', not_ready: 'Протокол появится после приёмки — когда клиент подпишет её на телефоне бригадира.',
    tg_no_token: 'Бот ещё не подключён к системе: ключ бота задаётся один раз в Cloudflare. Напишите Claude — он подскажет, что сделать.',
    tg_off: 'Telegram-бот ещё не подключён. Подключите его в «Настройках».', tg_no_chat: 'Группа команды не выбрана. Добавьте бота в группу и выберите её в «Настройках».',
    tg_fail: 'Telegram не принял запрос. Попробуйте ещё раз через минуту.', forbidden: 'Запрос отклонён защитой.', test_only: 'Это действие доступно только при проверке системы.',
    type: 'Такой файл не подходит — нужна картинка.', size: 'Файл слишком большой.', http_403: 'Нет доступа.', http_409: 'Сейчас это сделать нельзя. Обновите страницу.', http_429: 'Слишком часто. Подождите минуту.',
  };
  /** Telegram отвечает по-английски — переводим частые причины на понятный язык */
  const tgWhy = (d) => { d = String(d || '').toLowerCase(); return /https/.test(d) ? 'Telegram работает только с сайтом по защищённому адресу (https). На рабочем сайте бот подключится без ошибки.'
    : /unauthorized|not found|401|404/.test(d) ? 'Telegram не узнал бота: ключ бота в Cloudflare неверный или устарел.'
      : /chat not found|kicked|not a member|blocked/.test(d) ? 'Бота нет в этой группе. Добавьте его в группу заново и выберите её ещё раз.' : ''; };
  T.errText = (e) => {
    if (!e || !e.code) return 'Что-то пошло не так. Попробуйте ещё раз.';
    if (e.code === 'role' && T.S.me && OFFICE.includes(T.S.me.role)) return 'Это может делать только владелец.';
    if (e.code === 'amount' && e.detail != null && Number.isFinite(Number(e.detail))) return `Сумма больше, чем есть на руках: сейчас ${T.zlc(Number(e.detail))}.`;
    if (e.code === 'tg_fail') return tgWhy(e.detail) || ERR.tg_fail;
    return ERR[e.code] || 'Не получилось. Обновите страницу и попробуйте ещё раз.';
  };

  /** как MOS.api, но ошибка несёт пояснение сервера (e.detail) — например, сколько наличных на руках */
  T.api = async (method, path, body) => {
    let r, d = null;
    try { r = await fetch(`/api/os/${path}`, { method, credentials: 'same-origin', headers: { 'x-mos': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new MOS.Err(0, 'offline'); }
    try { d = await r.json(); } catch { d = null; }
    if (r.ok && d && d.ok !== false) return d;
    const e = new MOS.Err(r.status, (d && d.error) || `http_${r.status}`);
    e.detail = d && d.detail;
    if (e.code === 'login' && T.S.me) { T.S.me = null; gate('login', 'Вход устарел — войдите заново.'); }
    throw e;
  };

  /* ---------- сотрудники и бусы (справочник для имён) ---------- */
  T.dir = async (force) => {
    if (!force && T.S.staff && Date.now() - T.S.dirAt < 120000) return;
    const [s, v] = await Promise.all([T.api('GET', 'crm/staff'), T.api('GET', 'crm/vans')]);
    T.S.staff = s.staff; T.S.vans = v.vans; T.S.dirAt = Date.now();
  };
  T.staffBy = (id) => (T.S.staff || []).find((s) => s.id === id);
  T.vanBy = (id) => (T.S.vans || []).find((v) => v.id === id);

  /* ---------- общие кусочки разметки ---------- */
  T.head = (k, title, act = '') => `<div class="ph"><div>${k ? `<p class="ph__k">${k}</p>` : ''}<h1 class="tl">${title}</h1></div>${act ? `<div class="ph__act">${act}</div>` : ''}</div>`;
  T.empty = (t, i = 'jobs', cls = '') => `<div class="empty ${cls}">${ico(i)}<p>${t}</p></div>`;
  T.route = (a, b) => `<span class="rt"><span class="rt__p"><i>A</i>${esc(a || '—')}</span><span class="rt__l" aria-hidden="true"></span><span class="rt__p"><i class="b">B</i>${esc(b || '—')}</span></span>`;
  T.ava = (name, cls = '', title = '') => `<span class="ava ${cls}" title="${esc(title || name || '')}">${esc(T.initials(name))}</span>`;
  T.floor = (a) => (a ? `этаж ${a.floor ?? 0}${Number(a.floor) > 0 ? (a.lift ? ' · лифт' : ' · без лифта') : ''}` : '');
  T.lang = (l) => (l ? `<span class="lang">${esc(l === 'uk' ? 'UA' : l)}</span>` : '');
  /** пустое состояние с подсказкой, что сделать дальше */
  T.emptyDo = (t, act, i = 'jobs', cls = '') => `<div class="empty ${cls}">${ico(i)}<p>${t}</p>${act || ''}</div>`;
  /** таблица, которая на телефоне становится карточками: cols — [[заголовок, класс?], …], rows — [{ a: атрибуты tr, c: [ячейки] }] */
  T.tbl = (cols, rows, o = {}) => `<div class="tw"><table class="tbl tbl--cards ${o.cls || ''}"><thead><tr>${cols.map(([t, c]) => `<th class="${c || ''}">${t}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr ${r.a || ''}>${r.c.map((v, i) => `<td class="${cols[i][1] || ''}" data-l="${esc(cols[i][2] ?? cols[i][0])}">${v}</td>`).join('')}</tr>`).join('')}</tbody>${o.foot ? `<tfoot><tr>${o.foot.map((v, i) => `<td class="${cols[i]?.[1] || ''}" data-l="${esc(cols[i]?.[2] ?? cols[i]?.[0] ?? '')}">${v}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
  /** периоды для «Денег», «Отчётов», «Сотрудников» */
  T.PERIODS = [['month', 'Этот месяц'], ['prev', 'Прошлый месяц'], ['d30', '30 дней'], ['year', 'С начала года']];
  T.range = (P) => {
    const t = T.S.today || T.ymd();
    if (P.mode === 'prev') { const f = T.monthStart(T.addDays(T.monthStart(t), -1)); return [f, T.monthEnd(f)]; }
    if (P.mode === 'd30') return [T.addDays(t, -29), t];
    if (P.mode === 'year') return [`${t.slice(0, 4)}-01-01`, t];
    if (P.mode === 'custom') return [P.from || T.monthStart(t), P.to || t];
    return [T.monthStart(t), t];
  };
  T.periodBar = (P, from, to) => `<div class="chips">${T.PERIODS.map(([k, n]) => `<button class="chip ${k === P.mode ? 'on' : ''}" type="button" data-mode="${k}">${n}</button>`).join('')}</div>
    <span class="tools__dates">с <input type="date" data-from value="${esc(from)}" aria-label="С даты"> по <input type="date" data-to value="${esc(to)}" aria-label="По дату"></span>`;
  T.bindPeriod = (P) => {
    $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { P.mode = b.dataset.mode; T.refresh(); }));
    const set = () => { const f = $('[data-from]').value, t = $('[data-to]').value; if (f && t && f > t) { toast('Начало периода позже конца', { bad: true }); return; } P.mode = 'custom'; P.from = f; P.to = t; T.refresh(); };
    $('[data-from]')?.addEventListener('change', set); $('[data-to]')?.addEventListener('change', set);
  };
  const loader = () => '<div class="loading" aria-busy="true" aria-label="Загрузка"><div class="sk sk--h"></div><div class="sk sk--row"></div><div class="sk sk--big"></div></div>';
  const failBox = (e) => `<div class="fail" role="alert"><h2>Не получилось загрузить</h2><p>${esc(T.errText(e))}</p><button class="btn" type="button" data-retry>${ico('refresh')}Повторить</button></div>`;

  /* ---------- меню ---------- */
  // [ключ, название, адрес, только владельцу]; null — разделитель. Первые четыре с пометкой tab — в нижней панели телефона.
  const NAV = [['today', 'Сегодня', '#/'], ['leads', 'Заявки', '#/leads'], ['offers', 'Оферты', '#/offers'], ['schedule', 'Расписание', '#/schedule'], ['jobs', 'Заказы', '#/jobs'], ['clients', 'Клиенты', '#/clients'],
    null, ['finance', 'Деньги', '#/finance'], ['stock', 'Склад', '#/stock'], ['staff', 'Сотрудники', '#/staff'], ['vans', 'Бусы', '#/vans'], ['labels', 'Наклейки', '#/labels'],
    null, ['incidents', 'Рекламации', '#/incidents'], ['reports', 'Отчёты', '#/reports'], ['settings', 'Настройки', '#/settings', true]];
  const TABS = ['today', 'leads', 'schedule', 'jobs'];
  const NAV_OF = { lead: 'leads', job: 'jobs', 'new-job': 'jobs', client: 'clients' };
  const COUNTED = ['leads', 'incidents'];
  function drawNav() {
    const list = NAV.filter((n) => !n || !n[3] || T.isOwner());
    $('#nav').innerHTML = list.map((n) => (n ? `<a href="${n[2]}" data-nav="${n[0]}" ${TABS.includes(n[0]) ? 'data-tab' : ''}>${ico(n[0])}<span>${n[1]}</span>${COUNTED.includes(n[0]) ? `<em data-count="${n[0]}"></em>` : ''}</a>` : '<i class="side__sep" aria-hidden="true"></i>')).join('');
    $('#tabbar').innerHTML = `${TABS.map((k) => { const n = NAV.find((x) => x && x[0] === k); return `<a href="${n[2]}" data-nav="${k}">${ico(k)}<span>${n[1]}</span>${COUNTED.includes(k) ? `<em data-count="${k}"></em>` : ''}</a>`; }).join('')}
      <button type="button" data-act="menu" data-nav-more aria-label="Ещё разделы">${ico('more')}<span>Ещё</span><em data-count="more"></em></button>`;
  }
  /** счётчики в меню: новые заявки и новые рекламации (те же данные, что на «Сегодня») */
  T.setCounts = (d) => {
    const n = { leads: d.leads?.new || 0, incidents: d.attention?.claims?.length || 0 };
    n.more = n.incidents;
    Object.entries(n).forEach(([k, v]) => $$(`[data-count="${k}"]`).forEach((e) => { e.textContent = v || ''; }));
  };
  T.counts = async () => { try { T.setCounts(await T.api('GET', 'crm/dash')); } catch { /* тихо */ } };

  /* ---------- маршруты ---------- */
  T.page = (name, def) => { T.pages[name] = def; };
  const view = () => $('#view');
  const parse = () => { const h = location.hash.replace(/^#\/?/, ''); const parts = h.split('/').filter((x, i) => x || i === 0).map((x) => { try { return decodeURIComponent(x); } catch { return x; } }); return { page: parts[0] || 'today', args: parts.slice(1) }; };
  let tok = 0, cur = null, liveT = null;
  async function render(opt = {}) {
    if (!T.S.me) return;
    const { page, args } = parse();
    const P = T.pages[page] || T.pages.notfound;
    // вкладки одной страницы (заказ, деньги) — без мигания и прокрутки наверх: у страницы есть tabKey(args)
    const soft = !!opt.soft || (!!P.tabKey && cur?.page === page && P.tabKey(cur.args) === P.tabKey(args));
    const my = ++tok, v = view();
    closePop(); closeSide();
    if (!soft) { closeModal(); qres().hidden = true; }
    const nav = page === 'today' ? 'today' : NAV_OF[page] || page;
    $$('[data-nav]').forEach((a) => { a.classList.toggle('on', a.dataset.nav === nav); a.toggleAttribute('aria-current', a.dataset.nav === nav); });
    $('[data-nav-more]')?.classList.toggle('on', !TABS.includes(nav));
    const y = scrollY;
    const ld = soft ? 0 : setTimeout(() => { if (my === tok) { v.classList.remove('in'); v.innerHTML = loader(); } }, 140);
    let html;
    try { html = await P.render(args, { soft }); }
    catch (e) {
      clearTimeout(ld);
      if (my !== tok || (e && e.code === 'login')) return;
      if (soft) { toast(esc(T.errText(e)), { bad: true }); return; }
      v.innerHTML = failBox(e); v.classList.remove('in');
      $('[data-retry]', v)?.addEventListener('click', () => render());
      return;
    }
    clearTimeout(ld);
    if (my !== tok) return;
    v.innerHTML = html;
    if (!soft) { v.classList.remove('in'); void v.offsetWidth; v.classList.add('in'); window.scrollTo({ top: 0 }); }
    else { v.classList.remove('in'); window.scrollTo({ top: y }); }
    cur = { page, args, P };
    if (!soft && window.OS) OS.enter(v, { heads: '.tl', tape: '.card__h h2', imgs: '.ph-t img, .vn__img img', drums: '[data-drum]' });
    try { P.after?.(args, { soft }); } catch (e) { console.error(e); }
    const t = typeof P.title === 'function' ? P.title(args) : P.title;
    document.title = `${t || 'Пульт'} · Пульт MELBUS`;
    clearInterval(liveT);
    if (P.live) liveT = setInterval(() => { if (canLive()) render({ soft: true }); }, P.live);
  }
  // тихое обновление — только когда пользователь ничего не вводит и окна закрыты
  const canLive = () => document.visibilityState === 'visible' && $('#modal').hidden && !popEl && $('#lb').hidden && !drag
    && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  T.refresh = () => render({ soft: true });
  T.go = (hash) => { if (location.hash === hash || (hash === '#/' && !location.hash)) render(); else location.hash = hash; };
  T.cur = () => cur;
  window.addEventListener('hashchange', () => render());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cur?.P?.live && canLive()) render({ soft: true }); });

  /** страница только для владельца: менеджеру — понятное объяснение вместо ошибки */
  T.ownerOnly = (title) => `${T.head('', title)}${T.empty('Этот раздел видит только владелец фирмы.', 'shield')}<p><a class="btn" href="#/">${ico('today')}На «Сегодня»</a></p>`;
  T.page('notfound', { title: 'Не найдено', render: async () => `${T.head('', 'Такой страницы нет')}${T.empty('Проверьте ссылку или откройте раздел в меню слева.', 'alert')}<p><a class="btn" href="#/">${ico('today')}На «Сегодня»</a></p>` });

  /* ---------- окна ---------- */
  const modalEl = () => $('#modal');
  let modalBack = null;
  T.modal = (html, opt = {}) => {
    const m = modalEl(), inn = $('#modalIn');
    modalBack = document.activeElement;
    inn.className = `modal__in${opt.wide ? ' is-wide' : ''}`;
    inn.innerHTML = `<button class="ib modal__x" type="button" data-mx aria-label="Закрыть">${ico('x')}</button>${html}`;
    m.hidden = false;
    $('[data-mx]', m).onclick = closeModal;
    opt.onOpen?.(inn);
    setTimeout(() => { const f = $('input:not([type=hidden]):not([type=checkbox]):not([readonly]), select, textarea', inn); (opt.focus === false ? null : f)?.focus({ preventScroll: true }); }, 40);
    return inn;
  };
  function closeModal() { const m = modalEl(); if (!m || m.hidden) return; m.hidden = true; $('#modalIn').innerHTML = ''; modalBack?.focus?.({ preventScroll: true }); }
  T.closeModal = closeModal;
  document.addEventListener('mousedown', (e) => { if (e.target === modalEl()) closeModal(); });

  /** Окно с формой: поля → объект (галочки — true/false), ошибки API — по-русски внутри окна. */
  T.formModal = (o) => {
    const inn = T.modal(`<h3>${o.title}</h3>${o.sub ? `<p class="muted">${o.sub}</p>` : ''}
      <form class="form ${o.cols || 'form--1'}" novalidate>${o.body}<p class="ferr wide" data-ferr hidden role="alert"></p>
      <div class="facts wide"><button type="button" class="btn" data-cancel>Отмена</button><button class="btn ${o.danger ? 'btn--dark' : 'btn--tape'}" type="submit" data-ok>${o.submit || 'Сохранить'}</button></div></form>`, { wide: o.wide, onOpen: o.onOpen, focus: o.focus });
    const form = $('form', inn), err = $('[data-ferr]', inn), ok = $('[data-ok]', inn);
    $('[data-cancel]', inn).onclick = closeModal;
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.hidden = true;
      const data = {};
      for (const el of form.elements) {
        if (!el.name) continue;
        if (el.type === 'checkbox') data[el.name] = el.checked;
        else if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; }
        else data[el.name] = el.value.trim();
      }
      ok.disabled = true; const label = ok.innerHTML; ok.textContent = 'Сохраняем…';
      try { const r = await o.onSubmit(data, form, inn); if (r !== false) closeModal(); }
      catch (e2) { err.textContent = e2 && e2.message && !e2.code ? e2.message : T.errText(e2); err.hidden = false; }
      finally { if (ok.isConnected) { ok.disabled = false; ok.innerHTML = label; } }
    });
    return inn;
  };
  /** ошибка проверки формы (показывается в окне как есть) */
  T.bad = (msg) => { throw new Error(msg); };

  T.confirm = (o) => new Promise((resolve) => {
    let done = false;
    const inn = T.modal(`<h3>${o.title}</h3>${o.text ? `<p class="muted">${o.text}</p>` : ''}<div class="facts"><button class="btn" type="button" data-no>${o.no || 'Отмена'}</button><button class="btn ${o.danger ? 'btn--dark' : 'btn--tape'}" type="button" data-yes>${o.ok || 'Да'}</button></div>`, { focus: false });
    const fin = (v) => { if (done) return; done = true; closeModal(); resolve(v); };
    $('[data-no]', inn).onclick = () => fin(false);
    $('[data-yes]', inn).onclick = () => fin(true);
    $('[data-mx]', inn).onclick = () => fin(false);
    setTimeout(() => $('[data-yes]', inn)?.focus(), 40);
    const obs = new MutationObserver(() => { if (modalEl().hidden) { obs.disconnect(); fin(false); } });
    obs.observe(modalEl(), { attributes: true, attributeFilter: ['hidden'] });
  });

  let popEl = null;
  T.pop = (anchor, html, bind) => {
    closePop(); popEl = document.createElement('div'); popEl.className = 'pop'; popEl.innerHTML = html; document.body.append(popEl);
    const r = anchor.getBoundingClientRect(), w = popEl.offsetWidth, h = popEl.offsetHeight;
    popEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    popEl.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    popEl._anchor = anchor;
    bind?.(popEl);
    return popEl;
  };
  function closePop() { popEl?.remove(); popEl = null; }
  T.closePop = closePop;

  const lb = () => $('#lb'); let lbList = [], lbI = 0;
  T.lightbox = (list, i = 0) => { lbList = list; lbI = i; showLb(); lb().hidden = false; $('[data-lbx]', lb()).focus(); };
  function showLb() { const p = lbList[lbI]; $('#lbImg').src = p.src; $('#lbImg').alt = p.cap || ''; $('#lbCap').innerHTML = `<b>${esc(p.cap || '')}</b>${p.meta ? `<small>${esc(p.meta)}</small>` : ''}<span>${lbI + 1} / ${lbList.length}</span>`; $$('.lb__nav', lb()).forEach((b) => { b.hidden = lbList.length < 2; }); }
  function closeLb() { lb().hidden = true; $('#lbImg').removeAttribute('src'); }
  document.addEventListener('click', (e) => {
    const L = lb(); if (!L || L.hidden || !L.contains(e.target)) return;
    const n = e.target.closest('[data-lbn]');
    if (n) { lbI = (lbI + +n.dataset.lbn + lbList.length) % lbList.length; showLb(); } else if (e.target === L || e.target.closest('[data-lbx]')) closeLb();
  });

  function toast(html, o = {}) {
    const t = document.createElement('div'); t.className = `toast${o.bad ? ' toast--bad' : ''}`; t.setAttribute('role', o.bad ? 'alert' : 'status');
    t.innerHTML = `${ico(o.bad ? 'alert' : 'check')}<p>${html}</p>${o.href ? `<a href="${o.href}">${o.link || 'Открыть'}</a>` : ''}`;
    $('#toasts').append(t); setTimeout(() => t.classList.add('out'), o.bad ? 6500 : 4200); setTimeout(() => t.remove(), o.bad ? 7000 : 4700);
  }
  T.toast = toast;
  T.fail = (e) => toast(esc(T.errText(e)), { bad: true });
  T.copy = async (text, what = 'Ссылка скопирована') => {
    try { await navigator.clipboard.writeText(text); toast(what); }
    catch { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast(what); } catch { toast('Не получилось скопировать — выделите ссылку вручную', { bad: true }); } ta.remove(); }
  };
  /** кнопка → запрос → тост; кнопка выключена, пока ждём */
  T.act = async (btn, fn, okMsg) => {
    if (btn) btn.disabled = true;
    try { await fn(); if (okMsg) toast(okMsg); return true; }
    catch (e) { T.fail(e); return false; }
    finally { if (btn && btn.isConnected) btn.disabled = false; }
  };

  /* ---------- перетаскивание мышью (канбан); на касание — кнопка «⋯» ---------- */
  let drag = null;
  T.dnd = (root, cfg) => {
    root.addEventListener('pointerdown', (e) => {
      const el = e.target.closest(cfg.item);
      if (!el || e.button !== 0 || e.target.closest('button, a, input, select') || e.pointerType === 'touch') return;
      drag = { root, cfg, el, x: e.clientX, y: e.clientY, on: false };
    });
    root.addEventListener('click', (e) => {
      if (root.dataset.justDragged) { e.preventDefault(); return; }
      const el = e.target.closest(cfg.item); if (!el || e.target.closest('button, a')) return;
      cfg.onClick?.(el, e);
    });
  };
  window.addEventListener('pointermove', (e) => {
    const d = drag; if (!d) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.on = true; const r = d.el.getBoundingClientRect(); d.ox = d.x - r.left; d.oy = d.y - r.top;
      d.g = d.el.cloneNode(true); d.g.classList.add('ghost'); d.g.style.width = r.width + 'px'; document.body.append(d.g);
      d.el.classList.add('is-drag'); document.body.classList.add('dragging');
    }
    d.g.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) rotate(-2deg)`;
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest(d.cfg.target);
    $$(d.cfg.target, d.root).forEach((x) => x.classList.toggle('is-over', x === t));
    d.t = t;
  });
  window.addEventListener('pointerup', () => {
    const d = drag; drag = null; if (!d || !d.on) return;
    d.g.remove(); d.el.classList.remove('is-drag'); document.body.classList.remove('dragging');
    $$(d.cfg.target, d.root).forEach((x) => x.classList.remove('is-over'));
    d.root.dataset.justDragged = '1'; setTimeout(() => { d.root.dataset.justDragged = ''; }, 60);
    if (d.t) d.cfg.onDrop(d.el, d.t);
  });

  /* ---------- общие клики и клавиши ---------- */
  const closeSide = () => { document.body.classList.remove('side-open'); const s = $('#scrim'); if (s) s.hidden = true; };
  document.addEventListener('click', (e) => {
    const t = e.target;
    const go = t.closest('[data-go]'); if (go && !t.closest('a, button, input, select, label, textarea')) { location.hash = go.dataset.go; return; }
    const lbBtn = t.closest('[data-lb]'); if (lbBtn) { T.lightbox([{ src: lbBtn.dataset.lb, cap: lbBtn.dataset.cap || '', meta: lbBtn.dataset.meta || '' }]); return; }
    const cp = t.closest('[data-copy]'); if (cp) { T.copy(cp.dataset.copy, cp.dataset.copyMsg || 'Ссылка скопирована'); return; }
    if (t.closest('[data-act="new-lead"]')) { T.newLead?.(); return; }
    if (t.closest('[data-act="menu"]')) { document.body.classList.toggle('side-open'); $('#scrim').hidden = !document.body.classList.contains('side-open'); return; }
    if (t.closest('[data-act="logout"]')) { logout(); return; }
    if (t.closest('#scrim')) { closeSide(); return; }
    if (popEl && !popEl.contains(t) && !(popEl._anchor && popEl._anchor.contains(t))) closePop();
  });
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
    if (e.key === '/' && !typing && T.S.me && $('#modal').hidden) { e.preventDefault(); $('#q').focus(); }
    if (e.key === 'Escape') { if (!lb().hidden) closeLb(); else if (popEl) closePop(); else if (!$('#modal').hidden) closeModal(); else { closeSide(); qres().hidden = true; } }
    if (!lb().hidden) { if (e.key === 'ArrowRight') { lbI = (lbI + 1) % lbList.length; showLb(); } if (e.key === 'ArrowLeft') { lbI = (lbI - 1 + lbList.length) % lbList.length; showLb(); } }
    if (e.key === 'Enter' && e.target.matches?.('[data-go]')) location.hash = e.target.dataset.go;
  });

  /* ---------- поиск: заказы и заявки ---------- */
  const qres = () => $('#qres');
  let qi = 0, qitems = [], qT = null, qTok = 0;
  async function doSearch() {
    const v = $('#q').value.trim();
    clearTimeout(qT);
    if (v.length < 2) { qres().hidden = true; return; }
    qT = setTimeout(async () => {
      const my = ++qTok;
      try {
        const [j, l] = await Promise.all([T.api('GET', `crm/jobs?q=${encodeURIComponent(v)}`), T.api('GET', `crm/leads?q=${encodeURIComponent(v)}`)]);
        if (my !== qTok) return;
        qitems = [
          ...j.jobs.slice(0, 6).map((x) => ({ k: 'Заказ', t: `${x.id} · ${x.client || ''}`, s: `${T.day(x.date)}${x.window ? ' · ' + x.window : ''} · ${(T.JOB_ST[x.status] || [x.status])[0]}`, h: `#/job/${encodeURIComponent(x.id)}` })),
          ...l.leads.slice(0, 6).map((x) => ({ k: 'Заявка', t: x.name || T.phone(x.phone) || x.id, s: `${x.id} · ${T.leadSt(x.status)} · ${T.phone(x.phone)}`, h: `#/lead/${encodeURIComponent(x.id)}` })),
        ];
        qi = 0;
        qres().innerHTML = qitems.length ? qitems.map((r, i) => `<a href="${r.h}" class="${i === qi ? 'on' : ''}" data-qi="${i}"><em>${r.k}</em><b>${esc(r.t)}</b><small>${esc(r.s)}</small></a>`).join('') : '<p class="muted">Ничего не найдено</p>';
        qres().hidden = false;
      } catch (e) { if (my === qTok) { qres().innerHTML = `<p class="bad-t">${esc(T.errText(e))}</p>`; qres().hidden = false; } }
    }, 220);
  }
  function pick(r) { qres().hidden = true; $('#q').value = ''; $('#q').blur(); location.hash = r.h; }
  function bindSearch() {
    const q = $('#q');
    q.addEventListener('input', doSearch);
    q.addEventListener('focus', () => { if (q.value.trim().length >= 2) doSearch(); });
    q.addEventListener('keydown', (e) => {
      if (qres().hidden || !qitems.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); qi = (qi + (e.key === 'ArrowDown' ? 1 : -1) + qitems.length) % qitems.length; $$('a', qres()).forEach((a, i) => a.classList.toggle('on', i === qi)); }
      if (e.key === 'Enter' && qitems[qi]) { e.preventDefault(); pick(qitems[qi]); }
    });
    qres().addEventListener('mousedown', (e) => { const a = e.target.closest('[data-qi]'); if (a) { e.preventDefault(); pick(qitems[+a.dataset.qi]); } });
    q.addEventListener('blur', () => setTimeout(() => { qres().hidden = true; }, 150));
  }

  /* ---------- вход, первый запуск, выход ---------- */
  function gate(mode, msg) {
    const g = $('#gate'), app = $('#app');
    clearInterval(liveT); closeModal(); closePop();
    app.hidden = true; g.hidden = false;
    document.body.classList.remove('is-boot');
    const logo = '<div class="gate__logo"><img src="/brand/melbus-dark.svg" alt="MELBUS" width="150" height="33"><span>Пульт</span></div>';
    const foot = '<p class="gate__foot">Бригада работает в приложении — <a href="/app/">/app/</a>.</p>';
    if (mode === 'setup') {
      document.title = 'Первый вход · Пульт MELBUS';
      g.innerHTML = `<div class="gate__box">${logo}<h1>Первый вход</h1><p class="gate__lead">Сотрудников в системе ещё нет. Создайте учётную запись владельца — потом добавите менеджеров и бригаду в разделе «Сотрудники».</p>
        <form id="gateForm" novalidate>
          <label class="fld"><span>Пароль команды</span><input name="key" type="password" autocomplete="off" required><small>Тот, что задан в Cloudflare (TEAM_KEY). Нужен только один раз.</small></label>
          <label class="fld"><span>Ваше имя</span><input name="name" autocomplete="name" required></label>
          <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+48 600 000 000" required></label>
          <label class="fld"><span>Свой пароль для входа</span><input name="password" type="password" autocomplete="new-password" minlength="8" required><small>Не короче 8 знаков.</small></label>
          <p class="gate__err" data-err hidden role="alert"></p>
          <button class="btn btn--tape" type="submit">Создать владельца и войти</button>
        </form>${foot}</div>`;
    } else if (mode === 'role') {
      document.title = 'Нет доступа · Пульт MELBUS';
      g.innerHTML = `<div class="gate__box">${logo}<h1>Пульт — для владельца и менеджера</h1><p class="gate__lead">Вы вошли как ${esc(msg?.name || '')} (${esc(T.role(msg?.role))}). Ваши заказы, шаги и коробки — в приложении бригады.</p>
        <div class="facts facts--l"><a class="btn btn--tape" href="/app/">Открыть приложение бригады</a><button class="btn" type="button" data-act="logout">Выйти</button></div></div>`;
      return;
    } else if (mode === 'error') {
      document.title = 'Нет связи · Пульт MELBUS';
      g.innerHTML = `<div class="gate__box">${logo}<h1>Нет связи с сервером</h1><p class="gate__lead">${esc(T.errText(msg))}</p><div class="facts facts--l"><button class="btn btn--tape" type="button" data-reboot>Повторить</button></div></div>`;
      $('[data-reboot]', g).onclick = () => { document.body.classList.add('is-boot'); T.boot(); };
      return;
    } else {
      document.title = 'Вход · Пульт MELBUS';
      g.innerHTML = `<div class="gate__box">${logo}<h1>Вход в Пульт</h1>${msg ? `<p class="gate__lead">${esc(msg)}</p>` : '<p class="gate__lead">Заявки, заказы, расписание бригад и деньги MELBUS.</p>'}
        <form id="gateForm" novalidate>
          <label class="fld"><span>Телефон</span><input name="phone" type="tel" inputmode="tel" autocomplete="username" placeholder="+48 600 000 000" required></label>
          <label class="fld"><span>Пароль</span><input name="secret" type="password" autocomplete="current-password" required></label>
          <p class="gate__err" data-err hidden role="alert"></p>
          <button class="btn btn--tape" type="submit">Войти</button>
        </form>${foot}</div>`;
    }
    if (window.OS) { OS.grain('#gate'); OS.enter(g, { heads: 'h1' }); }
    const f = $('#gateForm', g), err = $('[data-err]', g), btn = $('button[type=submit]', f);
    setTimeout(() => $('input', f)?.focus(), 60);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = Object.fromEntries(new FormData(f).entries());
      if (mode === 'setup' && String(d.password || '').length < 8) { err.textContent = ERR.password; err.hidden = false; return; }
      btn.disabled = true; const label = btn.textContent; btn.textContent = 'Проверяем…';
      try {
        if (mode === 'setup') await MOS.api('POST', 'auth/setup', { key: d.key, name: d.name, phone: d.phone, password: d.password });
        else await MOS.api('POST', 'auth/login', { phone: d.phone, secret: d.secret });
        await T.boot(true);
      } catch (e2) {
        err.textContent = e2.code === 'wrong' && mode === 'setup' ? 'Неверный пароль команды.' : T.errText(e2); err.hidden = false;
      } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
    });
  }
  async function logout() {
    try { await MOS.api('POST', 'auth/logout', {}); } catch { /* всё равно выходим */ }
    T.S.me = null; T.S.staff = null; T.S.dirAt = 0; cur = null;
    gate('login', 'Вы вышли из Пульта.');
  }

  let started = false;
  function startApp(me) {
    T.S.me = me;
    $('#gate').hidden = true; $('#gate').innerHTML = ''; $('#app').hidden = false;
    $('#me').innerHTML = `${T.ava(me.name, 'ava--me')}<div><b>${esc(me.name)}</b><small>${esc(T.role(me.role))}</small></div>`;
    drawNav();
    if (!started) {
      started = true;
      bindSearch();
      if (window.OS) { OS.magnetic('.btn--tape'); OS.grain('.side'); }
      setInterval(() => { if (T.S.me && document.visibilityState === 'visible') T.counts(); }, 90000);
    }
    T.counts();
    T.dir().catch(() => {});
    render();
  }

  T.boot = async () => {
    try {
      const [r, meta] = await Promise.all([MOS.api('GET', 'me'), MOS.meta().catch(() => null)]);
      T.S.meta = meta || T.S.meta; T.S.today = r.today || T.ymd(); T.S.storage = r.storage;
      if (!T.S.meta) T.S.meta = await MOS.meta();
      if (!r.me) return gate(r.setup ? 'setup' : 'login');
      if (!OFFICE.includes(r.me.role)) return gate('role', r.me);
      startApp(r.me);
    } catch (e) { gate('error', e); }
    finally { document.body.classList.remove('is-boot'); }
  };
})();
