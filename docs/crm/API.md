# MELBUS OS — API (версия 2 · 23.12.2026 · схема базы `SCHEMA_V = 4`)

Сервер: Cloudflare Pages Functions, `functions/api/os/[[path]].ts` → `server/os/router.ts`.
База D1 (привязка `DB`) создаётся сама при первом запросе (`server/os/schema.ts`), фото — R2 (`MEDIA`).
Справочники (4 языка) — `src/data/os.ts` + каталоги формы `src/data/move.ts`. Общий клиент для страниц — `/os/api.js` (`window.MOS`).

Первая часть документа — этап 1 (заявки → оферты → заказы → бригада → кабинет клиента), с пометками «этап 2» там, где ответ
дополнен. Всё новое — в разделе **[Этап 2](#этап-2-23122026)** в конце: настройки, Telegram, планировщик, склад, деньги, клиенты,
выходные, бусы, рекламации, протокол, новые адреса приложения бригады и кабинета клиента, права владельца и менеджера.

## Правила

- Адреса: `/api/os/<путь>`. Ответ всегда JSON: `{ "ok": true, … }` или `{ "ok": false, "error": "<код>" }` + HTTP-код.
- **Все изменения (POST/PUT/PATCH/DELETE) — только с заголовком `x-mos: 1`** (защита от чужих сайтов). `MOS.api()` ставит сам.
  Единственное исключение — `tg/hook` (туда пишет Telegram; у него своя проверка секретом).
- У ошибки может быть пояснение: `{ "ok": false, "error": "tg_fail", "detail": "…" }`.
- **Все суммы — в грошах** (INTEGER, 1 zł = 100). Показывать: `MOS.zl(gr, lang)`.
- Время — ISO 8601 UTC; дата переезда — `YYYY-MM-DD` (по Варшаве).
- Вход — cookie `mos` (HttpOnly, путь `/api`, 30 дней). Ошибки входа: `401 login` (не вошёл), `403 role` (нет прав).
- Языки: `pl`, `en`, `ru`, `uk`. Тексты справочников — объекты `{ru,pl,uk,en}` → `MOS.t(rec, lang)`.

Частые коды ошибок: `login`, `role`, `not_found`, `bad_json`, `csrf`, `wrong` (неверный PIN/пароль), `wait` (5 ошибок → пауза 15 мин),
`phone`, `name`, `secret`, `phone_taken`, `plate_taken`, `storage_off` (R2 не включён), `db_off` (база не подключена), `offline` (нет сети — только в MOS.api).

## Вход

| Метод | Путь | Тело → ответ |
|---|---|---|
| GET | `me` | → `{ me: {id,name,phone,role,lang,active,monitoring_ok,tg} \| null, setup: bool, today: "2026-12-06", storage: bool }` (`setup: true` — сотрудников нет, нужен первый вход владельца). Этап 2: `tg` — привязан ли Telegram сотрудника; ставка `cost_hour` больше не отдаётся |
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
  levels: [{id:1, icon, t}], extras: [{id:'tvOn', icon, name, d, unit, price /*гроши*/}],
  // этап 2
  lost: [{id:'price', t}…6],                       // причины потери заявки
  van_kit: [{i:0, t}…11],                           // снаряжение буса (индексы — в событии van_check)
  stock_kinds: [{id:'box', t}…9], stock_reasons: [{id:'in', t}…5], expense_cats: [{id:'fuel', t}…6],
  off_kinds: [{id:'off'|'vacation'|'sick', t}], off_status: {asked: L, ok: L, no: L},
  inc_status: {new: L, work: L, done: L}, inc_source: {crew: L, client: L, office: L},
  msg_tpl: [{id:'offer', for:['lead','job'], t}…6] }   // шаблоны готовых сообщений (crm/msg)
