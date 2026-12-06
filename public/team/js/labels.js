/*
 * Пульт MELBUS — наклейки на коробки: N новых кодов из базы (POST crm/labels) → лист A4, 10 наклеек 99 × 57 мм (2 × 5):
 * логотип, код MB-XXXXX, настоящий QR на https://<сайт>/b/<код>, поле «комната / №», галочка «хрупкое».
 * Печать — только листы, без полей (@media print в team.css). Последняя партия хранится в браузере — можно допечатать.
 */
(() => {
  'use strict';
  const { esc, ico } = T;
  const KEY = 'mos-team-labels-v1';
  let batch = null, room = '', count = 10;
  try { batch = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { batch = null; }

  const lum = (hex) => { const m = String(hex).replace('#', '').match(/.{2}/g) || ['ff', 'ff', 'ff']; const [r, g, b] = m.map((x) => parseInt(x, 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };
  function label(code, i, rm) {
    const R = rm ? T.room(rm) : null;
    const c = R ? R.c : '#DCE1E7', ci = lum(c) > 0.6 ? '#10161D' : '#FFFFFF';
    const qr = MOS.qrSvg(`https://${location.host}/b/${code}`, { margin: 0 });
    return `<div class="lab" style="--c:${c};--ci:${ci};--i:${i % 10}">
      <div class="lab__strip"><span>${R ? esc(R.n) : ''}</span></div>
      <div class="lab__mid">
        <img class="lab__logo" src="/brand/melbus-light.svg" alt="MELBUS">
        ${R ? `<div class="lab__room">${esc(R.n)}</div>` : ''}
        <div class="lab__fields">${R ? '' : '<span>Комната <b></b></span>'}<div class="row"><span>№ <b></b></span><span><i class="lab__box"></i>Хрупкое</span></div></div>
        <div class="lab__code">${esc(code)}</div>
      </div>
      <div class="lab__qr">${qr || '<small>QR не загрузился</small>'}<small>Сканируйте —<br>что внутри</small></div>
      <i class="lab__tape"></i>
    </div>`;
  }
  const sheets = (codes, rm) => {
    let h = '';
    for (let s = 0; s < codes.length; s += 10) h += `<div class="sheet">${codes.slice(s, s + 10).map((c, i) => label(c, i, rm)).join('')}</div>`;
    return h;
  };

  // на узком экране лист уменьшаем целиком (zoom), печатается всегда 1:1
  function fit() {
    const wrap = T.$('.sheets'); if (!wrap) return;
    const w = wrap.clientWidth, mm = 210 * 96 / 25.4;
    T.$$('.sheet', wrap).forEach((s) => { s.style.zoom = w < mm + 8 ? String(Math.max(0.3, (w - 8) / mm)) : ''; });
  }
  addEventListener('resize', () => { if (T.cur()?.page === 'labels') fit(); });
  const toPrint = () => { const p = T.$('#print'); if (p && batch) p.innerHTML = sheets(batch.codes, batch.room); };
  addEventListener('beforeprint', () => { if (T.cur()?.page === 'labels') toPrint(); });

  T.page('labels', {
    title: 'Наклейки',
    async render() {
      let stock = null;
      try { stock = (await T.api('GET', 'crm/boxes')).boxes; } catch { stock = null; }
      const n = (s) => (stock || []).filter((x) => s.includes(x.status)).reduce((a, x) => a + Number(x.n), 0);
      const rooms = T.S.meta?.rooms || [];
      return `${T.head('Лист A4 · 10 наклеек 99 × 57 мм', 'Наклейки на коробки', batch ? `<button class="btn btn--tape" type="button" data-print>${ico('print')}Печать</button>` : '')}
      ${stock ? `<div class="kpis kpis--3"><div class="kpi" style="--i:0"><span>Свободные наклейки</span><b data-drum>${n(['free'])}</b><small>напечатаны, ещё не на коробке</small></div><div class="kpi" style="--i:1"><span>Сейчас на заказах</span><b data-drum>${n(['packed', 'loaded', 'unloaded', 'placed'])}</b><small>упакованы, в бусе или в комнате</small></div><div class="kpi" style="--i:2"><span>Всего кодов</span><b data-drum>${stock.reduce((a, x) => a + Number(x.n), 0)}</b><small>каждый код — один раз</small></div></div>` : ''}
      <section class="card" style="margin-bottom:20px"><div class="card__h"><h2>Новая партия</h2></div>
        <form class="lbl-tools" data-gen novalidate>
          <label class="fld"><span>Сколько наклеек</span><input name="count" type="number" min="1" max="500" step="1" value="${count}" required></label>
          <label class="fld"><span>Полоса комнаты</span><select name="room"><option value="">Без комнаты — вписать от руки</option>${rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === room ? 'selected' : ''}>${esc(MOS.t(r.n, 'ru'))}</option>`).join('')}</select></label>
          <div class="chips" style="align-self:center">${[10, 20, 50, 100].map((k) => `<button class="chip" type="button" data-n="${k}">${k}</button>`).join('')}</div>
          <button class="btn btn--tape" type="submit" style="min-height:42px">${ico('labels')}Создать коды</button>
        </form>
        <p class="hint">Каждый код уникален и сразу записывается в базу. QR ведёт на страницу коробки <span class="mono">${esc(location.host)}/b/MB-…</span>: бригада сканирует его при упаковке, погрузке и выгрузке, клиент — чтобы увидеть, что внутри. Номер коробки в заказе приложение ставит само; комнату бригада выбирает при упаковке.</p></section>
      ${batch ? `<div class="card__h"><h2>Партия: ${batch.codes.length} ${T.plural(batch.codes.length, 'наклейка', 'наклейки', 'наклеек')} · ${Math.ceil(batch.codes.length / 10)} ${T.plural(Math.ceil(batch.codes.length / 10), 'лист', 'листа', 'листов')}</h2><span class="muted">создана ${esc(T.dt(batch.at))}${batch.room ? ' · ' + esc(T.room(batch.room).n) : ''}</span></div>
        <p class="hint" style="margin-top:0">Печать: A4, масштаб 100 %, без полей. Самоклеящаяся бумага 2 × 5 (99 × 57 мм).</p>
        <div class="sheets">${sheets(batch.codes, batch.room)}</div>`
        : T.empty('Создайте партию — листы появятся здесь, готовые к печати.', 'labels')}`;
    },
    after() {
      const f = T.$('[data-gen]');
      T.$$('[data-n]', f).forEach((b) => b.addEventListener('click', () => { f.count.value = b.dataset.n; }));
      f.room.addEventListener('change', () => { room = f.room.value; });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const n = parseInt(f.count.value, 10);
        if (!(n >= 1 && n <= 500)) { T.toast('От 1 до 500 наклеек за раз', { bad: true }); return; }
        count = n; room = f.room.value;
        const btn = T.$('button[type=submit]', f); btn.disabled = true;
        try {
          const r = await T.api('POST', 'crm/labels', { count: n });
          batch = { codes: r.codes, room, at: new Date().toISOString() };
          try { localStorage.setItem(KEY, JSON.stringify(batch)); } catch { /* без хранилища — только на экране */ }
          T.toast(`Создано ${r.codes.length} ${T.plural(r.codes.length, 'код', 'кода', 'кодов')} — проверьте лист и нажмите «Печать»`);
          await T.refresh();
          T.$('.sheets')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e2) { T.fail(e2); } finally { if (btn.isConnected) btn.disabled = false; }
      });
      T.$('[data-print]')?.addEventListener('click', () => { toPrint(); window.print(); });
      fit();
    },
  });
})();
