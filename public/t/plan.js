/*
 * MELBUS — кабинет клиента /t/, этап 2 (23.12.2026, docs/crm/STAGE2.md §12.2–4, 9): до переезда.
 *   «Оплата» — итог, оплачено, осталось; задаток: сумма и как оплатить (BLIK на телефон / перевод — из GET public.pay,
 *      кнопки «Скопировать» для счёта и названия перевода = номер заказа); реквизиты не заданы — «Задаток уточнит менеджер»;
 *   «Как подготовиться» — список по пакету (1 бус с водителем · 2 перевозка · 3 под ключ), галочки хранятся на телефоне;
 *   «Заметка для бригады» — домофон, где встать (POST t/<токен>/note), пока переезд не начался;
 *   «Написать менеджеру», «Попросить перенос», отмена (POST t/<токен>/message) + список отправленного (job.messages).
 * Подключается после /t/app.js и регистрирует блоки в window.MTA. Тексты — /t/i18n.js (4 языка).
 */
(() => {
  'use strict';
  const A = window.MTA;
  const { S, U, I, t, zl, esc, $, sk, group, depOwe, pub, FN, ACT, FORM, HELP } = A;
  const dayMonth = (ymd) => U.fmtDate(ymd, { day: 'numeric', month: 'long' });

  /* ---------- оплата ---------- */
  const kv = (label, val, copy) => `<div class="kv"><small>${esc(label)}</small><b>${esc(val)}</b>${copy
    ? `<button type="button" class="copy" data-copy="${esc(copy)}" aria-label="${esc(t('copy'))}: ${esc(label)}">${I.copy}<span>${esc(t('copy'))}</span></button>` : ''}</div>`;

  /** задаток до переезда: получен · как оплатить · «уточнит менеджер» (счёт и телефон не выдумываем — только из настроек фирмы) */
  function depositHtml(j) {
    const g = group(j);
    if (!(j.deposit > 0) || (g !== 'before' && g !== 'today')) return '';
    const owe = depOwe(j), got = j.deposit - owe, p = pub().pay;
    if (owe <= 0) return `<div class="card dep"><p class="note-ok">${I.check}<span>${esc(t('depOkP', { d: zl(j.deposit) }))}</span></p></div>`;
    const head = `<h3>${esc(t('depH', { d: zl(j.deposit) }))}</h3>`;
    const part = got > 0 ? `<p>${esc(t('depPartP', { p: zl(got), d: zl(j.deposit), r: zl(owe) }))}</p>` : '';
    if (!p || (!p.blik_phone && !p.account)) return `<div class="card dep">${head}${part}<p><b>${esc(t('depAskT'))}</b></p><p class="muted">${esc(t('depAskP', { d: zl(owe) }))}</p></div>`;
    // BLIK на телефон вводят как 9 цифр, счёт — без пробелов
    const blik = p.blik_phone ? `<div class="way"><p class="way__t">${esc(t('depBlik'))}</p>${kv(t('depPhone'), p.blik_phone, p.blik_phone.replace(/\D/g, '').replace(/^48(?=\d{9}$)/, ''))}</div>` : '';
    const bank = p.account ? `<div class="way"><p class="way__t">${esc(t('depTransfer'))}</p>${p.account_name ? kv(t('depName'), p.account_name) : ''}${kv(t('depAccount'), U.ibanNice(p.account), p.account.replace(/\s+/g, ''))}</div>` : '';
    return `<div class="card dep">${head}${part || `<p class="muted">${esc(t('depP'))}</p>`}
      <div class="way">${kv(t('depAmount'), zl(owe))}${kv(t('depTitle'), j.id, j.id)}</div>
      ${blik}${blik && bank ? `<p class="or">${esc(t('or'))}</p>` : ''}${bank}
      <p class="small muted">${esc(t('depAfter'))}</p></div>`;
  }

  function moneyHtml(j) {
    if (sk(j) === 'cancelled' || !(j.price > 0 || j.total > 0)) return '';
    const pkg = A.levelName(j.level) || 'MELBUS', hourly = j.pay === 'hourly';
    const rows = [[esc(t(hourly ? 'rowPriceH' : 'rowPrice', { pkg })), zl(j.price)]];
    if (j.extras_total > 0) { rows.push([esc(t('rowExtras')), '+' + zl(j.extras_total)]); rows.push([`<b>${esc(t('rowTotal'))}</b>`, zl(j.total)]); }
    rows.push([esc(t('rowPaid')), zl(j.paid || 0)]);
    const hist = (j.changes || []).filter((c) => c.status !== 'proposed');
    const due = Math.max(0, Number(j.due) || 0);
    const totals = `<div class="card money">
      ${rows.map(([a, b]) => `<div class="money__row"><span>${a}</span><b>${esc(b)}</b></div>`).join('')}
      <div class="money__tot">${due > 0 || !j.paid ? `<span>${esc(t('rowDue'))}</span><span class="money__big" data-num="due">${esc(zl(due))}</span>` : `<span class="note-ok">${I.check}${esc(t('paidAll'))}</span>`}</div>
      ${hist.length ? `<div class="extras"><p class="dlg__h" style="margin:0">${esc(t('rowExtras'))}</p>${hist.map((c) => `<div class="extras__row"><span>${esc(c.title)}${c.qty > 1 ? ` × ${esc(c.qty)}` : ''}</span>
        <span class="chip chip--${esc(c.status)}">${esc(t('cs_' + c.status) || c.status)} · ${c.status === 'rejected' ? `<s>${esc(zl(c.price * c.qty))}</s>` : esc(zl(c.price * c.qty))}</span></div>`).join('')}</div>` : ''}</div>`;
    const dep = depositHtml(j);
    const crew = due > 0 ? `<div class="card paycrew">${I.card}<div><b>${esc(t('payCrewT'))}</b><p>${esc(t('payCrewP'))}${hourly ? ` ${esc(t('hourlyNote'))}` : ''}</p></div></div>` : '';
    // задаток ещё не внесён — сначала он (это главное действие клиента), потом итог
    return `<h2>${esc(t('moneyH'))}</h2>${depOwe(j) > 0 ? dep + totals : totals + dep}${crew}`;
  }

  /* ---------- как подготовиться ---------- */
  const PREP = {
    1: ['ready', 'helpers', 'weight', 'wrap', 'fridge', 'lift', 'keep'],
    2: ['boxes', 'label', 'empty', 'keep', 'fridge', 'washer', 'lift', 'path', 'list'],
    3: ['nopack', 'mark', 'keep', 'night', 'fridge', 'washer', 'lift', 'plan', 'list'],
  };
  const prepIds = (j) => PREP[Number(j.level)] || PREP[2];
  const prepKey = () => `mos-t-prep-${S.token}`;
  const prepGet = () => { try { const a = JSON.parse(U.ls.get(prepKey()) || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch (e) { return []; } };
  function prepHtml(j) {
    const g = group(j);
    if (g !== 'before' && g !== 'today') return '';
    const ids = prepIds(j), done = prepGet().filter((x) => ids.includes(x));
    return `<div class="sec__head"><h2>${esc(t('prepH'))}</h2><span class="sec__aside" data-prepn>${done.length} / ${ids.length}</span></div>
      <div class="card klist">${ids.map((id) => `<label class="kl"><input type="checkbox" data-prep="${id}"${done.includes(id) ? ' checked' : ''}><span class="kl__box" aria-hidden="true">${I.check}</span>
        <span class="kl__t"><b>${esc(t(`prep_${id}T`))}</b><small>${esc(t(`prep_${id}D`))}</small></span></label>`).join('')}</div>
      <p class="tip">${I.check}<span data-prept>${esc(t(done.length === ids.length ? 'prepAll' : 'prepP'))}</span></p>`;
  }
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.prep || !S.job) return;
    const set = new Set(prepGet());
    if (el.checked) set.add(el.dataset.prep); else set.delete(el.dataset.prep);
    U.ls.set(prepKey(), JSON.stringify([...set]));
    const ids = prepIds(S.job), n = ids.filter((x) => set.has(x)).length;
    const cnt = $('[data-prepn]'), tip = $('[data-prept]');
    if (cnt) cnt.textContent = `${n} / ${ids.length}`;
    if (tip) tip.textContent = t(n === ids.length ? 'prepAll' : 'prepP');
    S.sec.prep = prepHtml(S.job);   // страница уже в этом виде — перерисовывать блок не нужно
  });

  /* ---------- заметка для бригады ---------- */
  function noteHtml(j) {
    if (!['booked', 'confirmed'].includes(sk(j)) || (!j.from && !j.to)) return '';
    const f = (k, a) => (a ? `<label class="field">${esc(t(k === 'from' ? 'noteFrom' : 'noteTo', { a: a.address || '' }))}
      <textarea name="${k}" data-keep="note-${k}" rows="2" maxlength="500" placeholder="${esc(t(k === 'from' ? 'notePhFrom' : 'notePhTo'))}">${esc(a.client_note || '')}</textarea></label>` : '');
    return `<h2>${esc(t('noteH'))}</h2><form class="card frm" data-note novalidate><p class="muted">${esc(t('noteP'))}</p>${f('from', j.from)}${f('to', j.to)}
      <p class="err" data-err role="alert" hidden></p>
      ${S.ui.noteOk ? `<p class="note-ok" role="status">${I.check}<span>${esc(t('noteOk', { t: U.fmtTime(S.ui.noteOk) }))}</span></p>` : ''}
      <button type="submit" class="btn btn--dark btn--block">${esc(t('noteSave'))}</button></form>`;
  }
  FORM.push(['[data-note]', (f) => A.busy(f.querySelector('button[type="submit"]'), async () => {
    A.showErr(f, '');
    const body = {};
    for (const k of ['from', 'to']) if (f.elements[k]) body[k] = f.elements[k].value.trim();
    try {
      await MOS.api('POST', `t/${S.token}/note`, body);
      S.ui.noteOk = A.nowIso();
      await A.load();
    } catch (e) {
      A.showErr(f, A.errText(e, { closed: t('noteClosed') }));
      if (e.code === 'closed') A.load();
    }
  })]);

  /* ---------- сообщения менеджеру, перенос, отмена ---------- */
  const KIND = { msg: 'msg', res: 'reschedule', can: 'cancel' };
  const canPlan = (j) => ['booked', 'confirmed'].includes(sk(j));
  const msgTitle = (m) => (m.kind === 'reschedule' ? (U.validYmd(m.date) ? t('mk_rescheduleD', { d: dayMonth(m.date) }) : t('mk_reschedule')) : m.kind === 'cancel' ? t('mk_cancel') : t('mk_msg'));
  function msgPart(j) {
    const f = KIND[S.ui.form] ? S.ui.form : '', sent = S.ui.sent;
    let body;
    if (f) {
      body = `<form class="card frm" data-msg="${KIND[f]}" novalidate><h3 class="frm__h">${esc(t({ msg: 'msgH', res: 'resH', can: 'canH' }[f]))}</h3>
        ${f !== 'msg' ? `<p class="muted">${esc(t(f === 'res' ? 'resP' : 'canP'))}</p>` : ''}
        ${f === 'res' ? `<label class="field">${esc(t('resDate'))}<input type="date" name="date" data-keep="msg-date" min="${U.addDays(U.ymdWarsaw(), 1)}"></label>` : ''}
        <label class="field">${f === 'msg' ? `<span class="sr">${esc(t('msgH'))}</span>` : esc(t(f === 'res' ? 'resWhy' : 'canWhy'))}
          <textarea name="text" data-keep="msg-text-${f}" rows="3" maxlength="1500"${f === 'msg' ? ` placeholder="${esc(t('msgPh'))}"` : ''}></textarea></label>
        <p class="err" data-err role="alert" hidden></p>
        <div class="stack"><button type="submit" class="btn btn--dark btn--block">${esc(t({ msg: 'msgSend', res: 'resSend', can: 'canSend' }[f]))}</button>
          <button type="button" class="btn--text" data-act="form" data-form="">${esc(t('close'))}</button></div></form>`;
    } else {
      const ok = sent ? `<p class="note-ok" role="status">${I.check}<span>${esc(sent.kind === 'reschedule' ? t('resOk', { d: dayMonth(sent.date) }) : sent.kind === 'cancel' ? t('canOk') : t('msgOk', { t: U.fmtTime(sent.at) }))}</span></p>` : '';
      body = `<div class="card frm"><p class="muted">${esc(t('helpP'))}</p>${ok}
        <div class="stack"><button type="button" class="btn btn--dark btn--block" data-act="form" data-form="msg">${I.msg}<span>${esc(t('msgBtn'))}</span></button>
          ${canPlan(j) ? `<button type="button" class="btn btn--block" data-act="form" data-form="res">${esc(t('resBtn'))}</button>
          <button type="button" class="btn--text" data-act="form" data-form="can">${esc(t('canLink'))}</button>` : ''}</div></div>`;
    }
    const list = j.messages || [];
    const msgs = list.length ? `<div class="card msgs"><p class="dlg__h" style="margin:0 0 2px">${esc(t('msgsH'))}</p>${list.map((m) => `<div class="msg">
      <div class="msg__k"><b>${esc(msgTitle(m))}</b><span>${esc(U.fmtDT(m.at))} · ${esc(t(m.seen ? 'msgSeen' : 'msgSent'))}</span></div>${m.text ? `<p>${esc(m.text)}</p>` : ''}</div>`).join('')}</div>` : '';
    return body + msgs;
  }
  HELP.push(msgPart);

  function openForm(name) {
    S.ui.form = name;
    if (name) S.ui.sent = null;
    A.render();
    const f = name && $('#s-help form[data-msg]');
    if (!f) return;
    f.scrollIntoView({ block: 'center', behavior: U.reduce() ? 'auto' : 'smooth' });
    // сразу печатать — только в простом сообщении; поле даты само не открываем (на телефоне выскочил бы календарь)
    if (name === 'msg') f.elements.text.focus({ preventScroll: true });
  }
  ACT.form = (el) => openForm(el.dataset.form || '');
  ACT['go-msg'] = () => openForm('msg');

  FORM.push(['form[data-msg]', (f) => A.busy(f.querySelector('button[type="submit"]'), async () => {
    const kind = f.dataset.msg, text = f.elements.text.value.trim(), date = f.elements.date ? f.elements.date.value : '';
    A.showErr(f, '');
    if (kind === 'msg' && text.length < 2) { A.showErr(f, t('msgNeed')); f.elements.text.focus(); return; }
    if (kind === 'reschedule' && (!U.validYmd(date) || date <= U.ymdWarsaw())) { A.showErr(f, t('resNeed')); f.elements.date.focus(); return; }
    try {
      await MOS.api('POST', `t/${S.token}/message`, { kind, text, ...(date ? { date } : {}) });
      S.ui.form = ''; S.ui.sent = { kind, date, at: A.nowIso() };
      await A.load();
      A.render();
    } catch (e) {
      A.showErr(f, A.errText(e, { text: t(kind === 'reschedule' ? 'resNeed' : 'msgNeed') }));
    }
  })]);

  FN.money = moneyHtml; FN.prep = prepHtml; FN.note = noteHtml;
})();
