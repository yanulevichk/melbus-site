/** MELBUS OS — все адреса /api/os/* (Пульт, приложение бригады, страница клиента). Логика — server/os/router.ts. */
import type { Env } from '../../../server/env';
import { handle } from '../../../server/os/router';

export const onRequest: PagesFunction<Env> = ({ request, env, params }) =>
  handle(request, env, ([] as string[]).concat(params.path || []).filter(Boolean).join('/'));
