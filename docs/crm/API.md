# MELBUS OS — API (версия 1 · 06.12.2026)

Сервер: Cloudflare Pages Functions, `functions/api/os/[[path]].ts` → `server/os/router.ts`.
База D1 (привязка `DB`) создаётся сама при первом запросе (`server/os/schema.ts`), фото — R2 (`MEDIA`).
Справочники (4 языка) — `src/data/os.ts` + каталоги формы `src/data/move.ts`. Общий клиент для страниц — `/os/api.js` (`window.MOS`).

## Правила

- Адреса: `/api/os/<путь>`. Ответ всегда JSON: `{ "ok": true, … }` или `{ "ok": false, "error": "<код>" }` + HTTP-код.
- **Все изменения (POST/PUT/PATCH) — только с заголовком `x-mos: 1`** (защита от чужих сайтов). `MOS.api()` ставит сам.
- **Все суммы — в грошах** (INTEGER, 1 zł = 100). Показывать: `MOS.zl(gr, lang)`.
- Время — ISO 8601 UTC; дата переезда — `YYYY-MM-DD` (по Варшаве).
- Вход — cookie `mos` (HttpOnly, путь `/api`, 30 дней). Ошибки входа: `401 login` (не вошёл), `403 role` (нет прав).
- Языки: `pl`, `en`, `ru`, `uk`. Тексты справочников — объекты `{ru,pl,uk,en}` → `MOS.t(rec, lang)`.

Частые коды ошибок: `login`, `role`, `not_found`, `bad_json`, `csrf`, `wrong` (неверный PIN/пароль), `wait` (5 ошибок → пауза 15 мин),
`phone`, `name`, `secret`, `phone_taken`, `plate_taken`, `storage_off` (R2 не включён), `db_off` (база не подключена), `offline` (нет сети — только в MOS.api).

## Вход

| Метод | Путь | Тело → ответ |
|---|---|---|
| GET | `me` | → `{ me: {id,name,phone,role,lang,monitoring_ok,…} \| null, setup: bool, today: "2026-12-06", storage: bool }` (`setup: true` — сотрудников нет, нужен первый вход владельца) |
| POST | `auth/setup` | `{ key: TEAM_KEY, name, phone, password }` → cookie. Только когда сотрудников нет. Пароль ≥ 8 знаков |
| POST | `auth/login` | `{ phone, secret }` → cookie. Бригада: PIN 4–6 цифр, Пульт: пароль |
| POST | `auth/logout` | → cookie сброшена |

Роли: `owner`, `manager` (Пульт), `lead` (бригадир), `mover`, `packer`, `driver`.
Телефон можно писать как угодно: `600 111 222`, `+48600111222` — сервер приводит к `+48600111222`.

## Справочники — `GET meta` (без входа, кэш 5 мин)

```
{ rooms: [{id:'kitchen', c:'#F28A1D', n:{ru,pl,uk,en}}, …8],          // комнаты коробок и цвета наклеек
  stages: [{n:1, key:'depart', t, d, client, check:[L…], photos:1, photoKind:'odometer', labels:[L…], cta}, …10],
  flows: { 1:[1,2,5,6,7,9,10], 2:[…без 4 и 8], '2asm':[1…10], 3:[1…10] },  // (у заказа — job.stages)
  item_steps: { asm:[L…5], plain:[L…4], conn:[…], tv:[…] },               // этапы вещи; job.items[i].steps — ключ
  incidents: [{id:'damage', t}], pay_methods: [{id:'blik', t}…], roles: [{id, t}], job_status: {booked: L, …},
  levels: [{id:1, icon, t}], extras: [{id:'tvOn', icon, name, d, unit, price /*гроши*/}] }
```
Иконки вещей и допов: `/img/icons/<icon>.webp` (3D, белый фон).

## Приложение бригады (`app/*`, любой сотрудник)

