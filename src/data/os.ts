/**
 * MELBUS OS — справочники системы (одна запись = 4 языка). Ими пользуются сервер (functions/api/os) и приложения:
 * приложение бригады /app/, Пульт /team/ и страница клиента /t/ получают их одним запросом GET /api/os/meta.
 * Шаги переезда, комнаты и цвета наклеек, чек-листы, обязательные фото, этапы вещей.
 */
import type { L } from '../i18n/text';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });

/** комнаты для коробок: те же цвета, что на наклейках (src/content/boxes.ts, /proto/labels/) */
export const BOX_ROOMS: { id: string; c: string; n: L }[] = [
  { id: 'kitchen', c: '#F28A1D', n: l('Кухня', 'Kuchnia', 'Кухня', 'Kitchen') },
  { id: 'bed', c: '#2563EB', n: l('Спальня', 'Sypialnia', 'Спальня', 'Bedroom') },
  { id: 'living', c: '#16A34A', n: l('Гостиная', 'Salon', 'Вітальня', 'Living room') },
  { id: 'kids', c: '#EAB308', n: l('Детская', 'Pokój dziecięcy', 'Дитяча', 'Kids’ room') },
  { id: 'bath', c: '#9333EA', n: l('Ванная', 'Łazienka', 'Ванна кімната', 'Bathroom') },
  { id: 'office', c: '#8B5A2B', n: l('Кабинет', 'Gabinet', 'Кабінет', 'Study') },
  { id: 'hall', c: '#DC2626', n: l('Прихожая', 'Przedpokój', 'Передпокій', 'Hallway') },
  { id: 'other', c: '#64748B', n: l('Балкон, гараж, другое', 'Balkon, garaż, inne', 'Балкон, гараж, інше', 'Balcony, garage, other') },
];

export interface StageDef {
  n: number; key: string; t: L; d: L; client: L;
  /** пункты чек-листа */
  check: L[];
  /** сколько фото обязательно и подписи к ним */
  photos: number; photoKind: 'before' | 'after' | 'parking' | 'odometer' | 'other'; labels: L[];
  cta: L;
}

