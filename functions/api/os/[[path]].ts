/** MELBUS OS — все адреса /api/os/* (Пульт, приложение бригады, страница клиента, Telegram). Логика — server/os/router.ts. */
import type { Env } from '../../../server/env';
import { handle } from '../../../server/os/router';

export const onRequest: PagesFunction<Env> = (c) =>
  handle(c.request, c.env, ([] as string[]).concat(c.params.path || []).filter(Boolean).join('/'), { waitUntil: (p) => c.waitUntil(p) });
