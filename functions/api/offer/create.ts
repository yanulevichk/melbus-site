/**
 * POST /api/offer/create — менеджер создаёт оферту. Доступ: вход в Пульт (владелец/менеджер) или заголовок x-team-key = TEAM_KEY.
 * Хранение: база MELBUS OS (если подключена) — оферта видна в Пульте; иначе R2 (как раньше).
 * Ответ: { ok, id, url, offer } — url отправляем клиенту.
 */
import { json, rand, type Env } from '../../../server/env';
import { buildOffer, publicOffer, offerUrl, offerCreatedMsg, ID_RE, type Offer, type OfferInput } from '../../../server/offer';
import { sign, sameSecret } from '../../../server/sign';
import { sendTelegram } from '../../../server/telegram';
import { ensureSchema, measured } from '../../../server/os/db';
import { whoami, OFFICE } from '../../../server/os/auth';
import { offerSave, offerLoad } from '../../../server/os/bridge';

export const onRequestPost: PagesFunction<Env> = ({ request, env: base }) => measured(base, async (env) => {
  if (!env.DB && (!env.TEAM_KEY || !env.VIDEOS)) return json({ ok: false, error: 'not_configured' }, 501);
  let actor: string | null = null;
  if (env.DB) {
    await ensureSchema(env);
    const me = await whoami(env, request);
    if (me && OFFICE.includes(me.role)) actor = me.id;
  }
  if (!actor && !(await sameSecret(request.headers.get('x-team-key'), env.TEAM_KEY))) return json({ ok: false, error: 'bad_key' }, 401);
  let x: OfferInput;
  try { x = await request.json(); } catch { return json({ ok: false, error: 'bad_request' }, 400); }
  const d = new Date();
  const id = x.quoteId && ID_RE.test(x.quoteId) ? x.quoteId
    : `M-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}-${rand(4).toUpperCase()}`;
  const offer = buildOffer(id, x, d);
  const url = offerUrl(new URL(request.url).origin, offer, await sign(env, `offer:${id}`));
  if (env.DB) {
    const old = await offerLoad(env, id);
    if (old?.status === 'accepted') return json({ ok: false, error: 'already_accepted', id }, 409);
    await offerSave(env, offer, url, actor);
  } else {
    const key = `offers/${id}.json`;
    const old = await env.VIDEOS!.get(key);
    if (old && ((await old.json()) as Offer).status === 'accepted') return json({ ok: false, error: 'already_accepted', id }, 409);
    await env.VIDEOS!.put(key, JSON.stringify(offer), { httpMetadata: { contentType: 'application/json' } });
  }
  await sendTelegram(env, offerCreatedMsg(offer, url)).catch((e) => console.error('telegram', e));
  return json({ ok: true, id, url, offer: publicOffer(offer) });
});