/** 10 шагов переезда (docs/crm/SYSTEM.md §4). Набор шагов зависит от пакета — flow(). */
export const STAGES: StageDef[] = [
  { n: 1, key: 'depart', t: l('Выезд', 'Wyjazd', 'Виїзд', 'Departure'), d: l('Бус, инструменты, коробки', 'Bus, narzędzia, kartony', 'Бус, інструменти, коробки', 'Van, tools, boxes'),
    client: l('Бригада выехала к вам', 'Ekipa wyjechała do Ciebie', 'Бригада виїхала до вас', 'The crew is on the way'),
    check: [l('Ремни, одеяла и плёнка в бусе', 'Pasy, koce i folia w busie', 'Ремені, ковдри й плівка в бусі', 'Straps, blankets and film in the van'),
      l('Коробки, скотч и наклейки взяли', 'Kartony, taśma i naklejki zabrane', 'Коробки, скотч і наліпки взяли', 'Boxes, tape and labels on board'),
      l('Инструменты для сборки', 'Narzędzia do montażu', 'Інструменти для збирання', 'Assembly tools')],
    photos: 1, photoKind: 'odometer', labels: [l('Одометр', 'Licznik', 'Одометр', 'Odometer')], cta: l('Выехали', 'Wyjechaliśmy', 'Виїхали', 'We’re off') },
  { n: 2, key: 'arrive', t: l('Прибытие', 'Przyjazd', 'Прибуття', 'Arrival'), d: l('Подъезд и место для буса', 'Wejście i miejsce dla busa', 'Під’їзд і місце для буса', 'Entrance and parking'),
    client: l('Бригада на месте', 'Ekipa jest na miejscu', 'Бригада на місці', 'The crew has arrived'),
    check: [l('Позвонили клиенту', 'Zadzwoniliśmy do klienta', 'Зателефонували клієнту', 'Called the client'),
      l('Бус стоит и не мешает проезду', 'Bus stoi i nie blokuje przejazdu', 'Бус стоїть і не заважає проїзду', 'The van is parked and not blocking traffic')],
    photos: 2, photoKind: 'parking', labels: [l('Подъезд', 'Wejście', 'Під’їзд', 'Entrance'), l('Парковка', 'Parking', 'Парковка', 'Parking')], cta: l('Мы на месте', 'Jesteśmy na miejscu', 'Ми на місці', 'We’re here') },
  { n: 3, key: 'protect', t: l('Осмотр и защита', 'Oględziny i zabezpieczenie', 'Огляд і захист', 'Inspection and protection'), d: l('Фото «до» и защита дома', 'Zdjęcia „przed” i ochrona mieszkania', 'Фото «до» і захист дому', '“Before” photos and home protection'),
    client: l('Защищаем пол и двери, фото «до»', 'Zabezpieczamy podłogi i drzwi, zdjęcia „przed”', 'Захищаємо підлогу й двері, фото «до»', 'Protecting floors and doors, “before” photos'),
    check: [l('Защитили пол в проходе', 'Zabezpieczyliśmy podłogę w przejściu', 'Захистили підлогу в проході', 'Protected the floor along the route'),
      l('Заклеили углы и дверные косяки', 'Zabezpieczyliśmy narożniki i ościeżnice', 'Заклеїли кути й дверні одвірки', 'Covered corners and door frames'),
      l('Сфотографировали старые царапины', 'Sfotografowaliśmy stare rysy', 'Сфотографували старі подряпини', 'Photographed existing scratches')],
    photos: 4, photoKind: 'before', labels: [l('Прихожая', 'Przedpokój', 'Передпокій', 'Hallway'), l('Лестница', 'Klatka schodowa', 'Сходи', 'Stairs'), l('Двери', 'Drzwi', 'Двері', 'Doors'), l('Мебель', 'Meble', 'Меблі', 'Furniture')],
    cta: l('Готово, начинаем', 'Gotowe, zaczynamy', 'Готово, починаємо', 'Done, let’s start') },
  { n: 4, key: 'pack', t: l('Упаковка и разборка', 'Pakowanie i demontaż', 'Пакування й розбирання', 'Packing and dismantling'), d: l('Коробки по QR, мебель', 'Kartony z QR, meble', 'Коробки за QR, меблі', 'Boxes by QR, furniture'),
    client: l('Упаковка', 'Pakowanie', 'Пакування', 'Packing'), check: [], photos: 0, photoKind: 'other', labels: [],
    cta: l('Упаковка закончена', 'Pakowanie zakończone', 'Пакування завершено', 'Packing finished') },
  { n: 5, key: 'load', t: l('Погрузка', 'Załadunek', 'Завантаження', 'Loading'), d: l('Каждая коробка — скан у буса', 'Każdy karton — skan przy busie', 'Кожна коробка — скан біля буса', 'Scan every box at the van'),
    client: l('Погрузка', 'Załadunek', 'Завантаження', 'Loading'), check: [], photos: 0, photoKind: 'other', labels: [],
    cta: l('Всё в бусе, едем', 'Wszystko w busie, jedziemy', 'Усе в бусі, їдемо', 'All in the van, let’s go') },
  { n: 6, key: 'drive', t: l('В пути', 'W drodze', 'У дорозі', 'On the road'), d: l('Клиент видит «В пути»', 'Klient widzi „W drodze”', 'Клієнт бачить «У дорозі»', 'The client sees “On the road”'),
    client: l('Везём вещи на новый адрес', 'Wieziemy rzeczy pod nowy adres', 'Веземо речі на нову адресу', 'Driving to the new address'), check: [], photos: 0, photoKind: 'other', labels: [],
    cta: l('Приехали на новый адрес', 'Jesteśmy pod nowym adresem', 'Приїхали на нову адресу', 'Arrived at the new address') },
  { n: 7, key: 'unload', t: l('Выгрузка', 'Rozładunek', 'Розвантаження', 'Unloading'), d: l('Скан → нужная комната', 'Skan → właściwy pokój', 'Скан → потрібна кімната', 'Scan → the right room'),
    client: l('Заносим вещи', 'Wnosimy rzeczy', 'Заносимо речі', 'Carrying things in'), check: [], photos: 0, photoKind: 'other', labels: [],
    cta: l('Всё выгружено', 'Wszystko rozładowane', 'Усе розвантажено', 'All unloaded') },
  { n: 8, key: 'assemble', t: l('Сборка и расстановка', 'Montaż i ustawienie', 'Збирання й розстановка', 'Assembly and placing'), d: l('Мебель по местам', 'Meble na swoje miejsca', 'Меблі на місця', 'Furniture in place'),
    client: l('Собираем мебель', 'Składamy meble', 'Збираємо меблі', 'Assembling furniture'),
    check: [l('Мебель собрана и стоит по плану', 'Meble złożone i ustawione według planu', 'Меблі зібрані й стоять за планом', 'Furniture assembled and placed as planned'),
      l('Коробки разнесены по комнатам', 'Kartony rozniesione po pokojach', 'Коробки рознесені по кімнатах', 'Boxes taken to their rooms'),
      l('Плёнку и мусор забрали', 'Folia i śmieci zabrane', 'Плівку й сміття забрали', 'Film and rubbish removed')],
    photos: 0, photoKind: 'after', labels: [], cta: l('Готово', 'Gotowe', 'Готово', 'Done') },
  { n: 9, key: 'accept', t: l('Приёмка', 'Odbiór', 'Приймання', 'Handover'), d: l('Подпись клиента и оплата', 'Podpis klienta i płatność', 'Підпис клієнта й оплата', 'Client signature and payment'),
    client: l('Приёмка и оплата', 'Odbiór i płatność', 'Приймання й оплата', 'Handover and payment'), check: [], photos: 2, photoKind: 'after',
    labels: [l('Фото «после»', 'Zdjęcie „po”', 'Фото «після»', '“After” photo'), l('Фото «после»', 'Zdjęcie „po”', 'Фото «після»', '“After” photo')],
    cta: l('Завершить заказ', 'Zakończ zlecenie', 'Завершити замовлення', 'Complete the job') },
  { n: 10, key: 'back', t: l('Возврат на базу', 'Powrót do bazy', 'Повернення на базу', 'Back to base'), d: l('Бус и коробки', 'Bus i kartony', 'Бус і коробки', 'Van and boxes'),
    client: l('Готово', 'Gotowe', 'Готово', 'Done'),
    check: [l('Пустые коробки сданы на склад', 'Puste kartony oddane do magazynu', 'Порожні коробки здано на склад', 'Empty boxes returned to storage'),
      l('Бус чистый, одеяла сложены', 'Bus czysty, koce złożone', 'Бус чистий, ковдри складені', 'Van clean, blankets folded')],
    photos: 1, photoKind: 'odometer', labels: [l('Одометр', 'Licznik', 'Одометр', 'Odometer')], cta: l('Закрыть заказ', 'Zamknij zlecenie', 'Закрити замовлення', 'Close the job') },
];

