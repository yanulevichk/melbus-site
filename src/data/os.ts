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
