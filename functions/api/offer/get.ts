/** GET /api/offer/get?id=…&s=… — оферта для клиента (по подписанной ссылке). База MELBUS OS, иначе R2. */
import { measured } from '../../../server/os/db';
import { json, type Env } from '../../../server/env';
import { publicOffer, ID_RE, type Offer } from '../../../server/offer';
import { verify } from '../../../server/sign';
import { offerLoad, offerViewed, trackUrl } from '../../../server/os/bridge';

export const onRequestGet: PagesFunction<Env> = ({ request, env: base }) => measured(base, async (env) => {
  const u = new URL(request.url);
  const id = u.searchParams.get('id') || '';
  if ((!env.DB && !env.VIDEOS) || !ID_RE.test(id) || !(await verify(env, `offer:${id}`, u.searchParams.get('s')))) return json({ ok: false, error: 'not_found' }, 404);
  let o: (Offer & { jobId?: string | null }) | null = null;
  if (env.DB) o = await offerLoad(env, id);
  if (!o && env.VIDEOS) { const obj = await env.VIDEOS.get(`offers/${id}.json`); if (obj) o = (await obj.json()) as Offer; }
  if (!o) return json({ ok: false, error: 'not_found' }, 404);
  if (env.DB) await offerViewed(env, id).catch(() => {});
  const track = env.DB && o.jobId ? await trackUrl(env, u.origin, o.jobId, o.lang) : '';
  const { jobId, ...rest } = o;
  return json({ ok: true, offer: publicOffer(rest as Offer), track });
});