/** Какие шаги у заказа: «Бус с водителем» — без осмотра/упаковки/сборки; «Перевозка» — упаковка и сборка, только если заказана разборка. */
export function flow(level: number, hasAsm: boolean): number[] {
  if (level === 1) return [1, 2, 5, 6, 7, 9, 10];
  if (level === 2) return hasAsm ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3, 5, 6, 7, 9, 10];
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
}

/** этапы вещи по виду (kind из ITEMS в move.ts): индекс = job_items.step */
const DIS = l('Разобрано', 'Rozłożone', 'Розібрано', 'Dismantled');
const WRAP = l('Упаковано', 'Zapakowane', 'Запаковано', 'Wrapped');
const LOAD = l('Загружено', 'Załadowane', 'Завантажено', 'Loaded');
const UNL = l('Выгружено', 'Rozładowane', 'Розвантажено', 'Unloaded');
const ASM = l('Собрано', 'Złożone', 'Зібрано', 'Assembled');
const PLACED = l('На месте', 'Na miejscu', 'На місці', 'In place');
export const ITEM_STEPS: Record<string, L[]> = {
  asm: [DIS, WRAP, LOAD, UNL, ASM],
  plain: [WRAP, LOAD, UNL, PLACED],
  conn: [l('Отключено', 'Odłączone', 'Відключено', 'Disconnected'), LOAD, UNL, l('Подключено', 'Podłączone', 'Підключено', 'Connected')],
  tv: [l('Снят', 'Zdjęty', 'Знято', 'Taken down'), WRAP, LOAD, UNL, PLACED],
};

export const INCIDENTS: { id: string; t: L }[] = [
  { id: 'damage', t: l('Повреждение', 'Uszkodzenie', 'Пошкодження', 'Damage') },
  { id: 'delay', t: l('Опоздание', 'Opóźnienie', 'Запізнення', 'Delay') },
  { id: 'access', t: l('Нет доступа, парковки, лифта', 'Brak dostępu, parkingu, windy', 'Немає доступу, парковки, ліфта', 'No access, parking or lift') },
  { id: 'client', t: l('Вопрос с клиентом', 'Sprawa z klientem', 'Питання з клієнтом', 'Issue with the client') },
  { id: 'vehicle', t: l('Бус', 'Bus', 'Бус', 'Van') },
  { id: 'other', t: l('Другое', 'Inne', 'Інше', 'Other') },
];

export const PAY_METHODS: { id: string; t: L }[] = [
  { id: 'blik', t: l('BLIK', 'BLIK', 'BLIK', 'BLIK') },
  { id: 'card', t: l('Карта', 'Karta', 'Картка', 'Card') },
  { id: 'cash', t: l('Наличные', 'Gotówka', 'Готівка', 'Cash') },
  { id: 'transfer', t: l('Перевод', 'Przelew', 'Переказ', 'Bank transfer') },
];

export const ROLES: { id: string; t: L }[] = [
  { id: 'owner', t: l('Владелец', 'Właściciel', 'Власник', 'Owner') },
  { id: 'manager', t: l('Менеджер', 'Menedżer', 'Менеджер', 'Manager') },
  { id: 'lead', t: l('Бригадир', 'Brygadzista', 'Бригадир', 'Crew lead') },
  { id: 'mover', t: l('Грузчик', 'Tragarz', 'Вантажник', 'Mover') },
  { id: 'packer', t: l('Упаковщик', 'Pakowacz', 'Пакувальник', 'Packer') },
  { id: 'driver', t: l('Водитель', 'Kierowca', 'Водій', 'Driver') },
];

/** статусы заказа для клиента и Пульта */
export const JOB_STATUS: Record<string, L> = {
  booked: l('Забронировано', 'Zarezerwowane', 'Заброньовано', 'Booked'),
  confirmed: l('Подтверждено', 'Potwierdzone', 'Підтверджено', 'Confirmed'),
  in_progress: l('Идёт переезд', 'Przeprowadzka trwa', 'Триває переїзд', 'Move in progress'),
  done: l('Готово', 'Gotowe', 'Готово', 'Done'),
  closed: l('Закрыто', 'Zamknięte', 'Закрито', 'Closed'),
  cancelled: l('Отменено', 'Anulowane', 'Скасовано', 'Cancelled'),
};

/* ═══════════ Этап 2 (23.12.2026): Telegram, шаблоны сообщений, склад, бусы, причины ═══════════ */

/** причины потери заявки (leads.lost_reason = id; своя причина — любой текст) */
export const LOST: { id: string; t: L }[] = [
  { id: 'price', t: l('Дорого', 'Za drogo', 'Дорого', 'Too expensive') },
  { id: 'competitor', t: l('Выбрал других', 'Wybrał inną firmę', 'Обрав інших', 'Chose another company') },
  { id: 'changed_mind', t: l('Передумал', 'Zrezygnował', 'Передумав', 'Changed their mind') },
  { id: 'no_answer', t: l('Не дозвонились', 'Brak kontaktu', 'Не додзвонилися', 'Could not reach') },
  { id: 'zone', t: l('Не наша зона', 'Poza naszym obszarem', 'Не наша зона', 'Outside our area') },
  { id: 'other', t: l('Другое', 'Inne', 'Інше', 'Other') },
];

