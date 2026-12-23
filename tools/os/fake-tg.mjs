// Поддельный Telegram Bot API для проверки MELBUS OS на своём компьютере (настоящему Telegram ничего не уходит).
// Запуск: node tools/os/fake-tg.mjs [порт=8799] [токен=123:TEST]   → серверу MELBUS OS: --binding TELEGRAM_API=http://localhost:8799
// Принимает POST /bot<токен>/<метод> (getMe, setWebhook, getWebhookInfo, deleteWebhook, sendMessage) и запоминает вызовы.
// Для тестов:  GET /_calls — все вызовы [{ n, method, body, at }];  POST /_reset — забыть всё;
//   POST /_block { chat_id } — этот чат «заблокировал бота» (sendMessage → 403);
//   POST /_update { …update } — доставить обновление на адрес webhook с секретным заголовком, как это делает Telegram → { status }.
// Сам токен в вызовах не хранится.
import http from 'node:http';

export function start(port = 8799, token = '123:TEST') {
  let calls = [], blocked = new Set(), hook = { url: '', secret_token: '' }, n = 0;
  const json = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  const read = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } }); });
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/_calls') return json(res, 200, calls);
    if (url.pathname === '/_hook') return json(res, 200, { url: hook.url, set: !!hook.url });
    if (url.pathname === '/_reset') { calls = []; blocked = new Set(); return json(res, 200, { ok: true }); }
    if (url.pathname === '/_block') { blocked.add(String((await read(req)).chat_id)); return json(res, 200, { ok: true }); }
    if (url.pathname === '/_update') {
      if (!hook.url) return json(res, 409, { ok: false, error: 'webhook_not_set' });
      const body = await read(req);
      const secret = url.searchParams.get('secret') ?? hook.secret_token;   // ?secret=… — проверить отказ при чужом секрете
      const r = await fetch(hook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify(body) }).catch(() => null);
      return json(res, 200, { ok: !!r, status: r ? r.status : 0 });
    }
    const m = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname);
    if (!m) return json(res, 404, { ok: false, error_code: 404, description: 'Not Found' });
    if (m[1] !== token) return json(res, 401, { ok: false, error_code: 401, description: 'Unauthorized' });
    const body = await read(req), method = m[2];
    calls.push({ n: ++n, method, body, at: new Date().toISOString() });
    if (method === 'getMe') return json(res, 200, { ok: true, result: { id: 123, is_bot: true, first_name: 'Melbus заявки', username: 'Melbus_bot' } });
    if (method === 'setWebhook') { hook = { url: String(body.url || ''), secret_token: String(body.secret_token || '') }; return json(res, 200, { ok: true, result: true, description: 'Webhook was set' }); }
    if (method === 'deleteWebhook') { hook = { url: '', secret_token: '' }; return json(res, 200, { ok: true, result: true }); }
    if (method === 'getWebhookInfo') return json(res, 200, { ok: true, result: { url: hook.url, has_custom_certificate: false, pending_update_count: 0 } });
    if (method === 'sendMessage') {
      if (blocked.has(String(body.chat_id))) return json(res, 403, { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' });
      if (!body.chat_id || !body.text) return json(res, 400, { ok: false, error_code: 400, description: 'Bad Request: message text is empty' });
      return json(res, 200, { ok: true, result: { message_id: n, date: Math.floor(Date.now() / 1000), chat: { id: body.chat_id }, text: body.text } });
    }
    return json(res, 400, { ok: false, error_code: 400, description: `Bad Request: unknown method ${method}` });
  });
  return new Promise((ok, no) => { srv.once('error', no); srv.listen(port, () => ok(srv)); });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const port = Number(process.argv[2]) || 8799;
  await start(port, process.argv[3] || '123:TEST');
  console.log(`Поддельный Telegram: http://localhost:${port}  (вызовы — /_calls)`);
}
