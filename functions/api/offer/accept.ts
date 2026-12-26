/**
 * POST /api/offer/accept { id, s, agree: true } — клиент принимает оферту → отметка + сообщение в Telegram.
 * С базой MELBUS OS сразу создаётся заказ, а клиент получает ссылку на свой кабинет переезда (track).
 */
import { measured } from '../../../server/os/db';
import { json, type Env } from '../../../server/env';
import { publicOffer, offerAcceptedMsg, ID_RE, type Offer } from '../../../server/offer';
import { verify } from '../../../server/sign';
import { sendTelegram, esc } from '../../../server/telegram';
import { offerLoad, offerAccept, trackUrl } from '../../../server/os/bridge';

export const onRequestPost: PagesFunction<Env> = ({ request, env: base }) => measured(base, async (env) => {
  let b: { id?: string; s?: string; agree?: boolean };
  try { b = await request.json(); } catch { return json({ ok: false, error: 'bad_request' }, 400); }
  const id = String(b.id || '');
  if ((!env.DB && !env.VIDEOS) || !ID_RE.test(id) || !(await verify(env, `offer:${id}`, b.s ?? null))) return json({ ok: false, error: 'not_found' }, 404);
  if (b.agree !== true) return json({ ok: false, error: 'agree' }, 400);
  const origin = new URL(request.url).origin;

  if (env.DB) {
    const o = await offerLoad(env, id);
    if (o) {
      const { jobId: had, ...offer } = o;
      if (o.status === 'accepted') return json({ ok: true, offer: publicOffer(offer as Offer), track: had ? await trackUrl(env, origin, had, o.lang) : '' });
      if (Date.now() > Date.parse(o.validUntil)) return json({ ok: false, error: 'expired' }, 410);
      const jobId = await offerAccept(env, offer as Offer, request.headers.get('cf-connecting-ip'));
      const track = jobId ? await trackUrl(env, origin, jobId, o.lang) : '';
      const extra = jobId ? `\nЗаказ <b>${esc(jobId)}</b> создан — назначьте бригаду: <a href="${origin}/team/#/job/${encodeURIComponent(jobId)}">Пульт</a>` : '';
      await sendTelegram(env, offerAcceptedMsg(offer as Offer) + extra).catch((e) => console.error('telegram', e));
      return json({ ok: true, offer: publicOffer({ ...(offer as Offer), status: 'accepted', acceptedAt: new Date().toISOString() }), track });
    }
  }
  if (!env.VIDEOS) return json({ ok: false, error: 'not_found' }, 404);
  const key = `offers/${id}.json`;
  const obj = await env.VIDEOS.get(key);
  if (!obj) return json({ ok: false, error: 'not_found' }, 404);
  const o = (await obj.json()) as Offer;
  if (o.status === 'accepted') return json({ ok: true, offer: publicOffer(o) }); // повторное нажатие — без второго сообщения
  if (Date.now() > Date.parse(o.validUntil)) return json({ ok: false, error: 'expired' }, 410);
  o.status = 'accepted';
  o.acceptedAt = new Date().toISOString();
  await env.VIDEOS.put(key, JSON.stringify(o), { httpMetadata: { contentType: 'application/json' } });
  await sendTelegram(env, offerAcceptedMsg(o)).catch((e) => console.error('telegram', e));
  return json({ ok: true, offer: publicOffer(o) });
});