/** снаряжение буса: проверка при начале дня (событие van_check: ok / missing — индексы этого списка) */
export const VAN_KIT: L[] = [
  l('Одеяла мебельные — не меньше 12', 'Koce meblowe — co najmniej 12', 'Ковдри меблеві — не менше 12', 'Furniture blankets — at least 12'),
  l('Ремни с храповиком — не меньше 6', 'Pasy z napinaczem — co najmniej 6', 'Ремені з храповиком — не менше 6', 'Ratchet straps — at least 6'),
  l('Распорные штанги — 2', 'Drążki rozporowe — 2', 'Розпірні штанги — 2', 'Cargo bars — 2'),
  l('Тележка', 'Wózek', 'Візок', 'Hand truck'),
  l('Тележка-платформа', 'Wózek platformowy', 'Візок-платформа', 'Platform dolly'),
  l('Инструмент для разборки и сборки', 'Narzędzia do demontażu i montażu', 'Інструмент для розбирання і збирання', 'Tools for dismantling and assembly'),
  l('Запас коробок, скотча и плёнки', 'Zapas kartonów, taśmy i folii', 'Запас коробок, скотчу і плівки', 'Spare boxes, tape and film'),
  l('Бахилы и перчатки', 'Ochraniacze na buty i rękawice', 'Бахіли і рукавиці', 'Shoe covers and gloves'),
  l('Терминал заряжен', 'Terminal naładowany', 'Термінал заряджено', 'Card terminal charged'),
  l('Аптечка и огнетушитель', 'Apteczka i gaśnica', 'Аптечка і вогнегасник', 'First-aid kit and fire extinguisher'),
  l('Чистый салон и кузов', 'Czysta kabina i przestrzeń ładunkowa', 'Чистий салон і кузов', 'Clean cab and cargo area'),
];

export const STOCK_KINDS: { id: string; t: L }[] = [
  { id: 'box', t: l('Коробки', 'Kartony', 'Коробки', 'Boxes') },
  { id: 'tape', t: l('Скотч', 'Taśma', 'Скотч', 'Tape') },
  { id: 'film', t: l('Плёнка', 'Folia', 'Плівка', 'Film') },
  { id: 'paper', t: l('Бумага', 'Papier', 'Папір', 'Paper') },
  { id: 'cover', t: l('Чехлы', 'Pokrowce', 'Чохли', 'Covers') },
  { id: 'label', t: l('Наклейки', 'Naklejki', 'Наліпки', 'Labels') },
  { id: 'wear', t: l('Бахилы и перчатки', 'Ochraniacze i rękawice', 'Бахіли і рукавиці', 'Shoe covers and gloves') },
  { id: 'tool', t: l('Снаряжение', 'Wyposażenie', 'Спорядження', 'Equipment') },
  { id: 'other', t: l('Другое', 'Inne', 'Інше', 'Other') },
];