| Метод | Путь | Ответ |
|---|---|---|
| GET | `app/jobs?days=7` | `{ today, jobs:[{id,status,level,date,window,client,addr_from,floor_from,lift_from,addr_to,…,st_all,st_done,crew,my_role,my_plate}], time:[{kind,at}] }` — свои заказы со вчера до +7 дней (владелец/менеджер — все); `time` — отметки времени со вчера |
| GET | `app/job/<id>?lang=pl` | `{ job }` — полная карточка (ниже) |
| POST | `app/sync` | `{ events:[…] }` → `{ results:[{id, ok, dup?, error?}] }` |
| PUT | `app/photo/<uuid>?job=&stage=&kind=&box=&item=&incident=&at=&lat=&lng=&acc=` | тело — картинка (`image/webp`/`jpeg`, ≤ 3 МБ) → `{ sha256 }` или `{ dup:true }`; превью: тот же uuid `?job=…&thumb=1` (после основного) |
| GET | `app/hours?from=YYYY-MM-DD` | `{ days:[{date,hours}], total }` — мои часы |

**Карточка заказа `job`:** `id, status, level, pay, date, window, price, deposit, extras_total, total, paid, due, plan_hours, crew_size,
vans_needed, boxes_planned, notes, track_token, client{name,phone,lang}, from{address,floor,lift,house,door,access_notes}, to{…},
crew[{staff_id,role,name,phone,van_id,van_name,plate}], stages[{stage,key,status:'todo|active|done|skipped',started_at,ended_at,checklist}],
items[{id,key,name,spec,qty,asm,icon,cond,step,steps,stepNames[],plan_min}], changes[{id,extra_key,title,qty,price,included,status,approved_via}],
boxes[{code,room,num,contents,fragile,first_night,status,van_id,…_at}], photos[{id,stage,kind,box_code,item_id,has_thumb,taken_at}],
payments[…], incidents[…]`.
`house`: 0 блок, 1 каменица, 2 дом · `door`: 0 у подъезда, 1 до 50 м, 2 дальше. `changes` с `included=1` — входят в цену оферты (задачи бригаде).

### События (`app/sync`)

Каждое действие — событие с **UUID, созданным на телефоне**. Без сети копить в очереди (IndexedDB) и слать пачкой (до 200).
Повтор того же `id` → `{ok:true, dup:true}`. `ok:false` с кодом → ошибка навсегда (показать и убрать из очереди).
`error: 'server'` (HTTP 200, временная) или HTTP 5xx/нет сети → оставить в очереди и повторить позже.

```
{ id: uuid, type, job: 'MB-2612-001' | null, at: ISO (время телефона), lat?, lng?, acc?, p: { … } }
```

| type | p | что делает |
|---|---|---|
| `day_start` / `day_end` / `break_start` / `break_end` / `arrive` / `leave` | `{consent?:true}` (первый `day_start`: согласие с уведомлением о фиксации времени и координат) | отметка времени; `job` можно null; координаты — только в момент отметки |
| `stage_start` / `stage_done` | `{stage:1..10, checklist?:[индексы]}` | шаг начат / готов (шаг 10 готов → заказ `done`) |
| `stage_skip` / `stage_reopen` | `{stage}` | только бригадир |
| `box_pack` | `{code:'MB-XXXXX', room, contents?, fragile?, first_night?}` | коробка упакована; номер в комнате присваивается сам; новая наклейка заводится сама |
| `box_load` / `box_unload` / `box_place` / `box_unpack` | `{code, van?}` | статус только вперёд; чужая/неупакованная → `box_other_job` / `box_not_packed` |
| `item_step` | `{item: id вещи, step: сколько этапов пройдено}` | этап вещи: `step` = число пройденных этапов (0 — ничего, `stepNames.length` — всё) |
| `change_propose` | `{cid: uuid, extra?: id из meta.extras, qty, title?, price?(гроши, для своей работы)}` | доп. работа (цена каталога — сервер сам) |
| `change_sign` | `{cid, approve: bool, signature: uuid фото kind=signature (при approve), name?}` | подпись клиента ДО начала работы |
| `change_done` | `{cid}` | доп. работа сделана |
| `incident` | `{iid?:uuid, kind:'damage|delay|access|client|vehicle|other', severity:1..3, text, item?, box?}` | происшествие → Telegram |
| `payment` | `{pid?:uuid, method:'blik|card|cash|transfer', amount: гроши, ref?, kind?:'final|extra'}` | только бригадир |
| `handover` | `{signature: uuid, name, rating?:1..5, note?}` | приёмка (шаг 9) → заказ `done` → Telegram |
| `note` | `{text}` | заметка в журнал |

