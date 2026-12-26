/*
 * Пульт MELBUS — готовые тексты клиенту (GET crm/msg): шаблон на языке клиента с подставленными именем, датой, ценой и ссылкой;
 * менеджер видит текст, может поправить и открывает WhatsApp (текст подставится сам) или Telegram (текст копируется — вставить).
 * T.msgModal({ job | lead, tpl?, via?: 'wa' | 'tg' }), T.contactBtns(phone, { job | lead }) — кнопки «Позвонить · WhatsApp · Telegram».
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const enc = encodeURIComponent;

  T.contactBtns = (phone, ref, cls = '') => (phone ? `<a class="btn ${cls}" href="${T.tel(phone)}">${ico('phone')}Позвонить</a><button class="btn ${cls}" type="button" data-msg="wa" ${ref.job ? `data-job="${esc(ref.job)}"` : `data-lead="${esc(ref.lead)}"`}>${ico('chat')}WhatsApp</button><button class="btn ${cls}" type="button" data-msg="tg" ${ref.job ? `data-job="${esc(ref.job)}"` : `data-lead="${esc(ref.lead)}"`}>${ico('tg')}Telegram</button>` : '');
  // кнопки работают на любой странице
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-msg]'); if (b) T.msgModal({ job: b.dataset.job, lead: b.dataset.lead, via: b.dataset.msg, tpl: b.dataset.tpl }); });

  T.msgModal = async ({ job, lead, tpl, via = 'wa' }) => {
    const ref = job ? `job=${enc(job)}` : `lead=${enc(lead)}`;
    const load = (t) => T.api('GET', `crm/msg?${ref}&tpl=${enc(t)}`);
    let r;
    try { r = await load(tpl || (job ? 'confirm' : 'offer')); }
    catch (e) { if (e.code === 'tpl') { try { r = await load('no_answer'); } catch (e2) { T.fail(e2); return; } } else { T.fail(e); return; } }
    const inn = T.modal(`<h3>Сообщение клиенту</h3>
      <p class="muted">Текст на языке клиента — ${esc((T.LANGS[r.lang] || r.lang || '').toLowerCase())}. Прочитайте и поправьте, если нужно: клиент получит именно его.</p>
      <div class="chips" role="group" aria-label="Что написать">${(r.templates || []).map((t) => `<button class="chip ${t.id === r.tpl ? 'on' : ''}" type="button" data-tpl="${esc(t.id)}">${esc(MOS.t(t.t, 'ru'))}</button>`).join('')}</div>
      <textarea class="msg-ta" data-text aria-label="Текст сообщения" maxlength="2000">${esc(r.text)}</textarea>
      ${r.phone ? '' : `<p class="warn-t">У клиента не записан телефон — текст можно только скопировать.</p>`}
      <div class="facts"><button class="btn" type="button" data-cp>${ico('copy')}Скопировать</button>
        ${r.phone ? `<a class="btn ${via === 'tg' ? 'btn--tape' : ''}" data-tg href="${esc(r.tg || '#')}" target="_blank" rel="noopener">${ico('tg')}Открыть Telegram</a><a class="btn ${via === 'tg' ? '' : 'btn--tape'}" data-wa href="${esc(r.wa || '#')}" target="_blank" rel="noopener">${ico('chat')}Открыть WhatsApp</a>` : ''}</div>
      <p class="hint" style="margin:0">WhatsApp откроется с этим текстом. В Telegram текст нужно вставить: мы его скопируем.</p>`, { wide: true, focus: false });
    const ta = T.$('[data-text]', inn), wa = T.$('[data-wa]', inn);
    const sync = () => { if (wa && r.phone) wa.href = T.wa(r.phone, ta.value); };
    ta.addEventListener('input', sync);
    T.$('[data-cp]', inn).addEventListener('click', () => T.copy(ta.value, 'Текст скопирован'));
    T.$('[data-tg]', inn)?.addEventListener('click', () => { T.copy(ta.value, 'Текст скопирован — вставьте его в Telegram'); });
    T.$$('[data-tpl]', inn).forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { r = await load(b.dataset.tpl); ta.value = r.text; sync(); T.$$('[data-tpl]', inn).forEach((x) => x.classList.toggle('on', x === b)); }
      catch (e) { T.fail(e); } finally { b.disabled = false; }
    }));
  };
})();