const PCS = l('шт', 'szt.', 'шт', 'pcs');
const ROLL = l('рул.', 'rolka', 'рул.', 'roll');
const PAIR = l('пар', 'par', 'пар', 'pairs');
/** стандартный склад (заводится сам при первом открытии, остаток 0). code — постоянный ключ: по нему нормы расхода и имена на 4 языках */
export const STOCK_STD: { code: string; kind: string; name: L; unit: L; reusable?: boolean }[] = [
  { code: 'box_std', kind: 'box', name: l('Коробка белая MELBUS 60×40×40', 'Karton biały MELBUS 60×40×40', 'Коробка біла MELBUS 60×40×40', 'White MELBUS box 60×40×40'), unit: PCS },
  { code: 'box_book', kind: 'box', name: l('Коробка малая для книг', 'Karton mały na książki', 'Коробка мала для книжок', 'Small box for books'), unit: PCS },
  { code: 'box_ward', kind: 'box', name: l('Коробка гардеробная', 'Karton garderobiany', 'Коробка гардеробна', 'Wardrobe box'), unit: PCS },
  { code: 'tape', kind: 'tape', name: l('Скотч фирменный 48 мм × 66 м', 'Taśma firmowa 48 mm × 66 m', 'Скотч фірмовий 48 мм × 66 м', 'Branded tape 48 mm × 66 m'), unit: ROLL },
  { code: 'stretch', kind: 'film', name: l('Стрейч-плёнка', 'Folia stretch', 'Стретч-плівка', 'Stretch film'), unit: ROLL },
  { code: 'bubble', kind: 'film', name: l('Пузырчатая плёнка', 'Folia bąbelkowa', 'Бульбашкова плівка', 'Bubble wrap'), unit: l('м', 'm', 'м', 'm') },
  { code: 'paper', kind: 'paper', name: l('Бумага упаковочная', 'Papier pakowy', 'Папір пакувальний', 'Packing paper'), unit: l('кг', 'kg', 'кг', 'kg') },
  { code: 'cover_mattress', kind: 'cover', name: l('Чехол на матрас', 'Pokrowiec na materac', 'Чохол на матрац', 'Mattress cover'), unit: PCS },
  { code: 'cover_sofa', kind: 'cover', name: l('Чехол на диван или кресло', 'Pokrowiec na sofę lub fotel', 'Чохол на диван або крісло', 'Sofa or armchair cover'), unit: PCS },
  { code: 'labels', kind: 'label', name: l('Наклейки QR (лист 10 шт.)', 'Naklejki QR (arkusz 10 szt.)', 'Наліпки QR (аркуш 10 шт.)', 'QR labels (sheet of 10)'), unit: l('лист', 'arkusz', 'аркуш', 'sheet') },
  { code: 'shoe_covers', kind: 'wear', name: l('Бахилы', 'Ochraniacze na buty', 'Бахіли', 'Shoe covers'), unit: PAIR },
  { code: 'gloves', kind: 'wear', name: l('Перчатки', 'Rękawice', 'Рукавиці', 'Gloves'), unit: PAIR },
  { code: 'blanket', kind: 'tool', name: l('Одеяло мебельное', 'Koc meblowy', 'Ковдра меблева', 'Furniture blanket'), unit: PCS, reusable: true },
  { code: 'strap', kind: 'tool', name: l('Ремень с храповиком', 'Pas z napinaczem', 'Ремінь із храповиком', 'Ratchet strap'), unit: PCS, reusable: true },
  { code: 'bar', kind: 'tool', name: l('Распорная штанга', 'Drążek rozporowy', 'Розпірна штанга', 'Cargo bar'), unit: PCS, reusable: true },
  { code: 'dolly', kind: 'tool', name: l('Тележка', 'Wózek', 'Візок', 'Hand truck'), unit: PCS, reusable: true },
  { code: 'platform', kind: 'tool', name: l('Тележка-платформа', 'Wózek platformowy', 'Візок-платформа', 'Platform dolly'), unit: PCS, reusable: true },
  { code: 'corners', kind: 'tool', name: l('Уголки защитные', 'Narożniki ochronne', 'Кутики захисні', 'Corner protectors'), unit: PCS, reusable: true },
];
/** нормы расхода по умолчанию (settings.stock_norms): сколько единиц уходит на одну коробку (box) и на одну вещь мебели (item) */
export const STOCK_NORMS: Record<string, { box?: number; item?: number }> = {
  tape: { box: 0.05, item: 0.1 },     // рулон 66 м: ≈3 м на коробку, ≈6 м на вещь
  stretch: { item: 0.1 },             // рулон на ≈10 вещей
  bubble: { item: 0.5 },              // метров на вещь
  paper: { box: 0.2 },                // кг на коробку
};

export const STOCK_REASONS: { id: string; t: L }[] = [
  { id: 'in', t: l('Приход', 'Przyjęcie', 'Надходження', 'Received') },
  { id: 'job', t: l('Списание на заказ', 'Zużycie na zlecenie', 'Списання на замовлення', 'Used on a job') },
  { id: 'return', t: l('Возврат с заказа', 'Zwrot ze zlecenia', 'Повернення із замовлення', 'Returned from a job') },
  { id: 'writeoff', t: l('Списание', 'Odpis', 'Списання', 'Write-off') },
  { id: 'count', t: l('Пересчёт', 'Inwentaryzacja', 'Перерахунок', 'Stock count') },
];

export const EXPENSE_CATS: { id: string; t: L }[] = [
  { id: 'fuel', t: l('Топливо', 'Paliwo', 'Пальне', 'Fuel') },
  { id: 'materials', t: l('Материалы', 'Materiały', 'Матеріали', 'Materials') },
  { id: 'ads', t: l('Реклама', 'Reklama', 'Реклама', 'Advertising') },
  { id: 'repair', t: l('Ремонт и сервис', 'Naprawy i serwis', 'Ремонт і сервіс', 'Repairs and service') },
  { id: 'insurance', t: l('Страховка', 'Ubezpieczenie', 'Страхування', 'Insurance') },
  { id: 'other', t: l('Другое', 'Inne', 'Інше', 'Other') },
];

export const OFF_KINDS: { id: string; t: L }[] = [
  { id: 'off', t: l('Выходной', 'Dzień wolny', 'Вихідний', 'Day off') },
  { id: 'vacation', t: l('Отпуск', 'Urlop', 'Відпустка', 'Holiday') },
  { id: 'sick', t: l('Больничный', 'Zwolnienie lekarskie', 'Лікарняний', 'Sick leave') },
];
export const OFF_STATUS: Record<string, L> = {
  asked: l('Ждёт ответа', 'Czeka na odpowiedź', 'Чекає на відповідь', 'Waiting for a reply'),
  ok: l('Согласовано', 'Zatwierdzone', 'Погоджено', 'Approved'),
  no: l('Не согласовано', 'Niezatwierdzone', 'Не погоджено', 'Not approved'),
};

/** рекламации и происшествия: откуда и статус */
export const INC_STATUS: Record<string, L> = {
  new: l('Новая', 'Nowa', 'Нова', 'New'),
  work: l('В работе', 'W trakcie', 'У роботі', 'In progress'),
  done: l('Решена', 'Rozwiązana', 'Вирішена', 'Resolved'),
};
export const INC_SOURCE: Record<string, L> = {
  crew: l('Бригада', 'Ekipa', 'Бригада', 'Crew'),
  client: l('Клиент', 'Klient', 'Клієнт', 'Client'),
  office: l('Офис', 'Biuro', 'Офіс', 'Office'),
};