```
Иконки вещей и допов: `/img/icons/<icon>.webp` (3D, белый фон).

## Приложение бригады (`app/*`, любой сотрудник)

| Метод | Путь | Ответ |
|---|---|---|
| GET | `app/jobs?days=7` | `{ today, jobs:[{id,status,level,date,window,client,addr_from,floor_from,lift_from,addr_to,…,st_all,st_done,crew,my_role,my_van_id,my_plate}], time:[{kind,at}] }` — свои заказы со вчера до +7 дней (владелец/менеджер — все); `time` — отметки времени со вчера |
| GET | `app/job/<id>?lang=pl` | `{ job }` — полная карточка (ниже) |
| POST | `app/sync` | `{ events:[…] }` → `{ results:[{id, ok, dup?, error?}], more: bool }` — слать **пачками до 8 событий**; `more: true` — сервер обработал не все (см. ниже) |
| PUT | `app/photo/<uuid>?job=&stage=&kind=&box=&item=&incident=&at=&lat=&lng=&acc=` | тело — картинка (`image/webp`/`jpeg`, ≤ 3 МБ) → `{ sha256 }` или `{ dup:true }`; превью: тот же uuid `?job=…&thumb=1` (после основного) |
| GET | `app/hours?from=YYYY-MM-DD` | `{ from, days:[{date,hours,open?}], total, open_since }` — мои часы (по умолчанию с 1-го числа). День относится к дате его начала (по Варшаве). Этап 2: незакрытый день считается до «сейчас» (не дольше 16 ч), у него `open: true`, а `open_since` — когда он начат |

Этап 2 добавил: `app/cash`, `app/off`, `app/kit`, `app/tg/link` и события `van_check`, `materials`, `off_ask` — см. [Этап 2 → Приложение бригады](#приложение-бригады-этап-2).

**Карточка заказа `job`:** `id, status, level, pay, date, window, price, deposit, extras_total, total, paid, due, plan_hours, crew_size,
vans_needed, boxes_planned, notes, track_token, client{name,phone,lang}, from{address,floor,lift,house,door,access_notes,client_note}, to{…},
crew[{staff_id,role,name,phone,van_id,van_name,plate}], stages[{stage,key,status:'todo|active|done|skipped',started_at,ended_at,checklist}],
items[{id,key,name,spec,qty,asm,icon,cond,step,steps,stepNames[],plan_min}], changes[{id,extra_key,title,qty,price,included,status,approved_via}],
boxes[{code,room,num,contents,fragile,first_night,status,van_id,…_at}], photos[{id,stage,kind,box_code,item_id,has_thumb,taken_at}],
payments[…], incidents[…]`.
`house`: 0 блок, 1 каменица, 2 дом · `door`: 0 у подъезда, 1 до 50 м, 2 дальше. `changes` с `included=1` — входят в цену оферты (задачи бригаде).
Этап 2: `deposit_paid` (оплачено задатка), `route_km` (км между адресами или null), `client_tg` (клиент привязал Telegram),
`from.client_note` / `to.client_note` (заметка клиента для бригады: домофон, где встать — показывать рядом с `access_notes`),
`boxes[].unpacked_at`, фото вида `claim` (фото клиента к рекламации), у `incidents[]` — `source, status, amount, client_text`.

### События (`app/sync`)

Каждое действие — событие с **UUID, созданным на телефоне**. Без сети копить в очереди (IndexedDB) и слать **пачками до 8 событий**, по порядку.
**Бюджет запроса.** У Cloudflare (бесплатный тариф) — 50 обращений к базе на запрос, поэтому сервер берёт события по порядку, пока запрос
не подошёл к пределу, и отвечает только про обработанные: `results` короче присланного списка и `more: true`. События, которых нет в
`results`, **остаются в очереди** — пришлите их следующим запросом (тем же порядком). Первое событие пачки обрабатывается всегда.
Пачка из 8 обычных событий помещается целиком; длиннее слать можно (до 200), но сервер всё равно возьмёт столько, сколько помещается.
Повтор того же `id` → `{ok:true, dup:true}`. `ok:false` с кодом → ошибка навсегда (показать и убрать из очереди).
**Временный сбой** — `{ok:false, error:'server'}`: событие остаётся в очереди, повторить позже. Остальные события того же заказа
(а события без заказа — между собой) в этой пачке сервер не трогает: их нет в `results`, `more: true`. Так зависимое событие
(погрузка коробки после неудавшейся упаковки) не получает отказ навсегда. События других заказов обрабатываются как обычно.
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
| GET | `t/<token>?lang=` | `{ job }`: `id,status,level,pay,date,window,price,deposit,extras_total,total,paid,due,client{name},from{address,floor,lift},to{…}, crew[{name (только имя),role,plate}], stages[{stage,key,status,started_at,ended_at}], current, arrived, items[{id,name,spec,qty,icon,step,stepNames}], boxes[…], photos[{id,stage,kind,box_code,item_id,has_thumb,taken_at}], changes[{id,title,qty,price,status,…}] (доп. работы), included[{title,qty}], rating, done_at, rooms[{id,c,n}]` + поля этапа 2 — см. [Кабинет клиента](#кабинет-клиента-этап-2) |
| POST | `t/<token>/change/<cid>` | `{ approve: bool, agree: true (при approve), name? }` — согласие на доп. работу по ссылке |
| POST | `t/<token>/rate` | `{ rating:1..5, comment? }` |
| GET | `b/<code>?k=tok1,tok2&lang=` | QR коробки: чужому — только `{code, known, used}`; со своим токеном — ещё `mine:true, room{id,c,n}, num, status, job, token, contents, fragile, first_night, packed_at…, unpacked_at, photos[]` |

QR на наклейке: `https://<сайт>/b/<code>` (страница `public/b/index.html`, правило в `_redirects`).

## Пульт (`crm/*`, только `owner`/`manager`)

| Метод | Путь | |
|---|---|---|
| GET | `crm/dash` | `{ today, jobs:[сегодня, с прогрессом шагов и коробок], leads:{status:n}, offers_open, incidents:[не решённые], no_crew:[заказы 7 дней без бригады], month:{sold,n,paid} }` + этап 2: `todo`, `attention`, `setup` — см. [«Сегодня»](#сегодня-crmdash) |
| GET | `crm/leads?status=&open=1&due=1&q=` | `{ leads:[{id,status,source,has_video,level,estimate,wish_date,route,note,lost_reason,next_at,next_note,client_jobs,created_at,client_id,name,phone,lang,offers,offer_status}] }`. Этап 2: `next_at`/`next_note` — когда перезвонить; `client_jobs` — сколько у клиента других заказов; `due=1` — только те, кому пора звонить (`next_at` ≤ сегодня) |
| POST | `crm/leads` | `{ name, phone, source:'phone|whatsapp|instagram|facebook|referral|other', wish_date?, route?, note?, lang?, next_at?, next_note? }` → `{id}`. Клиент с таким телефоном уже есть → заявка привязывается к нему |
| GET | `crm/leads/<id>` | `{ lead: {…, move (форма), lines[] (расчёт по строкам), offers[], jobs[], client_stats{jobs,jobs_done,leads} (другие заказы и заявки клиента — «уже был: N заказов»), events[{type,text,at_server}]} }` |
| PATCH | `crm/leads/<id>` | `{ status?, lost_reason? (id из meta.lost или свой текст), note?, wish_date?, owner_id?, move?, next_at? (дата или '' — снять), next_note?, client?:{name,phone,email,lang} }` |
| POST | `crm/leads/<id>/job` | заказ без оферты (договорились по телефону): `{ date?, window?, price?, deposit?, level?, notes? }` → `{id}` |
| GET | `crm/offers?status=` | список оферт |
| GET | `crm/jobs?from=&to=&status=&nodate=1&q=` | `{ jobs:[{id,status,level,date,window,price,extras_total,deposit,paid,client,phone,addr_from,addr_to,crew:'staff:role:van,…',st_all,st_done}] }` |
| POST | `crm/jobs` | `{ client:{name,phone,lang}, level, date?, window?, price?, deposit?, notes?, from:{address,floor,lift,house,door,access_notes}, to:{…}, move? }` → `{id}` (без `price` — считается формулой по `move`) |
| GET | `crm/jobs/<id>` | `{ job: карточка + pf + client_stats{jobs,jobs_done,leads} + messages[{id,kind,text,date,at,seen_at}] (сообщения клиента) + events[{type,text,actor_name,at_client,at_server,error}] }`. `pf` (план / факт): всем — `plan_hours, fact_hours, people, boxes, vans, revenue, revenue_net, paid`; **только владельцу** — `labour, material, material_fact (true — по списанию со склада), fuel, expenses, profit` |
| PATCH | `crm/jobs/<id>` | `{ date?, window?, status?, price?, deposit?, notes?, crew_size?, vans_needed?, plan_hours?, boxes_planned? }` |
| PUT | `crm/jobs/<id>/crew` | `{ crew:[{staff_id, role:'lead|mover|packer|driver', van_id?}] }` (заменяет всю бригаду) → `{ warnings:[…] }` — см. [Сотрудники и бусы](#сотрудники-и-бусы). Неизвестный сотрудник / бус → `400 staff` / `400 van` |
| PUT | `crm/jobs/<id>/addresses` | `{ from:{…}, to:{…} }` |
| POST | `crm/jobs/<id>/payments` | `{ kind:'deposit|final|extra|refund', method, amount, ref? }` (задаток → статус `confirmed`) |
| POST | `crm/jobs/<id>/changes` | `{ title, price, qty?, phone_ok?:true }` — доп. работа (клиент согласует по ссылке; `phone_ok` — согласовал по телефону) |
| PATCH | `crm/changes/<id>` | `{ status?, price? }` · `crm/photos/<id>` `{ visible_to_client }` · `crm/incidents/<id>` — см. [Рекламации](#рекламации-и-происшествия) (старый вид `{ resolution, resolved:true }` работает) |
| GET | `crm/staff?from=&to=` | `{ staff:[{id,name,phone,role,lang,cost_hour*,monitoring_ok,active,has_secret,tg,hours,jobs,day_open,open_since,open_days,off[]}] }` (часы за период, по умолчанию — месяц). Этап 2: незакрытый день считается до «сейчас» (≤ 16 ч) → `day_open: true`, `open_since`; `tg` — привязан Telegram; `off` — будущие выходные; `cost_hour` — **только владельцу** |
| POST | `crm/staff` | `{ name, phone, role, lang?, cost_hour? (гроши/ч), secret? }` → `{ id, pin }` (бригаде PIN выдаётся сам — показать один раз). Ставку задаёт только владелец; без неё и у менеджера — `rates.staff_cost_hour` из настроек |
| PATCH | `crm/staff/<id>` | `{ name?, phone?, role?, lang?, cost_hour?, active? }`. `cost_hour` от менеджера → `403 role` |
| POST | `crm/staff/<id>/secret` | `{ secret? }` → `{ pin }` — новый PIN (или задать пароль). Все входы сотрудника закрываются |
| GET/POST/PATCH | `crm/vans`, `crm/vans/<id>` | `{ name, plate, model?, volume_m3?, active?, notes?, insp_until?, oc_until?, odometer?, service_note? }`. Этап 2: PATCH меняет только переданные поля; в списке у буса — `due`, `attn` (см. [Сотрудники и бусы](#сотрудники-и-бусы)) |
| POST | `crm/labels` | `{ count:1..500 }` → `{ codes:['MB-7F3K2',…] }` — новые коды наклеек (печать) |
| GET | `crm/boxes?job=` | коробки заказа (без job — сводка по статусам) |
| GET | `crm/schedule?from=&to=` | `{ from, to, jobs, assignments, staff (бригада), vans, unscheduled (без даты) }` + этап 2: `off:[{id,staff_id,from_date,to_date,kind,status}]` (выходные в этом периоде), `capacity` (бригад в день из настроек, 0 — не задано), `days:[{date,n,over}]` (`over: true` — заказов больше вместимости) |
| GET | `crm/reports?from=&to=` | изменён на этапе 2 — см. [Деньги → Отчёты](#отчёты) |

Оферты делаются как раньше — формой сайта в режиме менеджера (`/ru/ceny/?team=1&s=…`, кнопка «Создать оферту» → `POST /api/offer/create`;
вход в Пульт заменяет пароль команды). Принятая оферта сама становится заказом (`booked`), клиент получает ссылку на кабинет.

## Проверка на своём компьютере

```bash
npm run build
npx wrangler pages dev dist --d1 DB=melbus-os --r2 MEDIA=melbus-media --r2 VIDEOS=melbus-videos --binding TEAM_KEY=test-team-key-123 --binding LINK_SECRET=local-secret --port 8788 --persist-to .wrangler/os
```
Первый вход: `/team/` → пароль команды `test-team-key-123`. Сквозная проверка API — `node tools/os/e2e.mjs` (на пустой базе).
Проверка этапа 2 (с поддельным Telegram) и проверка типов — в конце раздела «Этап 2».

---

# Этап 2 (23.12.2026)

Задание — `docs/crm/STAGE2.md`. Код: `server/os/settings.ts` (настройки, public), `tg.ts` + `server/telegram.ts` (Telegram),
`tick.ts` (планировщик), `stock.ts` (склад), `finance.ts` (деньги, отчёты, CSV), `people.ts` (выходные, бусы, рабочее время),
`clients.ts` (клиенты, тексты, рекламации), `today.ts` («Сегодня»), `client.ts` (кабинет клиента), тексты — `src/data/os.ts`.

## Права (проверяются на сервере)

| Кто | Что может |
|---|---|
| `owner` | всё |
| `manager` | весь Пульт, **кроме**: `PATCH crm/settings`, `crm/tg/*`, `crm/tick`, `crm/expenses*`, `crm/payroll`, `crm/export/payroll.csv`, `crm/export/expenses.csv`, `crm/clients/<id>/forget` → `403 role` |
| бригада | `app/*` и только свои заказы; любой `crm/*` → `403 role` |
| клиент | только `t/<token>/*`, `b/<code>`, `media/<uuid>?k=<token>`, `public`, `meta` |

Менеджеру сервер **не отдаёт** (полей в ответе нет — проверяйте `'profit' in pf`, а не «равно ли нулю»):
`cost_hour` (crm/staff), `settings.rates`, в `pf` и строках отчёта — `labour, material, material_fact, fuel, expenses, profit`,
в итогах отчёта — те же + `other_expenses, net`, в `crm/finance` — `expenses` и `totals.expenses`, на складе — `price, value, cost`,
в `jobs.csv` — колонки себестоимости и прибыли. Выручку, оплаты, долги, наличные менеджер видит.
Ставку (`cost_hour`) менеджер не задаёт: в `POST crm/staff` она игнорируется (берётся из настроек), в `PATCH crm/staff/<id>` → `403 role`.
`GET me` ставку не отдаёт никому (бригада не должна видеть, сколько она стоит фирме).

Новые коды ошибок: `limit` (429 — слишком часто), `key`, `tpl`, `ref`, `text`, `dates`, `at`, `reason`, `delta`, `qty`, `item`, `items`,
`cat`, `amount` (в `detail` — сколько можно), `staff`, `van`, `email`, `account`, `review_url`, `closed`, `no_day`, `claim_early`,
`claim_closed`, `box_not_delivered`, `not_ready`, `tg_no_token` (501), `tg_off` (409), `tg_no_chat` (409), `tg_fail` (502, причина в `detail`),
`forbidden` (403, webhook), `test_only` (403).

## Настройки фирмы (Пульт → «Настройки»)

Хранятся в таблице `settings` (ключ → JSON). Пока поле не задано, его блок в приложениях скрыт — данные фирмы не выдумываем.

| Метод | Путь | |
|---|---|---|
| GET | `crm/settings` | владелец и менеджер → `{ settings, last_tick, tg_token, tg_env_chat, norm_items, setup? }` |
| PATCH | `crm/settings` | **владелец**. `{ ключ: значение }` — можно несколько ключей сразу. Объект **дополняет** сохранённое: меняются только переданные поля, `''` очищает поле. Неизвестный ключ (и `tg`) → `400 key` |
| GET | `public` | без входа, кэш 5 минут — см. ниже |

```
settings: {
  company:  { name?, phone? ('+48500000001'), whatsapp?, email? },      // телефон пишите как угодно — сервер приведёт; плохой → 400 phone / email
  pay:      { account? (IBAN; 26 цифр → добавится PL; плохой → 400 account), account_name?, blik_phone?, deposit_pct: 20, deposit_min: 20000 },
  review_url: 'https://…' | '',                                          // «оставить отзыв в Google»; не https → 400 review_url
  rates:    { staff_cost_hour: 4000, fuel_km: 60 (гр/км), km_per_job_extra: 10 },   // ТОЛЬКО владельцу
  capacity: { jobs_per_day: 0 },                                         // число бригад; 0 — не задано (расписание не помечает перегруз)
  tg:       { bot?, bot_name?, webhook?, chat_id?, chat_title? },        // только чтение; меняется через crm/tg/*
  stock_norms: { tape:{box:0.05,item:0.1}, stretch:{item:0.1}, bubble:{item:0.5}, paper:{box:0.2} },   // расход на 1 коробку / 1 вещь; ключ — code позиции склада
  last_tick: ISO | null }
last_tick: ISO | null                     // «последний запуск» планировщика
tg_token: bool                            // задан ли секрет TELEGRAM_BOT_TOKEN (без него бот не подключить)
tg_env_chat: bool                         // чат команды задан секретом TELEGRAM_CHAT_ID (тогда выбор группы в Пульте не действует)
norm_items: [{ code, name, unit }]        // расходные позиции стандартного склада — для формы норм
setup: { phone, telegram, staff, vans, stock, done }   // только владельцу: что уже настроено (мастер первого запуска); есть и в crm/dash
```
Нормы: чтобы убрать норму по умолчанию, сохраните `{ tape: { box: 0, item: 0 } }`; `{ tape: null }` возвращает значение по умолчанию.

**`GET public`** → только заполненное:
`{ name?, phone? ('+48 500 000 001'), phone_href? ('tel:+48500000001'), whatsapp? ('https://wa.me/48…'), email?, review_url?, tg_bot? ('Melbus_bot' — бот подключён),
pay?: { account?, account_name?, blik_phone?, deposit_pct, deposit_min } }`. `pay` есть, только если задан счёт или телефон BLIK.
Нет `tg_bot` → кнопки «Telegram» в приложениях не показывать. Нет `pay` → «Задаток уточнит менеджер».

## Telegram

Бот один. Токен — только секрет `TELEGRAM_BOT_TOKEN` (в ответах, журнале и текстах ошибок его нет). Чат команды —
секрет `TELEGRAM_CHAT_ID`, а без него группа, выбранная в Пульте (`settings.tg.chat_id`): заявки с сайта, оферты и все сообщения
команде идут туда же. Все отправки пишутся в `notif_log` (ключ не даёт отправить одно и то же дважды; неудачную пробуем до 3 раз).
Ответ Telegram 403 («бот заблокирован») на личное сообщение → чат отвязывается сам.

| Метод | Путь | |
|---|---|---|
| POST | `crm/tg/connect` | **владелец**. `getMe` + `setWebhook` на `<сайт>/api/os/tg/hook` (секрет в заголовке, обновления `message`, `my_chat_member`) → `{ bot:'Melbus_bot', bot_name, webhook:true, url }`. Нет токена → `501 tg_no_token`; Telegram отказал → `502 tg_fail` + `detail` (на `http://localhost` настоящий Telegram откажет — ему нужен https) |
| GET | `crm/tg` | **владелец** → `{ token, bot, bot_name, connected, webhook:{url, ok, pending, last_error, last_error_at} \| null, groups:[{id,title,seen_at}], chat_id, chat_title, env_chat, staff_linked }`. `groups` — группы, куда добавили бота или где при нём писали |
| POST | `crm/tg/group` | **владелец**. `{ chat_id }` из `groups` → сохраняет группу и шлёт в неё «MELBUS OS подключён» → `{ chat_id, chat_title }`. Не из списка → `404 not_found` |
| POST | `crm/tg/test` | **владелец**. Тестовое сообщение в чат команды. Чата нет → `409 tg_no_chat` |
| POST | `tg/hook` | адрес для Telegram (без входа и без `x-mos`). Заголовок `X-Telegram-Bot-Api-Secret-Token` неверный → `403 forbidden`; иначе сразу `200`, разбор — после ответа |
| POST | `app/tg/link` | сотрудник → `{ url:'https://t.me/<bot>?start=s_<код>', minutes:30 }`. Бот не подключён → `409 tg_off` |
| DELETE | `app/tg/link` | сотрудник отвязал Telegram |
| POST | `t/<token>/tg` | клиент → `{ url:'https://t.me/<bot>?start=c_<код>', minutes:30 }` (не чаще 10 в час); бот не подключён → `409 tg_off` |
| DELETE | `t/<token>/tg` | клиент отвязал Telegram |

Привязка: человек открывает ссылку → в Telegram нажимает «Start» → бот отвечает «Готово, …» на языке сотрудника / заказа.
Код одноразовый и живёт 30 минут (просроченный → «Ссылка устарела»). `/stop` в чате с ботом — отвязать. Привязан ли: `me.tg`,
`crm/staff[].tg`, `job.tg` (кабинет), `job.client_tg` (карточка заказа).

**Кому что приходит** (тексты на 4 языках — `TG` в `src/data/os.ts`; строка с пустой подстановкой выпадает):

| Кому | Когда |
|---|---|
| сотруднику (его язык) | назначили на заказ; сняли; изменились дата или окно; заказ отменён; напоминание накануне после 18:00 (если вечером никто не заходил — утром в день переезда); «день не закрыт» после 22:00; выходной согласован / не согласован |
| клиенту (язык заказа) | заказ подтверждён (задаток или статус `confirmed`) + ссылка на кабинет; напоминание накануне; бригада выехала (шаг 1 готов); бригада на месте (шаг 2 готов); нужно согласие на доп. работу; переезд завершён + ссылка на оценку |
| группе (по-русски) | как раньше (заявка, оферта, выезд, доп. работа, происшествие, завершение) + рекламация клиента, сообщение клиента, просьба о переносе / отмене, просьба сотрудника о выходном, нехватка снаряжения в бусе, сроки буса, мало на складе, сводка на завтра (после 18:00), утренняя сводка «кому перезвонить» (после 8:00) |

## Планировщик

Расписания у Pages Functions нет: при любом запросе-чтении (GET) с входом и при сообщении от Telegram, не чаще раза в 10 минут, сервер
**после ответа** (`waitUntil`) выполняет `tick`. Он не может ни замедлить, ни сломать запрос; каждое сообщение уходит один раз.
Приём событий и фото, отчёты и выгрузки планировщик не запускают (у Cloudflare ограничено число обращений к базе за один запрос) —
приложения и так постоянно читают (`me`, `app/jobs`, `crm/dash`), этого достаточно.
Планировщик тратит только то, что осталось от бюджета своего запроса (всего не больше 45 обращений к базе): чего не успел — например,
часть из 24 напоминаний — досылает следующий запуск (через минуту, а не через десять); отправленное не повторяется.

Что делает: оферты с вышедшим сроком → `expired`; после 8:00 (Варшава) — утренняя сводка группе (перезвонить, оферты без ответа > 2 дней,
заявки без движения 3 дня, завтрашние заказы без бригады / задатка; пусто → не шлём); после 18:00 — напоминания о завтрашних переездах
сотрудникам и клиентам и сводка на завтра группе; после 22:00 — «день не закрыт» сотруднику; с 8 до 21 — сроки буса (техосмотр, OC за 14 дней)
и «мало на складе»; уборка (журнал сообщений старше 90 дней, отработавшие коды и счётчики).

| Метод | Путь | |
|---|---|---|
| POST | `crm/tick` | **владелец**. Выполнить сейчас → `{ now, ran:{ offers_expired, morning, remind, remind_today, summary, day_open, vans, stock, cleanup, open_days } }` (число сделанного; `-1` — шаг упал, остальные выполнены). Тело `{ now: ISO }` — подставное время, **только** при привязке `OS_TEST=1` (проверка на своём компьютере); иначе `403 test_only` |

«Последний запуск» — `last_tick` в `crm/settings`.

## Склад (Пульт → «Склад»)

Остаток меняется только движением — видно, кто, когда и зачем. При первом открытии сам заводится стандартный набор (18 позиций, остаток 0):
`box_std, box_book, box_ward, tape, stretch, bubble, paper, cover_mattress, cover_sofa, labels, shoe_covers, gloves` и многоразовые
`blanket, strap, bar, dolly, platform, corners` (`code` — постоянный ключ; id таких позиций — `k_<code>`).

| Метод | Путь | |
|---|---|---|
| GET | `crm/stock[?all=1]` | `{ items:[{id,code,name,kind,unit,qty,min_qty,reusable,active,low,price*,value*}], low, value* }`. `low` — `qty < min_qty`; `value` = остаток × цена. `all=1` — вместе с выключенными. `*` — только владельцу |
| POST | `crm/stock` | `{ name, kind? (meta.stock_kinds), unit? ('шт'), qty?, min_qty?, price?* (гроши), reusable? }` → `{id}`. `qty` → первое движение «пересчёт» |
| PATCH | `crm/stock/<id>` | `{ name?, kind?, unit?, min_qty?, price?*, reusable?, active? }`. Остаток так не меняется. `price` от менеджера → `403 role` |
| POST | `crm/stock/<id>/move` | `{ reason, delta?, qty?, job?, note? }` → `{ id, qty (новый остаток) }` |
| GET | `crm/stock/moves?item=&job=&limit=200` | `{ moves:[{id,item_id,item_name,unit,delta,reason,job_id,note,by,by_name,at,price*}] }` — свежие сверху |

`reason`: `in` (приход, `delta` > 0), `return` (возврат с заказа, > 0), `job` (на заказ, нужен `job`), `writeoff` (списание) — у двух последних
знак ставит сервер (можно слать `5` или `-5`), `count` (пересчёт: `qty` — сколько есть на самом деле; сервер сам посчитает разницу).
Ошибки: `400 reason`, `400 delta`, `400 qty`, `400 job` / `404 job`.

**Материалы заказа:**

| Метод | Путь | |
|---|---|---|
| GET | `crm/jobs/<id>/materials` | предложение списания → `{ boxes, things, written, items:[{item_id,code,name,kind,unit,qty,src,written,price*,cost*}], crew:{at,by_name,items:[{item_id,qty}]} \| null, cost* }` |
| POST | `crm/jobs/<id>/materials` | `{ items:[{item_id, qty}], note? }` → `{ moves, at }` |

`qty` — сколько предлагается списать, `src` — откуда число: `crew` (прислал бригадир событием `materials`), `boxes` (коробок с наклейками на
заказе), `norm` (по нормам `stock_norms`: на коробку × `boxes` + на вещь × `things`), `null` (нормы нет, но списание уже было).
`written` у позиции — уже списано; `written: true` в корне — списание по заказу делали.
`POST` — «на заказе должно быть списано ровно столько»: сервер сам дописывает разницу (не хватает → движение `job`, лишнее → `return`),
поэтому кнопку «Сохранить» можно нажимать повторно. Позиции, которых нет в списке, не трогаются.
Себестоимость материалов в план/факте = списано × закупочная цена на момент списания; списаний нет — расчётно (коробки × 8 zł).

## Деньги (Пульт → «Деньги»)

| Метод | Путь | |
|---|---|---|
| GET | `crm/finance?from=&to=` | период — по датам оплат (Варшава), по умолчанию с 1-го числа по сегодня. Ответ ниже |
| POST | `crm/cash/handover` | менеджер принял наличные: `{ staff_id, amount, note? }` → `{ id, left }`. Больше, чем на руках → `400 amount` (`detail` — сколько на руках); сотрудник наличных не принимал → `404` |
| GET | `crm/expenses?from=&to=&cat=` | **владелец** → `{ from, to, expenses:[{id,date,cat,amount,van_id,van_name,job_id,note,by,by_name,created_at}], by_cat:{fuel:…}, total }` |
| POST | `crm/expenses` | **владелец**. `{ cat (meta.expense_cats), amount, date? (сегодня), van_id?, job_id?, note? }` → `{id}`. Расход с `job_id` уменьшает прибыль этого заказа, без него — «прочие расходы» периода |
| PATCH / DELETE | `crm/expenses/<id>` | **владелец** |
| GET | `crm/payroll?from=&to=` | **владелец** → `{ from, to, staff:[{id,name,role,active,days,hours,cost_hour,amount,jobs,open_days}], totals:{hours,amount} }` — только бригада; `amount` = часы × ставка; `open_days` — дни без «закончил день» (посчитаны до 16 ч — поправьте через `crm/staff/<id>/day_end`) |
| GET | `crm/export/<имя>.csv?from=&to=` | `payments`, `jobs`, `leads` — владелец и менеджер; `payroll`, `expenses` — **владелец**. Файл UTF-8 с BOM, разделитель `;`, суммы в zł с запятой (открывается в Excel). Это обычная ссылка: `<a href="/api/os/crm/export/payments.csv?from=…&to=…" download>` |

```
crm/finance → {
  from, to, today,
  payments: [{ id, paid_at, job_id, client, kind:'deposit|final|extra|refund', method, amount, ref, taken_by, taken_by_name }],   // свежие сверху
  by_method: { blik: 78000, cash: 30000 },                    // возвраты уже вычтены
  debts: [{ id, date, status, client, phone, total, paid, due }],                  // заказы done / closed, где due > 0 (все, не только за период)
  deposits_wait: [{ id, date, window, client, phone, deposit, deposit_paid }],     // booked, задаток не оплачен, дата ≤ сегодня + 14
  cash: [{ staff_id, name, taken, handed, left }],            // наличные у бригадиров: принято в приложении − сдано менеджеру
  totals: { paid, refunds, net, debts, deposits_wait, cash_left, expenses* },
  expenses*: [ как в crm/expenses ] }                          // * только владельцу
```
Наличные «висят» на сотруднике, если оплату `cash` приняли в приложении (событие `payment`). Оплата, внесённая в Пульте, на сотруднике не висит.

### Отчёты

`GET crm/reports?from=&to=` (период — по дате переезда):
```
{ from, to,
  jobs: [{ id, date, status, level, client, rating, plan_hours, fact_hours, people, boxes, vans, revenue, revenue_net, paid,
           labour*, material*, material_fact*, fuel*, expenses*, profit* }],            // ТОЛЬКО завершённые (done, closed)
  in_progress: [{ id, date, status, level, client, rating, plan_hours, fact_hours, people, revenue, paid }],   // «в работе» — отдельной строкой, без прибыли
  totals: { n, revenue, revenue_net, paid, plan_hours, fact_hours, avg (средний чек), in_progress:{n,revenue,paid},
            labour*, material*, fuel*, expenses*, profit*, other_expenses*, net* },
  leads: [{status,source,n}], payments: [{method,s}] }
```
Прибыль заказа = выручка без VAT (÷ 1,23) − люди (часы от первого шага до последнего × ставки бригады) − материалы − топливо
(`fuel_km` × (км маршрута + `km_per_job_extra`) × бусов) − расходы, привязанные к заказу. `other_expenses` — расходы периода без заказа,
`net` = `profit` − `other_expenses`. Заказы в работе в прибыль и средний чек не входят (исправление: раньше час работы давал «маржу 93 %»).

`GET crm/reports/norms?from=&to=` → `{ from, to, jobs, few, groups:[{level, size, n, plan_hours, fact_hours, dev_pct, few}], stages:[{stage, key, name, n, avg_min, few}] }` —
по завершённым заказам: `groups` — по пакету (`level`) и размеру (`size` = число бусов: 1, 2, 3 = «3 и больше»), средние план и факт часов и
отклонение в %; `stages` — средняя длительность шага в минутах. `few: true` — меньше 5 заказов: показывать «мало данных».

## Заявки, клиенты, готовые тексты

Напоминания по заявкам (`next_at`, `next_note`, `?due=1`) и «уже был клиентом» (`client_stats`, `client_jobs`) — в таблице Пульта выше.

| Метод | Путь | |
|---|---|---|
| GET | `crm/msg?job=<id>\|lead=<id>&tpl=<id>[&lang=]` | готовый текст клиенту на его языке → `{ tpl, lang, text, phone, wa, tg, templates:[{id,t}] }` |
| GET | `crm/clients?q=` | `{ clients:[{id,name,phone,email,lang,note,created_at,forgotten_at,leads,jobs,jobs_done,sum,last_date}] }` — `sum` — выручка завершённых заказов |
| GET | `crm/clients/<id>` | `{ client:{ …те же поля, nip, leads_list:[{id,status,source,estimate,wish_date,route,lost_reason,created_at}], jobs_list:[{id,status,level,date,window,price,extras_total,paid,rating,addr_from,addr_to}] } }` |
| PATCH | `crm/clients/<id>` | `{ name?, phone?, email?, lang?, note? }`. Смена языка меняет и язык сообщений по его текущим заказам |
| POST | `crm/clients/<id>/forget` | **владелец**, RODO → `{ jobs, leads, photos, videos }` (сколько затронуто и удалено) |
| GET | `crm/msgs?open=1&job=` | сообщения клиентов из кабинета → `{ msgs:[{id,job_id,kind:'msg\|reschedule\|cancel',text,date,at,seen_at,seen_by_name,client,phone,job_date}] }`; `open=1` — непрочитанные |
| POST | `crm/msgs/<id>/seen` | отметить прочитанным |

**`crm/msg`.** Шаблоны (`meta.msg_tpl`): для заявки — `offer`, `no_answer`; для заказа — `offer`, `confirm`, `remind`, `cabinet`, `review`, `no_answer`
(не тот → `400 tpl`; нет `job`/`lead` → `400 ref`). Подставляются имя, дата, окно, цена, ссылка (оферта / кабинет / отзыв из настроек), телефон
фирмы; строка, для которой данных нет, выпадает. `wa` — `https://wa.me/<телефон>?text=<текст>` (открыть WhatsApp с готовым текстом), `tg` —
`https://t.me/+<телефон>` (Telegram по номеру текст подставить не умеет — дайте кнопку «Скопировать»), `phone` — для `tel:`. Нет телефона → `wa`, `tg` = null.

**«Забыть клиента»** стирает: имя (→ «Клиент удалён»), телефон, e-mail, NIP, заметки клиента и заявок, заметки доступа и заметки клиента по адресам,
комментарий и заметки заказа, привязку Telegram, имя и подпись под доп. работами и приёмкой, тексты его рекламаций и сообщений, его данные в
офертах и журнале; адреса, вписанные вручную (улица, дом) — район из подсказок формы остаётся; удаляет из хранилища все фото его заказов
и видео его заявок. Остаются заказы, районы, список вещей, суммы и оплаты (учёт).
После этого клиента править нельзя (`404`); новый звонок с того же номера заведёт нового клиента.

## Сотрудники и бусы

| Метод | Путь | |
|---|---|---|
| GET | `crm/off?status=&from=&to=` | все выходные и отпуска → `{ off:[{id,staff_id,name,from_date,to_date,kind,note,status,decided_at,created_at}] }` |
| GET | `crm/staff/<id>/off` | то же по одному сотруднику |
| POST | `crm/staff/<id>/off` | менеджер вносит сам: `{ from, to? (= from), kind?:'off\|vacation\|sick', note?, status?:'asked' }` → `{id}` (сразу `ok`). Даты наоборот или дольше 60 дней → `400 dates` |
| PATCH | `crm/off/<id>` | `{ status?:'ok\|no\|asked', from?, to?, kind?, note? }`. Решение `ok` / `no` → Telegram сотруднику |
| POST | `crm/staff/<id>/day_end` | закрыть забытый день: `{ at: ISO }` — не из будущего и не позже 16 ч от начала дня (`400 at`); дня нет → `409 no_day`; уже закрыт → `409 closed` |

**Предупреждения при назначении** (`PUT crm/jobs/<id>/crew` → `{ warnings }`; назначение всё равно сохраняется):
`[{ kind, staff_id?, van_id?, name, job_id?, text }]`, `kind`: `off` (выходной, отпуск, больничный в этот день — в т. ч. ещё не согласованная
просьба), `busy` (стоит на другом заказе с пересекающимся временем), `van_busy` (бус занят). `text` — готовая фраза по-русски.
Пересечение: с начала окна (`8:00–9:00` → 8:00) в течение `plan_hours` (нет — 4 ч); окно не разобрать → считается весь день.

**Бусы** (`crm/vans`): новые поля `insp_until` (техосмотр), `oc_until` (страховка OC) — даты или null, `odometer`, `service_note`.
В списке: `due:[{kind:'insp'|'oc', date, days}]` — срок ближе 14 дней (`days` < 0 — просрочен), `attn: true` — требует внимания.
Одометр обновляется сам из проверки буса (`van_check`), если значение не меньше прежнего.

**Рабочее время:** «начал день» → «закончил день» минус перерывы. День без «закончил» считается до «сейчас» (или до следующего начала дня),
но не дольше 16 часов, и помечается (`day_open`, `open_days`, `open: true`).

## Рекламации и происшествия

Одна таблица `incidents`: `source` — `crew` (событие `incident` из приложения), `client` (рекламация из кабинета), `office` (внесли в Пульте);
`status` — `new` → `work` → `done`; `amount` — компенсация (гроши); `text` — что случилось; `client_text` — ответ клиенту (виден в кабинете);
`resolution` — внутренняя заметка «чем закончилось».

| Метод | Путь | |
|---|---|---|
| GET | `crm/incidents?status=new\|work\|done\|open&source=&job=` | `{ incidents:[{id,job_id,kind,severity,text,source,status,amount,client_text,resolution,reported_at,resolved_at,item_id,box_code,reported_by_name,client,phone,date,photos:[uuid]}] }`; `open` — все, кроме решённых |
| POST | `crm/incidents` | вручную: `{ job, text, kind? (meta.incidents), severity?:1..3, source?:'office\|client', amount? }` → `{id}` |
| PATCH | `crm/incidents/<id>` | `{ status?, client_text?, resolution?, amount?, severity?, kind? }` — только переданное. Старый вид `{ resolved: true }` = `status:'done'` |

## Документы заказа

Лист заказа для бригады — из `GET crm/jobs/<id>` (в карточке есть всё: клиент, адреса, этажи, окно, вещи, допы, коробки, заметки, бригада, бусы).

Протокол приёмки — `GET crm/jobs/<id>/protocol?lang=` (Пульт) и `GET t/<token>/protocol?lang=` (клиент) → `{ protocol }`:
```
{ id, level, pay, date, done_at, client:{name}, from:{address,floor,lift}, to:{…}, crew:[{name,role,plate}],
  stages:[{stage,key,status,started_at,ended_at}], items:[{name,spec,qty,done}],
  boxes:{ total, delivered (выгружены или дальше), unpacked }, included:[{title,qty,done}],
  changes:[{title,qty,price,sum,status,approved_at,approved_via,approved_name}],   // доп. работы с согласием (предложенные без ответа не входят)
  payments:[{kind,method,amount,paid_at}], price, extras_total, total, paid, due,
  remarks:[{kind,text,status,at,source}],            // клиенту — только его рекламации; в Пульте — все происшествия заказа
  handover:{ at, name, note, signature (uuid фото или null) }, rating,
  company:{ name, address, nip } }
```
До приёмки → `409 not_ready`. Подпись — картинка: в Пульте `media/<uuid>`, клиенту `media/<uuid>?k=<token>&sig=1`
(без `&sig=1` подписи клиенту по-прежнему не отдаются, и только подпись под приёмкой своего заказа).

## «Сегодня» (`crm/dash`)

К прежним полям добавлено:
```
todo: {                                    // «Сделать сегодня»
  today, n,
  leads:    [{ id, status, next_at, next_note, route, name, phone, lang }],                      // пора перезвонить (next_at ≤ сегодня)
  offers:   [{ id, lead_id, status, total, created_at, valid_until, viewed_at, name, phone }],   // без ответа больше 2 дней, ещё действуют
  tomorrow: [{ id, window, status, client, phone, no_crew, no_deposit }],                         // завтрашние заказы без бригады или без задатка
  stale:    [{ id, status, created_at, updated_at, name, phone }] },                             // заявки без движения 3 дня (и без напоминания)
attention: {                               // «Требует внимания»
  n,
  no_deposit:  [{ id, date, window, deposit, client, phone }],             // ближайшие 7 дней, задаток не оплачен
  vans:        [{ id, name, plate, kind:'insp'|'oc', date, days }],        // сроки буса
  stock_low:   [{ id, name, unit, qty, min_qty }],
  claims:      [{ id, job_id, kind, text, reported_at, client }],          // новые рекламации клиентов
  open_days:   [{ staff_id, name, since }],                                // день не закрыт (начат вчера или больше 14 ч назад)
  off_asked:   [{ id, staff_id, name, from_date, to_date, kind, note }],   // просьбы о выходных
  client_msgs: [{ id, job_id, kind, text, date, at, client }],             // непрочитанные сообщения клиентов
  van_kit:     [{ id, van_id, name, plate, at, by_name, note, missing:[{i, t}] }],   // в последней проверке буса чего-то не хватало
  cash:        [{ staff_id, name, taken, handed, left }] },                // наличные на руках у бригадиров
setup: { phone, telegram, staff, vans, stock, done }                       // только владельцу — мастер «Что настроить»
```
Заказы без бригады на 7 дней — как раньше, `no_crew` в корне ответа. `incidents` в корне — теперь все со статусом не `done`.

## Приложение бригады (этап 2)

| Метод | Путь | |
|---|---|---|
| GET | `app/cash` | `{ taken, handed, left, payments:[{id,job_id,client,amount,kind,paid_at}], handovers:[{id,amount,note,at,by_name}] }` — наличные на руках (гроши) и история передач |
| GET | `app/off` | `{ off:[{id,staff_id,name,from_date,to_date,kind,note,status:'asked\|ok\|no',decided_at,created_at}] }` — мои просьбы и выходные |
| GET | `app/kit` | `{ kit:[{i, t:L}…11], materials:[{id, code, kind, name:L, unit:L}], vans:[{id,name,plate,odometer}], my_van, last_check }` |
| POST / DELETE | `app/tg/link` | ссылка привязки Telegram / отвязать (см. Telegram). Показывать кнопку, только если в `public` есть `tg_bot` |

`app/kit`: `kit` — список снаряжения буса (галочки), `materials` — расходники для «Сколько ушло материалов» (названия на 4 языках),
`my_van` — бус, на который я назначен сегодня-завтра (или null — тогда выбрать из `vans`), `last_check` — моя последняя проверка за 20 часов
`{ id, van_id, at, odo, fuel, ok:[i], missing:[i], note }` или null (значит, проверку сегодня ещё не делали).

**Новые события `app/sync`:**

| type | p | что делает |
|---|---|---|
| `van_check` | `{ van: id буса, odo?, fuel?: 0..4, ok:[индексы kit], missing:[индексы kit], note? }` | проверка буса в начале дня; `job` можно null. Обновляет одометр; есть `missing` → Telegram группе и «Сегодня». Ошибки: `van`, `fuel` |
| `materials` | `{ items:[{ item_id \| code \| kind, qty }] }` | «сколько ушло материалов» — **только бригадир**, нужен `job`. Со склада не списывает: числа попадают менеджеру как предложение. `kind` — первая позиция этого вида. Ошибки: `role`, `items`, `item`, `qty` |
| `off_ask` | `{ from, to?, kind?:'off\|vacation\|sick', note? }` | просьба о выходном (`job` null); id события = id просьбы. Ошибка: `dates` |

Оплата наличными (`payment` с `method:'cash'`) теперь «висит» на принявшем её сотруднике до `crm/cash/handover`.

## Кабинет клиента (этап 2)

`GET t/<token>` дополнен: `deposit_paid`, `tg` (Telegram привязан), `from.client_note` / `to.client_note`, `client_comment`,
`boxes[].unpacked_at`, а также
```
claims:   [{ id, kind, text, status:'new|work|done', client_text, amount, reported_at, resolved_at, photos:[uuid] }],   // его рекламации
messages: [{ id, kind, text, date, at, seen: 0|1 }],     // его сообщения менеджеру (последние 30), seen — менеджер прочитал
can_claim: bool, claim_until: ISO | null,                 // можно ли подать рекламацию и до какого времени
protocol: bool                                            // протокол приёмки уже доступен
```
Фото рекламаций в общий список `photos` не попадают — они в `claims[].photos` (открывать `media/<uuid>?k=<token>[&thumb=1]`).

| Метод | Путь | |
|---|---|---|
| POST | `t/<token>/message` | `{ text, kind?:'msg\|reschedule\|cancel', date? (для переноса) }` → `{id}`. В журнал заказа + Telegram группе. Не чаще **5 в час** (`429 limit`). Пусто → `400 text` |
| POST | `t/<token>/note` | заметка для бригады: `{ from?: текст, to?: текст }` (домофон, где встать; `''` — стереть). Не чаще 10 в час. Заказ завершён / отменён → `409 closed` |
| PUT | `t/<token>/photo/<uuid>[?thumb=1]` | фото к рекламации: тело — картинка `image/webp\|jpeg\|png`, ≤ 3 МБ → `{ sha256 }` или `{ dup:true }`. Не больше 5 ещё не прикреплённых (`429 limit`), 20 в сутки. Ошибки: `415 type`, `413 size`, `409 claim_closed`, `503 storage_off` |
| POST | `t/<token>/claim` | `{ text (от 5 знаков), photos?:[uuid ≤ 5], kind?:'damage\|delay\|other' }` → `{id}`. Не чаще 3 в сутки. До начала переезда → `409 claim_early`; позже 14 дней после завершения → `409 claim_closed` |
| GET | `t/<token>/protocol?lang=` | протокол приёмки (см. «Документы заказа») |
| POST | `t/<token>/box/<code>/unpack` | «Распаковал» → `{ status:'unpacked' }`; `{ undo:true }` — снять отметку → `{ status:'placed' }`. Коробку ещё не привезли → `409 box_not_delivered`; не его коробка → `404` |
| POST / DELETE | `t/<token>/tg` | ссылка привязки Telegram / отвязать |

Счётчик «распаковано N из M» считайте по `boxes[].status === 'unpacked'`; поиск по содержимому — по `boxes[].contents` на странице.
Оценка: `POST t/<token>/rate` (как раньше); при оценке ≥ 4 и `public.review_url` — показать «Оставить отзыв»; при ≤ 3 — форму рекламации.
Задаток: `deposit`, `deposit_paid`, как оплатить — `public.pay`.

## Решения (там, где задание оставляло выбор)

1. **Заметка клиента для бригады** хранится отдельно (`client_note`), а не в `access_notes`: иначе клиент стирал бы заметку менеджера. Показывать обе.
2. **Фото рекламации**: в базе `kind='other'` + `kind2='claim'` (ограничение старой таблицы на `kind` не меняем — только добавляем); в API это `kind:'claim'`.
3. **`client_text`** у рекламации — ответ клиенту (виден в кабинете); `resolution` — внутренняя заметка.
4. **Материалы**: событие `materials` ничего не списывает — списывает менеджер (`POST crm/jobs/<id>/materials`), и это «итоговое число», а не «ещё столько же».
   Позиции бригада может называть `item_id`, `code` или `kind`. У движения хранится закупочная цена на момент списания.
5. **«Размер» в нормах времени** = число бусов (1 / 2 / 3+): отдельного «размера» у заказа нет.
6. **Вместимость дня** по умолчанию не задана (0) — число бригад владелец вводит сам.
7. **Клиенту «бригада выехала»** — когда шаг 1 «Выезд» готов (кнопка «Выехали»), **«на месте»** — когда готов шаг 2 «Прибытие».
8. **Напоминание накануне**: если после 18:00 никто не открыл систему, оно уйдёт утром в день переезда (после 7:00) с текстом «сегодня».
9. **Менеджер и склад**: закупочные цены — это себестоимость, менеджеру не показываются (остатки и движения он ведёт).
10. **Перенос даты менеджером**: бригада получает сообщение, клиент — нет (перенос согласуют с ним лично).
11. **Незакрытый день** считается до 16 часов и помечается; поправить — `crm/staff/<id>/day_end` (в задании этого адреса не было).
12. **Язык сообщений клиенту** — язык заказа (`jobs.lang`): язык оферты / сайта, а для заказа из Пульта — язык клиента.
13. **`tg/hook`** отвечает 200 сразу, а разбор сообщения делает после ответа.
14. **Журнал сообщений** (`notif_log`) хранится 90 дней.
15. **Планировщик** запускается чтением (GET), а не «любым запросом»: тяжёлые запросы его не несут (см. «Планировщик»).
16. **Склад в минусе** не запрещён (списали больше, чем числится) — позиция просто попадает в «мало на складе»: значит, пора пересчитать.

## Бюджет обращений к базе

Cloudflare на бесплатном тарифе даёт **50 обращений к базе на один запрос**. Сервер считает их сам (каждую команду, в том числе каждую
команду пакета) и держится в пределах 45: отчёты, выгрузки и «Сегодня» читают сводными запросами (число обращений не зависит от числа
заказов), приём событий и планировщик останавливаются сами (`more: true`, следующий запуск). В проверке (`OS_TEST=1`) счётчик виден
в заголовке ответа `x-db-q` (вместе с отложенными сообщениями Telegram); в работе заголовка нет. Раздел 14 `tools/os/e2e2.mjs` строит
большую базу (20 сотрудников, 30 завершённых заказов, 210 оплат, заказ на 60 коробок / 30 вещей / 41 фото) и проверяет каждый запрос.
Только этот раздел: `ONLY=budget node tools/os/e2e2.mjs`.

## Проверка этапа 2 на своём компьютере

```bash
node tools/os/fake-tg.mjs &          # поддельный Telegram на :8799 (e2e2 поднимет его и сам, если не запущен)
npx wrangler pages dev public --d1 DB=melbus-os --r2 MEDIA=melbus-media --r2 VIDEOS=melbus-videos \
  --binding TEAM_KEY=test-team-key-123 --binding LINK_SECRET=local-secret --binding TELEGRAM_BOT_TOKEN=123:TEST \
  --binding TELEGRAM_API=http://localhost:8799 --binding OS_TEST=1 --port 8788 --persist-to <пустая папка>
node tools/os/e2e.mjs                # этап 1: 52 пункта, нужна ПУСТАЯ база
node tools/os/e2e2.mjs               # этап 2: 319 пунктов (вместе с бюджетом базы); база пустая или после e2e.mjs; можно запускать повторно
node tools/os/seed.mjs               # вместо проверок: демо-данные на ПУСТОЙ базе (в т. ч. для экранов этапа 2)
npx -y -p typescript tsc -p tools/os/tsconfig.json    # типы сервера (в проекте нет общего tsconfig)
```
`TELEGRAM_API` и `OS_TEST` — только для проверки; в Cloudflare их не задавать. Адрес сервера для проверок: аргумент
(`node tools/os/e2e2.mjs http://localhost:8790`) или `BASE=…`.

**Обновление старой базы.** Новая версия схемы ставится сама при первом запросе: `CREATE TABLE IF NOT EXISTS` для новых таблиц и
одна запись `MIGRATIONS` на версию (все её `ALTER TABLE` и отметка версии — одной транзакцией). Проверка: поднять сервер на коде
прошлой версии (`git worktree add ../old <коммит>`), `seed.mjs`, остановить, запустить новый код с той же `--persist-to` и прогнать
`node tools/os/upgrade-check.mjs` (старые данные на месте, новые адреса отвечают), затем `e2e2.mjs`.
