/**
 * МАРКИРОВКА КОРОБОК — блок на странице «Как мы работаем» (05.12.2026: перенесён с главной по совету дизайнера).
 * Каждая фраза сразу на 4 языках. Цвета комнат — явно разные и хорошо печатаются
 * (дизайнер: «серый, светло-серый, тёмно-серый на бегу не отличить, при печати поедут»).
 * Те же цвета — в прототипах наклеек /proto/labels/, приложения бригады /proto/app/ и страницы клиента /proto/track/.
 */
import type { L } from '../i18n/text';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });

/** цвета комнат: [комната, цвет полосы, номер на образце] */
export const ROOM_COLORS: [L, string, string][] = [
  [l('Кухня', 'Kuchnia', 'Кухня', 'Kitchen'), '#F28A1D', '01'],
  [l('Спальня', 'Sypialnia', 'Спальня', 'Bedroom'), '#2563EB', '02'],
  [l('Гостиная', 'Salon', 'Вітальня', 'Living room'), '#16A34A', '03'],
  [l('Детская', 'Pokój dziecięcy', 'Дитяча', 'Kids’ room'), '#EAB308', '04'],
  [l('Ванная', 'Łazienka', 'Ванна кімната', 'Bathroom'), '#9333EA', '05'],
];

export const boxes = {
  eyebrow: l('Коробки', 'Kartony', 'Коробки', 'Boxes'),
  h2: l('Маркировка коробок: вы точно знаете, где что лежит', 'Oznaczone kartony: zawsze wiesz, gdzie co jest', 'Маркування коробок: ви точно знаєте, де що лежить', 'Labelled boxes: you always know where everything is'),
  lead: l(
    'Белые коробки MELBUS привезём за несколько дней до переезда. На каждой — наклейка: цвет показывает комнату, номер — коробку, QR — список вещей внутри. В новом доме коробки сразу едут в свои комнаты.',
    'Białe kartony MELBUS przywieziemy kilka dni przed przeprowadzką. Na każdym jest naklejka: kolor wskazuje pokój, numer — karton, kod QR — listę rzeczy w środku. W nowym domu kartony od razu trafiają do swoich pokoi.',
    'Білі коробки MELBUS привеземо за кілька днів до переїзду. На кожній — наліпка: колір показує кімнату, номер — коробку, QR — список речей усередині. У новому домі коробки одразу їдуть у свої кімнати.',
    'We bring white MELBUS boxes a few days before your move. Each one has a label: the colour shows the room, the number the box, the QR code the list of items inside. In your new home every box goes straight to its room.'),
  keys: [
    [l('Цвет', 'Kolor', 'Колір', 'Colour'), l('комната', 'pokój', 'кімната', 'the room')],
    [l('Номер', 'Numer', 'Номер', 'Number'), l('коробка', 'karton', 'коробка', 'the box')],
    [l('QR', 'QR', 'QR', 'QR'), l('список вещей', 'lista rzeczy', 'список речей', 'the contents')],
  ] as [L, L][],
  alt: l('Белые коробки MELBUS с бирюзовым скотчем и наклейками пяти цветов с номерами и QR-кодами', 'Białe kartony MELBUS z turkusową taśmą i naklejkami w pięciu kolorach z numerami i kodami QR', 'Білі коробки MELBUS з бірюзовим скотчем і наліпками п’яти кольорів із номерами та QR-кодами', 'White MELBUS boxes with turquoise tape and labels in five colours with numbers and QR codes'),
  roomsAria: l('Цвета наклеек по комнатам', 'Kolory naklejek według pokoi', 'Кольори наліпок за кімнатами', 'Label colours by room'),
};