/**
 * Telegram: личные сообщения сотруднику (s_*) и клиенту (c_*), ответы бота. Подстановки в {скобках};
 * строка, в которой подстановка пустая, не отправляется (нет окна приезда — нет строки про него).
 */
export const TG: Record<string, L> = {
  s_linked: l('Готово, {name}! Сюда будут приходить ваши заказы MELBUS: назначения, изменения и напоминания.\nОтключить — команда /stop.',
    'Gotowe, {name}! Tutaj będą przychodzić Twoje zlecenia MELBUS: przydziały, zmiany i przypomnienia.\nWyłączenie — komenda /stop.',
    'Готово, {name}! Сюди надходитимуть ваші замовлення MELBUS: призначення, зміни й нагадування.\nВимкнути — команда /stop.',
    'Done, {name}! Your MELBUS jobs will arrive here: assignments, changes and reminders.\nTo turn this off, send /stop.'),
  s_assigned: l('🗓 Вас назначили на переезд {job}\nДата: {date}\nВремя приезда: {window}\nОткуда: {from}\nКуда: {to}\nРоль: {role}',
    '🗓 Masz nowe zlecenie {job}\nData: {date}\nGodzina przyjazdu: {window}\nSkąd: {from}\nDokąd: {to}\nRola: {role}',
    '🗓 Вас призначили на переїзд {job}\nДата: {date}\nЧас приїзду: {window}\nЗвідки: {from}\nКуди: {to}\nРоль: {role}',
    '🗓 You’ve been assigned to move {job}\nDate: {date}\nArrival time: {window}\nFrom: {from}\nTo: {to}\nRole: {role}'),
  s_removed: l('Вас сняли с переезда {job} ({date}).', 'Zlecenie {job} ({date}) nie jest już do Ciebie przypisane.',
    'Вас зняли з переїзду {job} ({date}).', 'You’ve been taken off move {job} ({date}).'),
  s_changed: l('Переезд {job} перенесён.\nНовая дата: {date}\nВремя приезда: {window}', 'Zlecenie {job} ma nowy termin.\nData: {date}\nGodzina przyjazdu: {window}',
    'Переїзд {job} перенесено.\nНова дата: {date}\nЧас приїзду: {window}', 'Move {job} has been rescheduled.\nNew date: {date}\nArrival time: {window}'),
  s_cancelled: l('Переезд {job} ({date}) отменён.', 'Zlecenie {job} ({date}) zostało anulowane.', 'Переїзд {job} ({date}) скасовано.', 'Move {job} ({date}) has been cancelled.'),
  s_remind: l('⏰ Завтра переезд {job}\nВремя приезда: {window}\nОткуда: {from}\nКуда: {to}\nБригада: {crew}',
    '⏰ Jutro zlecenie {job}\nGodzina przyjazdu: {window}\nSkąd: {from}\nDokąd: {to}\nEkipa: {crew}',
    '⏰ Завтра переїзд {job}\nЧас приїзду: {window}\nЗвідки: {from}\nКуди: {to}\nБригада: {crew}',
    '⏰ Move {job} is tomorrow\nArrival time: {window}\nFrom: {from}\nTo: {to}\nCrew: {crew}'),
  s_remind_today: l('⏰ Сегодня переезд {job}\nВремя приезда: {window}\nОткуда: {from}\nКуда: {to}\nБригада: {crew}',
    '⏰ Dziś zlecenie {job}\nGodzina przyjazdu: {window}\nSkąd: {from}\nDokąd: {to}\nEkipa: {crew}',
    '⏰ Сьогодні переїзд {job}\nЧас приїзду: {window}\nЗвідки: {from}\nКуди: {to}\nБригада: {crew}',
    '⏰ Move {job} is today\nArrival time: {window}\nFrom: {from}\nTo: {to}\nCrew: {crew}'),
  s_day_open: l('Рабочий день не закрыт. Откройте приложение MELBUS и нажмите «Закончить день».',
    'Dzień pracy nie został zamknięty. Otwórz aplikację MELBUS i naciśnij „Zakończ dzień”.',
    'Робочий день не закрито. Відкрийте застосунок MELBUS і натисніть «Завершити день».',
    'Your working day is still open. Open the MELBUS app and tap “End the day”.'),
  s_off_ok: l('Выходные {from} – {to} согласованы.', 'Wolne {from} – {to} zostało zatwierdzone.', 'Вихідні {from} – {to} погоджено.', 'Your time off {from} – {to} is approved.'),
  s_off_no: l('Выходные {from} – {to} не согласованы. Свяжитесь с менеджером.', 'Wolne {from} – {to} nie zostało zatwierdzone. Skontaktuj się z menedżerem.',
    'Вихідні {from} – {to} не погоджено. Зв’яжіться з менеджером.', 'Your time off {from} – {to} was not approved. Please contact your manager.'),
  c_linked: l('Готово! Сюда будут приходить сообщения о вашем переезде {job}.\nСтраница вашего переезда: {link}\nОтключить — команда /stop.',
    'Gotowe! Tutaj będą przychodzić wiadomości o Twojej przeprowadzce {job}.\nStrona Twojej przeprowadzki: {link}\nWyłączenie — komenda /stop.',
    'Готово! Сюди надходитимуть повідомлення про ваш переїзд {job}.\nСторінка вашого переїзду: {link}\nВимкнути — команда /stop.',
    'Done! Messages about your move {job} will arrive here.\nYour move page: {link}\nTo turn this off, send /stop.'),
  c_confirmed: l('Ваш переезд подтверждён.\nДата: {date}\nВремя приезда бригады: {window}\nСтраница вашего переезда: {link}',
    'Przeprowadzka potwierdzona.\nData: {date}\nGodzina przyjazdu ekipy: {window}\nStrona Twojej przeprowadzki: {link}',
    'Ваш переїзд підтверджено.\nДата: {date}\nЧас приїзду бригади: {window}\nСторінка вашого переїзду: {link}',
    'Your move is confirmed.\nDate: {date}\nCrew arrival time: {window}\nYour move page: {link}'),
  c_remind: l('Напоминаем: завтра ваш переезд.\nВремя приезда бригады: {window}\nСтраница вашего переезда: {link}',
    'Przypominamy: jutro Twoja przeprowadzka.\nGodzina przyjazdu ekipy: {window}\nStrona Twojej przeprowadzki: {link}',
    'Нагадуємо: завтра ваш переїзд.\nЧас приїзду бригади: {window}\nСторінка вашого переїзду: {link}',
    'A reminder: your move is tomorrow.\nCrew arrival time: {window}\nYour move page: {link}'),
  c_remind_today: l('Напоминаем: сегодня ваш переезд.\nВремя приезда бригады: {window}\nСтраница вашего переезда: {link}',
    'Przypominamy: dziś Twoja przeprowadzka.\nGodzina przyjazdu ekipy: {window}\nStrona Twojej przeprowadzki: {link}',
    'Нагадуємо: сьогодні ваш переїзд.\nЧас приїзду бригади: {window}\nСторінка вашого переїзду: {link}',
    'A reminder: your move is today.\nCrew arrival time: {window}\nYour move page: {link}'),
  c_depart: l('Бригада выехала к вам.\nСледить за переездом: {link}', 'Ekipa wyjechała do Ciebie.\nŚledź przeprowadzkę: {link}',
    'Бригада виїхала до вас.\nСтежити за переїздом: {link}', 'The crew is on the way.\nFollow your move: {link}'),
  c_arrive: l('Бригада на месте.', 'Ekipa jest na miejscu.', 'Бригада на місці.', 'The crew has arrived.'),
  c_change: l('Нужно ваше согласие на дополнительную работу:\n{title} — {price}\nБез вашего согласия мы её не начнём.\nОтветить: {link}',
    'Potrzebna jest Twoja zgoda na pracę dodatkową:\n{title} — {price}\nBez Twojej zgody jej nie zaczniemy.\nOdpowiedz: {link}',
    'Потрібна ваша згода на додаткову роботу:\n{title} — {price}\nБез вашої згоди ми її не почнемо.\nВідповісти: {link}',
    'We need your approval for extra work:\n{title} — {price}\nWe won’t start it without your approval.\nReply here: {link}'),
  c_done: l('Переезд завершён. Спасибо, что выбрали MELBUS!\nОцените нашу работу: {link}', 'Przeprowadzka zakończona. Dziękujemy za wybór MELBUS!\nOceń naszą pracę: {link}',
    'Переїзд завершено. Дякуємо, що обрали MELBUS!\nОцініть нашу роботу: {link}', 'Your move is complete. Thank you for choosing MELBUS!\nRate our work: {link}'),
  stop: l('Сообщения отключены. Включить снова можно по ссылке из приложения или со страницы переезда.',
    'Powiadomienia wyłączone. Możesz włączyć je ponownie linkiem z aplikacji lub ze strony przeprowadzki.',
    'Сповіщення вимкнено. Увімкнути знову можна за посиланням із застосунку або зі сторінки переїзду.',
    'Notifications are off. You can turn them back on with the link in the app or on your move page.'),
  hint: l('Это бот MELBUS. Чтобы получать сообщения, откройте ссылку из приложения бригады или со страницы вашего переезда.',
    'To bot MELBUS. Aby otrzymywać powiadomienia, otwórz link z aplikacji ekipy lub ze strony swojej przeprowadzki.',
    'Це бот MELBUS. Щоб отримувати сповіщення, відкрийте посилання із застосунку бригади або зі сторінки вашого переїзду.',
    'This is the MELBUS bot. To get notifications, open the link from the crew app or from your move page.'),
  bad_code: l('Ссылка устарела. Откройте её заново из приложения или со страницы переезда.', 'Link wygasł. Otwórz go ponownie z aplikacji lub ze strony przeprowadzki.',
    'Посилання застаріло. Відкрийте його знову із застосунку або зі сторінки переїзду.', 'This link has expired. Open it again from the app or from your move page.'),
};

