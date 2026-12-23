/**
 * MELBUS OS — приём действий из приложения бригады. Каждое действие = событие с UUID, созданным на телефоне.
 * Без интернета события копятся в очереди телефона и уходят пачкой; повтор того же UUID пропускается (ok: true, dup: true).
 * Событие сначала записывается в журнал events, затем обновляет таблицы (stages, boxes, job_items, job_changes …).
 * Ошибка «навсегда» (коробка чужого заказа и т. п.) → ok: false + код; телефон показывает её и убирает событие из очереди.
 * Описание событий — docs/crm/API.md.
 */
import type { Env } from '../env';
import { EXTRAS, money } from '../../src/data/move';
import { BOX_ROOMS, STAGES, VAN_KIT } from '../../src/data/os';
import { BOX_RE, UUID_RE, ID_RE, str, int, num, bool, isoOr, nowIso, json, later, type Lang } from './db';
import type { Staff } from './auth';
import { canSee, changeTitle } from './jobs';
import { notify } from './notify';
import { vanCheck, offAsk } from './people';
import { resolveItem, stockItems } from './stock';

export interface Ev { id?: unknown; type?: unknown; job?: unknown; at?: unknown; lat?: unknown; lng?: unknown; acc?: unknown; p?: Record<string, unknown> }
type Res = { id: string; ok: boolean; dup?: boolean; error?: string };

const TIME = ['day_start', 'day_end', 'break_start', 'break_end', 'arrive', 'leave'];
/** события без заказа: отметки времени, заметка, проверка буса, просьба о выходном */
const NO_JOB = [...TIME, 'note', 'van_check', 'off_ask'];
const TYPES = [...TIME, 'stage_start', 'stage_done', 'stage_skip', 'stage_reopen', 'box_pack', 'box_load', 'box_unload', 'box_place', 'box_unpack',
  'item_step', 'change_propose', 'change_sign', 'change_done', 'incident', 'payment', 'handover', 'note', 'van_check', 'materials', 'off_ask'];
const ROOM_IDS = BOX_ROOMS.map((r) => r.id);
const BOX_ORDER = ['free', 'packed', 'loaded', 'unloaded', 'placed', 'unpacked'];

class Perm extends Error {}
const no = (code: string): never => { throw new Perm(code); };

