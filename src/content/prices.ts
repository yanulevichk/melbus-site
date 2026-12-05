/**
 * ЦЕНЫ НА САЙТЕ — тексты блока «По часам — только бус с водителем» (сторис) и пакетов (демо /proto/alive/). Каждая фраза сразу на 4 языках.
 * Цифры — src/data/move.ts (одна формула для всего сайта), пакеты — src/data/pricing.ts.
 * 18.11.2026: вместо «Мы не продаём часы» — «Можно и по часам» (решение владельца: кого пугает фиксированная цена,
 * может выбрать почасовую; тактично объясняем, почему фиксированная выгоднее, без упрёков другим фирмам).
 */
import type { L } from '../i18n/text';
import { HOURLY } from '../data/move';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });
/** подставляет ставку «Грузотакси» и минимум часов */
const h = (x: L): L => Object.fromEntries(Object.entries(x).map(([k, s]) => [k, s.replace('{rate}', String(HOURLY)).replace('{min}', '2')])) as L;

export const noHours = {
  // 05.12.2026 (владелец): по часам — только «Грузотакси» (грузит клиент, время зависит от него); бригада — только фиксированная цена
  h2: l('По часам — только бус с водителем', 'Za godzinę — tylko bus z kierowcą', 'Погодинно — лише бус із водієм', 'Hourly — only for a van with a driver'),
  lead: h(l(
    'Грузите сами — платите за время: бус с водителем, {rate} zł в час. Работает наша бригада — цена фиксированная: пробки, лестницы и время работы — наш риск.',
    'Ładujesz sam — płacisz za czas: bus z kierowcą, {rate} zł za godzinę. Pracuje nasza ekipa — cena jest stała: korki, schody i czas pracy to nasze ryzyko.',
    'Вантажите самі — платите за час: бус із водієм, {rate} zł на годину. Працює наша бригада — ціна фіксована: затори, сходи й час роботи — наш ризик.',
    'Loading it yourself? You pay for the time: a van with a driver, {rate} zł an hour. Our crew doing the work? The price is fixed: traffic, stairs and working time are our risk.')),
  them: l('По часам', 'Za godzinę', 'Погодинно', 'Hourly'),
  us: l('Фиксированная цена', 'Stała cena', 'Фіксована ціна', 'Fixed price'),
  rows: [
    [l('Счёт растёт с каждой пробкой и долгим лифтом', 'Rachunek rośnie z każdym korkiem i wolną windą', 'Рахунок росте з кожним затором і повільним ліфтом', 'The bill grows with every traffic jam and slow lift'),
     l('Пробки, лестницы и тяжёлый шкаф — наш риск', 'Korki, schody i ciężka szafa — to nasze ryzyko', 'Затори, сходи й важка шафа — наш ризик', 'Traffic, stairs and a heavy wardrobe are our risk')],
    [l('Итог узнаёте в конце дня', 'Kwotę poznajesz na koniec dnia', 'Підсумок дізнаєтеся наприкінці дня', 'You learn the total at the end of the day'),
     l('Итог известен до начала работ', 'Kwotę znasz przed rozpoczęciem prac', 'Підсумок відомий до початку робіт', 'You know the total before we start')],
    [h(l('Минимум {min} часа, даже если управились быстрее', 'Minimum {min} godziny, nawet gdy skończymy szybciej', 'Мінімум {min} години, навіть якщо впоралися швидше', '{min} hours minimum, even if we finish sooner')),
     l('Платите за весь переезд, а не за время', 'Płacisz za całą przeprowadzkę, a nie za czas', 'Платите за весь переїзд, а не за час', 'You pay for the whole move, not for the time')],
  ] as [L, L][],
};

export const pkgText = {
  h2: l('Три пакета', 'Trzy pakiety', 'Три пакети', 'Three packages'),
  lead: l('Пример — 2 комнаты по Варшаве, с лифтом. Для вашего переезда цену посчитает форма: по вашим вещам и адресам.', 'Przykład — 2 pokoje w Warszawie, z windą. Cenę Twojej przeprowadzki policzy formularz: według Twoich rzeczy i adresów.', 'Приклад — 2 кімнати у Варшаві, з ліфтом. Ціну вашого переїзду порахує форма: за вашими речами й адресами.', 'Example: a 2-room flat in Warsaw, with a lift. The form prices your own move from your things and addresses.'),
  best: l('Меньше всего забот', 'Najmniej zmartwień', 'Найменше клопоту', 'Least hassle'),
  from: l('от', 'od', 'від', 'from'),
  perHour: l('{n} zł в час', '{n} zł za godzinę', '{n} zł на годину', '{n} zł an hour'),
  calc: l('Посчитать свой переезд', 'Policz swoją przeprowadzkę', 'Порахувати свій переїзд', 'Price your move'),
  choose: l('Выбрать', 'Wybieram', 'Обрати', 'Choose'),
};