/**
 * Готовые тексты для клиента (менеджер отправляет сам: WhatsApp, Telegram, SMS) — GET crm/msg.
 * Подстановки: {hello} (приветствие с именем или без) {date} {window} {price} {link} {phone}; строка с пустой подстановкой выпадает.
 */
export const MSG_HELLO: { name: L; plain: L } = {
  name: l('Здравствуйте, {name}!', 'Dzień dobry, {name}!', 'Добрий день, {name}!', 'Hello {name},'),
  plain: l('Здравствуйте!', 'Dzień dobry!', 'Добрий день!', 'Hello,'),
};
export const MSG: { id: string; for: ('lead' | 'job')[]; t: L; text: L }[] = [
  { id: 'offer', for: ['lead', 'job'], t: l('Оферта', 'Oferta', 'Оферта', 'Offer'),
    text: l('{hello}\nЭто MELBUS. Ваша оферта на переезд: {link}\nЦена {price} — фиксированная, без доплат на месте.\nЕсли есть вопросы — позвоните нам: {phone}',
      '{hello}\nTu MELBUS. Oferta na przeprowadzkę: {link}\nCena {price} jest stała, bez dopłat na miejscu.\nW razie pytań prosimy o telefon: {phone}',
      '{hello}\nЦе MELBUS. Ваша оферта на переїзд: {link}\nЦіна {price} — фіксована, без доплат на місці.\nЯкщо є запитання — зателефонуйте нам: {phone}',
      '{hello}\nThis is MELBUS. Here is your moving offer: {link}\nThe price of {price} is fixed — no extra charges on the day.\nAny questions? Call us: {phone}') },
  { id: 'confirm', for: ['job'], t: l('Подтверждение', 'Potwierdzenie', 'Підтвердження', 'Confirmation'),
    text: l('{hello}\nПодтверждаем ваш переезд с MELBUS.\nДата: {date}\nВремя приезда бригады: {window}\nЦена: {price}\nСтраница вашего переезда: {link}',
      '{hello}\nPotwierdzamy przeprowadzkę z MELBUS.\nData: {date}\nGodzina przyjazdu ekipy: {window}\nCena: {price}\nStrona Twojej przeprowadzki: {link}',
      '{hello}\nПідтверджуємо ваш переїзд із MELBUS.\nДата: {date}\nЧас приїзду бригади: {window}\nЦіна: {price}\nСторінка вашого переїзду: {link}',
      '{hello}\nWe confirm your move with MELBUS.\nDate: {date}\nCrew arrival time: {window}\nPrice: {price}\nYour move page: {link}') },
  { id: 'remind', for: ['job'], t: l('Напоминание', 'Przypomnienie', 'Нагадування', 'Reminder'),
    text: l('{hello}\nНапоминаем о переезде с MELBUS.\nДата: {date}\nВремя приезда бригады: {window}\nСтраница вашего переезда: {link}\nНаш телефон: {phone}',
      '{hello}\nPrzypominamy o przeprowadzce z MELBUS.\nData: {date}\nGodzina przyjazdu ekipy: {window}\nStrona Twojej przeprowadzki: {link}\nNasz telefon: {phone}',
      '{hello}\nНагадуємо про переїзд із MELBUS.\nДата: {date}\nЧас приїзду бригади: {window}\nСторінка вашого переїзду: {link}\nНаш телефон: {phone}',
      '{hello}\nA reminder about your move with MELBUS.\nDate: {date}\nCrew arrival time: {window}\nYour move page: {link}\nOur phone: {phone}') },
  { id: 'cabinet', for: ['job'], t: l('Ссылка на страницу переезда', 'Link do strony przeprowadzki', 'Посилання на сторінку переїзду', 'Move page link'),
    text: l('{hello}\nСтраница вашего переезда MELBUS: {link}\nТам видно бригаду, шаги переезда, коробки и оплату.',
      '{hello}\nStrona Twojej przeprowadzki MELBUS: {link}\nZnajdziesz tam ekipę, etapy przeprowadzki, kartony i płatności.',
      '{hello}\nСторінка вашого переїзду MELBUS: {link}\nТам видно бригаду, кроки переїзду, коробки й оплату.',
      '{hello}\nYour MELBUS move page: {link}\nYou’ll see the crew, the steps of the move, your boxes and payments there.') },
  { id: 'review', for: ['job'], t: l('Просьба об отзыве', 'Prośba o opinię', 'Прохання про відгук', 'Review request'),
    text: l('{hello}\nСпасибо, что выбрали MELBUS! Будем благодарны за отзыв: {link}',
      '{hello}\nDziękujemy za wybór MELBUS! Będziemy wdzięczni za opinię: {link}',
      '{hello}\nДякуємо, що обрали MELBUS! Будемо вдячні за відгук: {link}',
      '{hello}\nThank you for choosing MELBUS! We’d be grateful for a review: {link}') },
  { id: 'no_answer', for: ['lead', 'job'], t: l('Не дозвонились', 'Nie udało się dodzwonić', 'Не додзвонилися', 'Missed call'),
    text: l('{hello}\nЭто MELBUS — вы оставляли заявку на переезд. Мы звонили, но не дозвонились.\nНапишите, когда вам удобно поговорить.\nНаш телефон: {phone}',
      '{hello}\nTu MELBUS — w sprawie zapytania o przeprowadzkę. Dzwoniliśmy, ale nie udało się połączyć.\nProsimy o wiadomość, kiedy możemy zadzwonić.\nNasz telefon: {phone}',
      '{hello}\nЦе MELBUS — ви залишали заявку на переїзд. Ми телефонували, але не додзвонилися.\nНапишіть, коли вам зручно поговорити.\nНаш телефон: {phone}',
      '{hello}\nThis is MELBUS — you asked us about a move. We called but couldn’t reach you.\nLet us know when it’s a good time to talk.\nOur phone: {phone}') },
];