Фото: `kind` = `before|after|parking|box|item|damage|signature|receipt|odometer|other`. Клиенту не показываются: `signature`, `receipt`,
`odometer`, `damage`. Сжимать на телефоне: WebP (запасной JPEG), длинная сторона 1600 px, качество ~0.8; превью 400 px.

## Фото — `GET media/<uuid>[?thumb=1][&k=<track_token>]`

Сотрудник (cookie) — фото своих заказов; клиент — по `k` только видимые ему. Иначе 404.

## Клиент (без входа, по токену заказа)

Ссылка кабинета: `/t/?lang=ru#<track_token>` (токен — после `#`, в адрес сервера не уходит). Клиент получает её после «Принять» оферту.

| Метод | Путь | |
|---|---|---|
| GET | `t/<token>?lang=` | `{ job }`: `id,status,level,pay,date,window,price,deposit,extras_total,total,paid,due,client{name},from{address,floor,lift},to{…}, crew[{name (только имя),role,plate}], stages[{stage,key,status,started_at,ended_at}], current, arrived, items[{id,name,spec,qty,icon,step,stepNames}], boxes[…], photos[{id,stage,kind,box_code,item_id,has_thumb,taken_at}], changes[{id,title,qty,price,status,…}] (доп. работы), included[{title,qty}], rating, done_at, rooms[{id,c,n}]` |
| POST | `t/<token>/change/<cid>` | `{ approve: bool, agree: true (при approve), name? }` — согласие на доп. работу по ссылке |
| POST | `t/<token>/rate` | `{ rating:1..5, comment? }` |
| GET | `b/<code>?k=tok1,tok2&lang=` | QR коробки: всем — `{code, known, used, room{id,c,n}, num, status}`; со своим токеном — ещё `mine:true, job, token, contents, fragile, first_night, packed_at…, photos[]` |

QR на наклейке: `https://<сайт>/b/<code>` (страница `public/b/index.html`, правило в `_redirects`).

## Пульт (`crm/*`, только `owner`/`manager`)

