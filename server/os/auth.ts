/**
 * MELBUS OS — вход сотрудников.
 * Пульт (владелец, менеджер): телефон + пароль (от 8 знаков). Бригада: телефон + PIN из 4 цифр (выдаёт менеджер).
 * Первый вход владельца: пароль команды TEAM_KEY (секрет в Cloudflare) → создаётся владелец со своим паролем.
 * Сессия — случайный токен в cookie (HttpOnly, 30 дней), в базе хранится только его SHA-256.
 * 5 неверных попыток на номер → пауза 15 минут.
 */
import type { Env } from '../env';
import { fail, nowIso, rid, phoneNorm, str, type Lang } from './db';
import { sameSecret } from '../sign';

export type Role = 'owner' | 'manager' | 'lead' | 'mover' | 'packer' | 'driver';
export interface Staff { id: string; name: string; phone: string; role: Role; lang: Lang; active: number; cost_hour: number; monitoring_ok: string | null }
export const OFFICE: Role[] = ['owner', 'manager'];
export const CREW: Role[] = ['lead', 'mover', 'packer', 'driver'];

const COOKIE = 'mos';
const DAYS = 30;
const ITER = 20000;
const te = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (data: string | ArrayBuffer) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? te.encode(data) : data));

/** «перец» из секрета сервера: без него украденная база не даёт подобрать PIN */
const pepper = (env: Env) => env.LINK_SECRET || env.TEAM_KEY || 'melbus';

async function derive(env: Env, secret: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey('raw', te.encode(`${secret}|${pepper(env)}`), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
export async function hashSecret(env: Env, secret: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await derive(env, secret, salt, ITER))}`;
}
async function checkSecret(env: Env, secret: string, stored: string | null) {
  const [alg, iter, salt, hash] = (stored || '').split('$');
  if (alg !== 'pbkdf2' || !hash) { await derive(env, secret, new Uint8Array(16), ITER); return false; } // то же время ответа
  const got = await derive(env, secret, unb64(salt), Number(iter));
  const want = unb64(hash);
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export const isCrew = (r: Role) => CREW.includes(r);
/** PIN бригады — 4–6 цифр; пароль Пульта — от 8 знаков */
export const secretOk = (role: Role, s: string) => (isCrew(role) ? /^\d{4,6}$/.test(s) : s.length >= 8 && s.length <= 100);
export const newPin = () => String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000));

function cookie(token: string, maxAge: number, req: Request) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
const readCookie = (req: Request) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`));
  return m ? m[1] : '';
};

async function openSession(env: Env, staffId: string, req: Request) {
  const token = rid(40, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789');
  const exp = new Date(Date.now() + DAYS * 864e5).toISOString();
  await env.DB!.batch([
    env.DB!.prepare('INSERT INTO sessions(id, staff_id, expires_at, ua) VALUES(?,?,?,?)').bind(await sha256(token), staffId, exp, str(req.headers.get('user-agent'), 200)),
    env.DB!.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowIso()),
  ]);
  return cookie(token, DAYS * 86400, req);
}

/** кто вошёл (или null) */
export async function whoami(env: Env, req: Request): Promise<Staff | null> {
  const token = readCookie(req);
  if (!token) return null;
  return env.DB!.prepare(
    `SELECT s.id, s.name, s.phone, s.role, s.lang, s.active, s.cost_hour, s.monitoring_ok FROM sessions x JOIN staff s ON s.id = x.staff_id
     WHERE x.id = ? AND x.expires_at > ? AND s.active = 1`,
  ).bind(await sha256(token), nowIso()).first<Staff>();
}

export async function need(env: Env, req: Request, roles?: Role[]): Promise<Staff> {
  const me = await whoami(env, req);
  if (!me) fail(401, 'login');
  if (roles && !roles.includes(me!.role)) fail(403, 'role');
  return me!;
}

async function tooMany(env: Env, key: string) {
  const r = await env.DB!.prepare('SELECT n, until FROM login_fail WHERE key = ?').bind(key).first<{ n: number; until: string | null }>();
  return !!(r?.until && r.until > nowIso());
}
async function failed(env: Env, key: string) {
  await env.DB!.prepare(
    `INSERT INTO login_fail(key, n) VALUES(?, 1) ON CONFLICT(key) DO UPDATE SET
       n = CASE WHEN until IS NOT NULL AND until <= ?2 THEN 1 ELSE n + 1 END,
       until = CASE WHEN (CASE WHEN until IS NOT NULL AND until <= ?2 THEN 1 ELSE n + 1 END) >= 5 THEN ?3 ELSE NULL END`,
  ).bind(key, nowIso(), new Date(Date.now() + 15 * 60e3).toISOString()).run();
}

export async function login(env: Env, req: Request, b: { phone?: unknown; secret?: unknown }) {
  const phone = phoneNorm(b.phone);
  const secret = str(b.secret, 100);
  if (!phone || !secret) fail(400, 'phone');
  const key = `p:${phone}`;
  if (await tooMany(env, key)) fail(429, 'wait');
  const s = await env.DB!.prepare('SELECT id, role, secret_hash, active FROM staff WHERE phone = ?').bind(phone).first<{ id: string; role: Role; secret_hash: string | null; active: number }>();
  const good = await checkSecret(env, secret, s?.secret_hash || null);
  if (!s || !s.active || !good) { await failed(env, key); fail(401, 'wrong'); }
  await env.DB!.prepare('DELETE FROM login_fail WHERE key = ?').bind(key).run();
  return openSession(env, s!.id, req);
}

/** Первый запуск: сотрудников ещё нет → владелец входит паролем команды и задаёт свой пароль. */
export async function setupOwner(env: Env, req: Request, b: { key?: unknown; name?: unknown; phone?: unknown; password?: unknown }) {
  const n = await env.DB!.prepare('SELECT COUNT(*) AS n FROM staff').first<{ n: number }>();
  if ((n?.n || 0) > 0) fail(409, 'done');
  if (!env.TEAM_KEY) fail(501, 'no_team_key');
  if (await tooMany(env, 'setup')) fail(429, 'wait');
  const given = str(b.key, 200);
  if (!(await sameSecret(given, env.TEAM_KEY))) { await failed(env, 'setup'); fail(401, 'wrong'); }
  const name = str(b.name, 60), phone = phoneNorm(b.phone), pass = str(b.password, 100);
  if (!name) fail(400, 'name');
  if (!phone) fail(400, 'phone');
  if (!secretOk('owner', pass)) fail(400, 'password');
  const id = `s_${rid(8)}`;
  await env.DB!.prepare('INSERT INTO staff(id, name, phone, role, lang, secret_hash) VALUES(?,?,?,?,?,?)')
    .bind(id, name, phone, 'owner', 'ru', await hashSecret(env, pass)).run();
  return openSession(env, id, req);
}

export async function logout(env: Env, req: Request) {
  const token = readCookie(req);
  if (token) await env.DB!.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256(token)).run();
  return cookie('x'.repeat(20), 0, req);
}

/** все сессии сотрудника закрыть (сброс PIN, увольнение) */
export const dropSessions = (env: Env, staffId: string) => env.DB!.prepare('DELETE FROM sessions WHERE staff_id = ?').bind(staffId);