export async function sync(env: Env, me: Staff, list: Ev[]): Promise<Res[]> {
  const out: Res[] = [];
  const seen = new Map<string, boolean>();
  for (const e of list.slice(0, 200)) {
    const id = typeof e.id === 'string' && UUID_RE.test(e.id) ? e.id.toLowerCase() : '';
    if (!id) { out.push({ id: String(e.id || ''), ok: false, error: 'bad_id' }); continue; }
    const type = String(e.type || '');
    if (!TYPES.includes(type)) { out.push({ id, ok: false, error: 'bad_type' }); continue; }
    const dup = await env.DB!.prepare('SELECT error FROM events WHERE id = ?').bind(id).first<{ error: string | null }>();
    if (dup) { out.push(dup.error ? { id, ok: false, dup: true, error: dup.error } : { id, ok: true, dup: true }); continue; }
    const job = typeof e.job === 'string' && ID_RE.test(e.job) ? e.job : null;
    const at = isoOr(e.at, nowIso());
    const geo = { lat: num(e.lat, -90, 90), lng: num(e.lng, -180, 180), acc: num(e.acc, 0, 100000) };
    const p = e.p && typeof e.p === 'object' ? e.p : {};
    let error: string | null = null;
    try {
      if (job) {
        if (!seen.has(job)) seen.set(job, await canSee(env, me, job));
        if (!seen.get(job)) no('job');
      } else if (!NO_JOB.includes(type)) no('job');
      await apply(env, me, id, type, job, at, geo, p);
    } catch (err) {
      if (err instanceof Perm) error = err.message;
      else { console.error('sync', type, err); out.push({ id, ok: false, error: 'server' }); continue; } // временная ошибка — телефон повторит
    }
    await env.DB!.prepare('INSERT OR IGNORE INTO events(id, job_id, type, actor, at_client, lat, lng, acc, payload, error) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(id, job, type, me.id, at, geo.lat, geo.lng, geo.acc, JSON.stringify(p).slice(0, 8000), error).run();
    out.push(error ? { id, ok: false, error } : { id, ok: true });
  }
  return out;
}

async function apply(env: Env, me: Staff, eid: string, type: string, job: string | null, at: string, geo: { lat: number | null; lng: number | null; acc: number | null }, p: Record<string, unknown>) {
  const db = env.DB!;
  const lead = me.role === 'lead' || me.role === 'owner' || me.role === 'manager';

  /* ----- этап 2: проверка буса и просьба о выходном (заказ не обязателен) ----- */
  if (type === 'van_check') { const err = await vanCheck(env, me, eid, job, at, p); if (err) no(err); return; }
  if (type === 'off_ask') { const err = await offAsk(env, me, eid, p); if (err) no(err); return; }

  if (TIME.includes(type)) {
    await db.prepare('INSERT INTO time_entries(id, staff_id, job_id, kind, at, lat, lng, acc) VALUES(?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), me.id, job, type, at, geo.lat, geo.lng, geo.acc).run();
    if (type === 'day_start' && !(await db.prepare('SELECT monitoring_ok FROM staff WHERE id = ?').bind(me.id).first<{ monitoring_ok: string | null }>())?.monitoring_ok && bool(p.consent))
      await db.prepare('UPDATE staff SET monitoring_ok = ? WHERE id = ?').bind(at, me.id).run();
    return;
  }
  if (type === 'note') return;
  const j = job!;

  if (type.startsWith('stage_')) {
    const n = int(p.stage, 1, 10, 0) || no('stage');
    const row = await db.prepare('SELECT status FROM stages WHERE job_id = ? AND stage = ?').bind(j, n).first<{ status: string }>();
    if (!row) no('stage');
    if (type === 'stage_start') {
      await db.batch([
        db.prepare("UPDATE stages SET status = 'active', started_at = COALESCE(started_at, ?) WHERE job_id = ? AND stage = ? AND status IN ('todo','active')").bind(at, j, n),
        db.prepare("UPDATE jobs SET status = 'in_progress', updated_at = ? WHERE id = ? AND status IN ('booked','confirmed')").bind(nowIso(), j),
      ]);
      if (n === 1 || n === 6) later(env, () => notify.stage(env, j, n));
    } else if (type === 'stage_done') {
      const checklist = Array.isArray(p.checklist) ? p.checklist.filter((x) => Number.isInteger(x)).slice(0, 20) : [];
      await db.prepare("UPDATE stages SET status = 'done', started_at = COALESCE(started_at, ?), ended_at = ?, checklist_json = ? WHERE job_id = ? AND stage = ?")
        .bind(at, at, JSON.stringify(checklist), j, n).run();
      if (n === 10) await db.prepare("UPDATE jobs SET status = CASE WHEN status = 'in_progress' THEN 'done' ELSE status END, done_at = COALESCE(done_at, ?), updated_at = ? WHERE id = ?").bind(at, nowIso(), j).run();
      if (n === 1 || n === 2) later(env, () => notify.stageDone(env, j, n));   // клиенту: «бригада выехала», «бригада на месте»
    } else if (type === 'stage_skip') {
      if (!lead) no('role');
      await db.prepare("UPDATE stages SET status = 'skipped', ended_at = ? WHERE job_id = ? AND stage = ? AND status != 'done'").bind(at, j, n).run();
    } else if (type === 'stage_reopen') {
      if (!lead) no('role');
      await db.prepare("UPDATE stages SET status = 'active', ended_at = NULL WHERE job_id = ? AND stage = ?").bind(j, n).run();
    }
    return;
  }

  if (type.startsWith('box_')) {
    const code = String(p.code || '').toUpperCase();
    if (!BOX_RE.test(code)) no('box_code');
    const b = await db.prepare('SELECT job_id, status, room, num FROM boxes WHERE code = ?').bind(code).first<{ job_id: string | null; status: string; room: string | null; num: number | null }>();
    if (b?.job_id && b.job_id !== j) no('box_other_job');
    if (type === 'box_pack') {
      const room = ROOM_IDS.includes(String(p.room)) ? String(p.room) : (b?.room || 'other');
      let numInRoom = b?.job_id === j && b.room === room ? b.num : null;
      if (!numInRoom) numInRoom = ((await db.prepare('SELECT MAX(num) AS m FROM boxes WHERE job_id = ? AND room = ?').bind(j, room).first<{ m: number | null }>())?.m || 0) + 1;
      const fields = [j, room, numInRoom, str(p.contents, 300) || null, bool(p.fragile) ? 1 : 0, bool(p.first_night) ? 1 : 0, at, me.id];
      if (b) await db.prepare(`UPDATE boxes SET job_id = ?, room = ?, num = ?, contents = ?, fragile = ?, first_night = ?,
          status = CASE WHEN status IN ('free','returned') THEN 'packed' ELSE status END, packed_at = COALESCE(packed_at, ?), packed_by = COALESCE(packed_by, ?) WHERE code = ?`)
        .bind(...fields, code).run();
      else await db.prepare("INSERT INTO boxes(job_id, room, num, contents, fragile, first_night, packed_at, packed_by, code, status) VALUES(?,?,?,?,?,?,?,?,?,'packed')")
        .bind(...fields, code).run();
      return;
    }
    if (!b || b.job_id !== j) no('box_not_packed');
    const to = { box_load: 'loaded', box_unload: 'unloaded', box_place: 'placed', box_unpack: 'unpacked' }[type]!;
    const col = { loaded: 'loaded_at', unloaded: 'unloaded_at', placed: 'placed_at', unpacked: 'placed_at' }[to]!;
    // статус только вперёд (повторный скан погрузки после выгрузки ничего не ломает)
    if (BOX_ORDER.indexOf(to) > BOX_ORDER.indexOf(b!.status))
      await db.prepare(`UPDATE boxes SET status = ?, ${col} = COALESCE(${col}, ?)${type === 'box_load' ? ', van_id = ?' : ''} WHERE code = ?`)
        .bind(...(type === 'box_load' ? [to, at, str(p.van, 40) || null, code] : [to, at, code])).run();
    return;
  }

  if (type === 'item_step') {
    const item = String(p.item || '');
    const step = int(p.step, 0, 10, -1);
    if (step < 0) no('step');
    const r = await db.prepare('UPDATE job_items SET step = ?, updated_at = ? WHERE id = ? AND job_id = ?').bind(step, at, item, j).run();
    if (!r.meta.changes) no('item');
    return;
  }

  if (type === 'change_propose') {
    const cid = String(p.cid || '');
    if (!UUID_RE.test(cid)) no('cid');
    const ex = EXTRAS.find((x) => x.id === p.extra);
    const qty = int(p.qty, 1, 50, 1);
    // цена каталога — из той же формулы, что на сайте; своя работа — цену вводит бригадир (клиент подтверждает подписью)
    const price = ex ? Math.round(money(ex.min) / 10) * 10 * 100 : int(p.price, 0, 5_000_000, -1);
    if (price < 0) no('price');
    const title = ex ? ex.name.ru : str(p.title, 120) || no('title');
    const ins = await db.prepare("INSERT OR IGNORE INTO job_changes(id, job_id, extra_key, title, qty, price, status, proposed_by, created_at) VALUES(?,?,?,?,?,?,'proposed',?,?)")
      .bind(cid, j, ex ? ex.id : null, title, qty, price, me.id, at).run();
    if (ins.meta.changes) later(env, () => notify.changeAsk(env, j, cid, (L: Lang) => changeTitle({ extra_key: ex ? ex.id : null, title }, L)));
    return;
  }
  if (type === 'change_sign') {
    const c = await db.prepare('SELECT status, price, qty FROM job_changes WHERE id = ? AND job_id = ?').bind(String(p.cid || ''), j).first<{ status: string; price: number; qty: number }>();
    if (!c) no('change');
    if (c!.status !== 'proposed') return;
    const yes = bool(p.approve);
    const sig = typeof p.signature === 'string' && UUID_RE.test(p.signature) ? p.signature : null;
    if (yes && !sig) no('signature');
    await db.batch([
      db.prepare("UPDATE job_changes SET status = ?, approved_at = ?, approved_via = 'signature', approved_name = ?, signature_photo = ? WHERE id = ?")
        .bind(yes ? 'approved' : 'rejected', at, str(p.name, 80) || null, sig, String(p.cid)),
      ...(yes ? [db.prepare('UPDATE jobs SET extras_total = extras_total + ?, updated_at = ? WHERE id = ?').bind(c!.price * c!.qty, nowIso(), j)] : []),
    ]);
    if (yes) later(env, () => notify.change(env, j, String(p.cid)));
    return;
  }
  if (type === 'change_done') {
    await db.prepare("UPDATE job_changes SET status = 'done' WHERE id = ? AND job_id = ? AND status = 'approved'").bind(String(p.cid || ''), j).run();
    return;
  }

  if (type === 'incident') {
    const kind = ['damage', 'delay', 'access', 'client', 'vehicle', 'other'].includes(String(p.kind)) ? String(p.kind) : 'other';
    const iid = typeof p.iid === 'string' && UUID_RE.test(p.iid) ? p.iid : crypto.randomUUID();
    await db.prepare('INSERT OR IGNORE INTO incidents(id, job_id, kind, severity, text, item_id, box_code, reported_by, reported_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(iid, j, kind, int(p.severity, 1, 3, 2), str(p.text, 1000) || null, str(p.item, 40) || null, str(p.box, 12) || null, me.id, at).run();
    later(env, () => notify.incident(env, j, kind, str(p.text, 300)));
    return;
  }

  if (type === 'payment') {
    if (!lead) no('role');
    const method = ['blik', 'card', 'cash', 'transfer'].includes(String(p.method)) ? String(p.method) : no('method');
    const amount = int(p.amount, 1, 10_000_000, 0) || no('amount');
    const pid = typeof p.pid === 'string' && UUID_RE.test(p.pid) ? p.pid : crypto.randomUUID();
    // via = 'app': наличные, принятые в приложении, «висят» на сотруднике, пока менеджер не отметит, что принял их (crm/cash/handover)
    await db.prepare("INSERT OR IGNORE INTO payments(id, job_id, kind, method, amount, status, ref, paid_at, taken_by, via) VALUES(?,?,?,?,?,'paid',?,?,?,'app')")
      .bind(pid, j, p.kind === 'extra' ? 'extra' : 'final', method, amount, str(p.ref, 80) || null, at, me.id).run();
    return;
  }

  if (type === 'materials') {
    // «сколько ушло материалов» — числа бригадира; со склада списывает менеджер (crm/jobs/<id>/materials), здесь только проверка
    if (!lead) no('role');
    const list = Array.isArray(p.items) ? (p.items as Record<string, unknown>[]).slice(0, 50) : [];
    if (!list.length) no('items');
    const stock = await stockItems(env);
    for (const x of list) {
      if (!x || typeof x !== 'object' || !resolveItem(stock, x)) no('item');
      if (num(x.qty, 0, 100000) === null) no('qty');
    }
    return;
  }

  if (type === 'handover') {
    if (!lead) no('role');
    const sig = typeof p.signature === 'string' && UUID_RE.test(p.signature) ? p.signature : null;
    const rating = int(p.rating, 1, 5, 0) || null;
    await db.batch([
      db.prepare("UPDATE stages SET status = 'done', started_at = COALESCE(started_at, ?), ended_at = ?, checklist_json = ? WHERE job_id = ? AND stage = 9")
        .bind(at, at, JSON.stringify({ signature: sig, name: str(p.name, 80) || null, note: str(p.note, 1000) || null }), j),
      db.prepare("UPDATE jobs SET status = CASE WHEN status IN ('booked','confirmed','in_progress') THEN 'done' ELSE status END, done_at = COALESCE(done_at, ?), rating = COALESCE(?, rating), client_comment = COALESCE(?, client_comment), updated_at = ? WHERE id = ?")
        .bind(at, rating, str(p.note, 1000) || null, nowIso(), j),
    ]);
    later(env, () => notify.done(env, j));
    return;
  }
}

/** подпись для журнала событий заказа (Пульт) */
export function eventText(type: string, payload: string | null) {
  const p = json<Record<string, unknown>>(payload, {});
  const stage = (n: unknown) => STAGES[Number(n) - 1]?.t.ru || `шаг ${n}`;
  const room = (r: unknown) => BOX_ROOMS.find((x) => x.id === r)?.n.ru || '';
  switch (type) {
    case 'day_start': return 'Начал день';
    case 'day_end': return 'Закончил день';
    case 'break_start': return 'Перерыв';
    case 'break_end': return 'Конец перерыва';
    case 'arrive': return 'Прибыл';
    case 'leave': return 'Уехал';
    case 'stage_start': return `Начат шаг: ${stage(p.stage)}`;
    case 'stage_done': return `Готов шаг: ${stage(p.stage)}`;
    case 'stage_skip': return `Пропущен шаг: ${stage(p.stage)}`;
    case 'stage_reopen': return `Снова открыт шаг: ${stage(p.stage)}`;
    case 'box_pack': return `Коробка ${p.code} упакована · ${room(p.room)}${p.contents ? ` · ${p.contents}` : ''}`;
    case 'box_load': return `Коробка ${p.code} в бусе`;
    case 'box_unload': return `Коробка ${p.code} выгружена`;
    case 'box_place': return `Коробка ${p.code} в комнате`;
    case 'box_unpack': return `Коробка ${p.code} распакована`;
    case 'item_step': return `Вещь: пройдено этапов — ${p.step}`;
    case 'change_propose': return `Предложена доп. работа: ${p.title || p.extra || ''}`;
    case 'change_sign': return bool(p.approve) ? 'Клиент подписал доп. работу' : 'Клиент отказался от доп. работы';
    case 'change_done': return 'Доп. работа сделана';
    case 'incident': return `Происшествие: ${p.kind}${p.text ? ` — ${p.text}` : ''}`;
    case 'payment': return `Оплата ${(Number(p.amount) / 100).toFixed(2)} zł · ${p.method}`;
    case 'handover': return `Приёмка подписана${p.rating ? ` · оценка ${p.rating}` : ''}`;
    case 'note': return `Заметка: ${p.text || ''}`;
    case 'van_check': return `Проверка буса${p.odo ? ` · одометр ${p.odo}` : ''}${Array.isArray(p.missing) && p.missing.length ? ` · не хватает: ${(p.missing as number[]).map((i) => VAN_KIT[i]?.ru || i).join(', ')}` : ' · всё на месте'}`;
    case 'materials': return `Материалы (бригадир): ${Array.isArray(p.items) ? (p.items as Record<string, unknown>[]).map((x) => `${x.code || x.kind || 'позиция'} ${x.qty}`).join(', ') : ''}`;
    case 'off_ask': return `Просьба о выходном: ${p.from || ''}${p.to && p.to !== p.from ? ` – ${p.to}` : ''}`;
    case 'materials_written': return 'Материалы списаны со склада';
    case 'client_msg': return `${p.kind === 'reschedule' ? `Клиент просит перенос${p.date ? ` на ${p.date}` : ''}` : p.kind === 'cancel' ? 'Клиент просит отменить переезд' : 'Сообщение клиента'}${p.text ? `: ${p.text}` : ''}`;
    case 'client_claim': return `Рекламация клиента${p.text ? `: ${p.text}` : ''}`;
    case 'client_note': return `Заметка клиента для бригады${p.from ? ` · откуда: ${p.from}` : ''}${p.to ? ` · куда: ${p.to}` : ''}`;
    case 'day_closed': return 'День закрыт менеджером';
    case 'client_forgotten': return 'Данные клиента удалены (RODO)';
    case 'lead_created': return `Новая заявка${p.source ? ` (${({ site: 'сайт', phone: 'телефон', whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', referral: 'рекомендация', other: 'другое' } as Record<string, string>)[String(p.source)] || p.source})` : ''}`;
    case 'lead_status': return `Статус заявки: ${({ new: 'новая', contacted: 'связались', video: 'ждём видео', offer_sent: 'оферта отправлена', won: 'выиграна', lost: 'потеряна' } as Record<string, string>)[String(p.status)] || p.status}${p.reason ? ` — ${p.reason}` : ''}`;
    case 'offer_sent': return `Оферта отправлена${p.total ? ` · ${new Intl.NumberFormat('ru').format(Number(p.total))} zł` : ''}`;
    case 'job_created': return 'Заказ создан';
    case 'job_updated': return 'Заказ изменён в Пульте';
    case 'crew_set': return 'Назначена бригада';
    case 'offer_accepted': return 'Клиент принял оферту';
    case 'client_change': return p.approve ? 'Клиент согласовал доп. работу по ссылке' : 'Клиент отказался от доп. работы';
    case 'client_rating': return `Клиент поставил оценку ${p.rating}`;
    default: return type;
  }
}