| Метод | Путь | |
|---|---|---|
| GET | `crm/dash` | `{ today, jobs:[сегодня, с прогрессом шагов и коробок], leads:{status:n}, offers_open, incidents:[не решённые], no_crew:[заказы 7 дней без бригады], month:{sold,n,paid} }` |
| GET | `crm/leads?status=&open=1&q=` | `{ leads:[{id,status,source,has_video,level,estimate,wish_date,route,note,lost_reason,created_at,client_id,name,phone,lang,offers,offer_status}] }` |
| POST | `crm/leads` | `{ name, phone, source:'phone|whatsapp|instagram|facebook|referral|other', wish_date?, route?, note?, lang? }` → `{id}` |
| GET | `crm/leads/<id>` | `{ lead: {…, move (форма), lines[] (расчёт по строкам), offers[], jobs[], events[{type,text,at_server}]} }` |
| PATCH | `crm/leads/<id>` | `{ status?, lost_reason?, note?, wish_date?, owner_id?, move?, client?:{name,phone,email,lang} }` |
| POST | `crm/leads/<id>/job` | заказ без оферты (договорились по телефону): `{ date?, window?, price?, deposit?, level?, notes? }` → `{id}` |
| GET | `crm/offers?status=` | список оферт |
| GET | `crm/jobs?from=&to=&status=&nodate=1&q=` | `{ jobs:[{id,status,level,date,window,price,extras_total,deposit,paid,client,phone,addr_from,addr_to,crew:'staff:role:van,…',st_all,st_done}] }` |
| POST | `crm/jobs` | `{ client:{name,phone,lang}, level, date?, window?, price?, deposit?, notes?, from:{address,floor,lift,house,door,access_notes}, to:{…}, move? }` → `{id}` (без `price` — считается формулой по `move`) |
| GET | `crm/jobs/<id>` | `{ job: карточка + pf:{plan_hours,fact_hours,people,labour,material,boxes,revenue,profit} + events[{type,text,actor_name,at_client,at_server,error}] }` |
| PATCH | `crm/jobs/<id>` | `{ date?, window?, status?, price?, deposit?, notes?, crew_size?, vans_needed?, plan_hours?, boxes_planned? }` |
| PUT | `crm/jobs/<id>/crew` | `{ crew:[{staff_id, role:'lead|mover|packer|driver', van_id?}] }` (заменяет всю бригаду) |
| PUT | `crm/jobs/<id>/addresses` | `{ from:{…}, to:{…} }` |
| POST | `crm/jobs/<id>/payments` | `{ kind:'deposit|final|extra|refund', method, amount, ref? }` (задаток → статус `confirmed`) |
| POST | `crm/jobs/<id>/changes` | `{ title, price, qty?, phone_ok?:true }` — доп. работа (клиент согласует по ссылке; `phone_ok` — согласовал по телефону) |
| PATCH | `crm/changes/<id>` | `{ status?, price? }` · `crm/incidents/<id>` `{ resolution, resolved:true }` · `crm/photos/<id>` `{ visible_to_client }` |
| GET | `crm/staff?from=&to=` | `{ staff:[{id,name,phone,role,lang,cost_hour,monitoring_ok,active,has_secret,hours,jobs}] }` (часы за период, по умолчанию — месяц) |
| POST | `crm/staff` | `{ name, phone, role, lang?, cost_hour? (гроши/ч, по умолч. 4000), secret? }` → `{ id, pin }` (бригаде PIN выдаётся сам — показать один раз) |
| PATCH | `crm/staff/<id>` | `{ name?, phone?, role?, lang?, cost_hour?, active? }` |
| POST | `crm/staff/<id>/secret` | `{ secret? }` → `{ pin }` — новый PIN (или задать пароль). Все входы сотрудника закрываются |
| GET/POST/PATCH | `crm/vans`, `crm/vans/<id>` | `{ name, plate, model?, volume_m3?, active?, notes? }` |
| POST | `crm/labels` | `{ count:1..500 }` → `{ codes:['MB-7F3K2',…] }` — новые коды наклеек (печать) |
| GET | `crm/boxes?job=` | коробки заказа (без job — сводка по статусам) |
| GET | `crm/schedule?from=&to=` | `{ jobs, assignments, staff (бригада), vans, unscheduled (без даты) }` |
| GET | `crm/reports?from=&to=` | `{ jobs:[{id,date,level,client,plan_hours,fact_hours,people,labour,material,revenue,profit,rating}], totals, leads:[{status,source,n}], payments:[{method,s}] }` |

Оферты делаются как раньше — формой сайта в режиме менеджера (`/ru/ceny/?team=1&s=…`, кнопка «Создать оферту» → `POST /api/offer/create`;
вход в Пульт заменяет пароль команды). Принятая оферта сама становится заказом (`booked`), клиент получает ссылку на кабинет.

## Проверка на своём компьютере

```bash
npm run build
npx wrangler pages dev dist --d1 DB=melbus-os --r2 MEDIA=melbus-media --r2 VIDEOS=melbus-videos --binding TEAM_KEY=test-team-key-123 --binding LINK_SECRET=local-secret --port 8788 --persist-to .wrangler/os
```
Первый вход: `/team/` → пароль команды `test-team-key-123`. Сквозная проверка API — `node tools/os/e2e.mjs` (на пустой базе).
