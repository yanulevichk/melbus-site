/**
 * СТАТЬЯ «СКОЛЬКО СТОИТ ПЕРЕЕЗД В ВАРШАВЕ» — страница под частый вопрос в поиске (26.12.2026).
 * Каждая фраза сразу на 4 языках. Цифры MELBUS НЕ пишутся руками: их подставляет views/Guide.astro из формулы цены
 * (src/data/move.ts, pricing.ts), поэтому статья не расходится с формой расчёта.
 * Рыночные цены — из прайсов варшавских фирм (обзор ноября 2026: docs/CENY-predlozhenie.md). Обновлять вместе с `asOf`.
 */
import type { L } from '../i18n/text';
import { GRID, HOURLY, moneyLocale } from '../data/pricing';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });
type F1 = Record<keyof L, (a: string) => string>;
type F2 = Record<keyof L, (a: string, b: string) => string>;

export const guide = {
  metaTitle: l('Сколько стоит переезд в Варшаве — цены и примеры', 'Ile kosztuje przeprowadzka w Warszawie — ceny i przykłady', 'Скільки коштує переїзд у Варшаві — ціни та приклади', 'Moving costs in Warsaw — prices and examples'),
  metaDesc: l(
    'Цены на переезд в Варшаве: студия, 2 и 3 комнаты, дом, бус с водителем. Из чего складывается цена, примеры и способы заплатить меньше.',
    'Ceny przeprowadzek w Warszawie: kawalerka, 2 i 3 pokoje, dom, bus z kierowcą. Z czego składa się cena, przykłady i sposoby, by zapłacić mniej.',
    'Ціни на переїзд у Варшаві: студія, 2 і 3 кімнати, будинок, бус із водієм. З чого складається ціна, приклади та способи заплатити менше.',
    'Moving prices in Warsaw: a studio, 2 and 3 rooms, a house, a van with a driver. What makes up the price, examples and ways to pay less.'),
  /** короткая подпись ссылки на статью (подвал) */
  nav: l('Сколько стоит переезд', 'Ile kosztuje przeprowadzka', 'Скільки коштує переїзд', 'Moving costs'),
  eyebrow: l('Цены', 'Ceny', 'Ціни', 'Prices'),
  h1: l('Сколько стоит переезд в Варшаве', 'Ile kosztuje przeprowadzka w Warszawie', 'Скільки коштує переїзд у Варшаві', 'How much does a move cost in Warsaw'),
  lead: {
    ru: (a, b) => `Коротко: переезд студии с бригадой — от ${a} zł, двухкомнатной квартиры — от ${b} zł. Ниже — из чего складывается цена и как заплатить меньше.`,
    pl: (a, b) => `W skrócie: przeprowadzka kawalerki z ekipą to od ${a} zł, mieszkania dwupokojowego — od ${b} zł. Niżej: z czego składa się cena i jak zapłacić mniej.`,
    uk: (a, b) => `Коротко: переїзд студії з бригадою — від ${a} zł, двокімнатної квартири — від ${b} zł. Нижче — з чого складається ціна і як заплатити менше.`,
    en: (a, b) => `In short: a studio move with a crew starts at ${a} zł and a two-room flat at ${b} zł. Below: what makes up the price and how to pay less.`,
  } as F2,
  asOf: l('Цены на декабрь 2026 года, с VAT', 'Ceny z grudnia 2026 r., z VAT', 'Ціни на грудень 2026 року, з VAT', 'Prices as of December 2026, VAT included'),
  cta: l('Посчитать мой переезд', 'Policz moją przeprowadzkę', 'Порахувати мій переїзд', 'Work out my move'),

  ours: {
    title: l('Цены MELBUS', 'Ceny MELBUS', 'Ціни MELBUS', 'MELBUS prices'),
    what: l('Что перевозим', 'Co przewozimy', 'Що перевозимо', 'What we move'),
    item: l('Один диван', 'Jedna sofa', 'Один диван', 'One sofa'),
    van: l('Бус с водителем, грузите сами', 'Bus z kierowcą, ładujesz sam', 'Бус із водієм, вантажите самі', 'Van with a driver, you load'),
    perHour: l('zł в час', 'zł za godzinę', 'zł за годину', 'zł per hour'),
    from: l('от', 'od', 'від', 'from'),
    note: l(
      'Пример: Мокотув → Бемово, 2 этаж, лифт в обоих домах. Ваша цена зависит от вещей, этажей и адресов — форма считает её за пару минут.',
      'Przykład: Mokotów → Bemowo, 2. piętro, winda w obu budynkach. Twoja cena zależy od rzeczy, pięter i adresów — formularz liczy ją w kilka minut.',
      'Приклад: Мокотув → Бемово, 2 поверх, ліфт в обох будинках. Ваша ціна залежить від речей, поверхів і адрес — форма рахує її за кілька хвилин.',
      'Example: Mokotów → Bemowo, 2nd floor, a lift in both buildings. Your price depends on your things, floors and addresses — the form works it out in a few minutes.'),
  },

  market: {
    title: l('Сколько берут в Варшаве', 'Ile biorą firmy w Warszawie', 'Скільки беруть у Варшаві', 'What Warsaw movers charge'),
    text: l(
      'По прайсам варшавских фирм на ноябрь 2026 года перевозка вещей из квартиры на 2–3 комнаты стоит обычно 1 600–2 500 zł, а полный переезд с упаковкой — 2 600–4 000 zł. Бус с двумя грузчиками по часам стоит 200–330 zł в час, минимум 2–3 часа.',
      'Według cenników warszawskich firm z listopada 2026 r. sam transport rzeczy z mieszkania 2–3-pokojowego kosztuje zwykle 1 600–2 500 zł, a pełna przeprowadzka z pakowaniem — 2 600–4 000 zł. Bus z dwoma pracownikami na godziny to 200–330 zł za godzinę, minimum 2–3 godziny.',
      'За прайсами варшавських фірм на листопад 2026 року перевезення речей із квартири на 2–3 кімнати коштує зазвичай 1 600–2 500 zł, а повний переїзд із пакуванням — 2 600–4 000 zł. Бус із двома вантажниками погодинно коштує 200–330 zł за годину, мінімум 2–3 години.',
      'According to Warsaw movers’ price lists from November 2026, transport alone for a 2–3 room flat usually costs 1,600–2,500 zł, and a full move with packing 2,600–4,000 zł. A van with two movers by the hour is 200–330 zł per hour, with a 2–3 hour minimum.'),
  },

  factors: {
    title: l('От чего зависит цена', 'Od czego zależy cena', 'Від чого залежить ціна', 'What the price depends on'),
    items: [
      [l('Сколько вещей', 'Ile jest rzeczy', 'Скільки речей', 'How much you have'),
       l('Цена считается по вещам, а не по метрам квартиры: шкаф до потолка и письменный стол требуют разного времени.', 'Cenę liczymy od rzeczy, a nie od metrażu: szafa pod sufit i biurko wymagają różnego czasu.', 'Ціна рахується за речами, а не за метрами квартири: шафа до стелі й письмовий стіл потребують різного часу.', 'The price is based on your things, not on floor area: a floor-to-ceiling wardrobe and a desk take different amounts of time.')],
      [l('Этаж и лифт', 'Piętro i winda', 'Поверх і ліфт', 'Floor and lift'),
       l('С лифтом этаж почти не влияет. Без лифта каждый этаж добавляет время переноски.', 'Z windą piętro prawie nie ma znaczenia. Bez windy każde piętro wydłuża noszenie.', 'З ліфтом поверх майже не впливає. Без ліфта кожен поверх додає час перенесення.', 'With a lift, the floor hardly matters. Without one, every floor adds carrying time.')],
      [l('Где встанет бус', 'Gdzie stanie bus', 'Де стане бус', 'Where the van can stop'),
       l('Если от подъезда до буса больше 50 метров, переноска занимает заметно дольше.', 'Jeśli od klatki do busa jest ponad 50 metrów, noszenie trwa wyraźnie dłużej.', 'Якщо від під’їзду до буса понад 50 метрів, перенесення триває помітно довше.', 'If the van has to stop more than 50 metres from the entrance, carrying takes noticeably longer.')],
      [l('Разборка и упаковка', 'Demontaż i pakowanie', 'Розбирання й пакування', 'Dismantling and packing'),
       l('Разобрать и собрать шкаф, упаковать кухню и хрупкое — это часы работы. В пакете «Под ключ» они уже в цене.', 'Rozkręcenie i skręcenie szafy, spakowanie kuchni i rzeczy delikatnych to godziny pracy. W pakiecie „Pod klucz” są już w cenie.', 'Розібрати й зібрати шафу, спакувати кухню та крихке — це години роботи. У пакеті «Під ключ» вони вже в ціні.', 'Taking a wardrobe apart and rebuilding it, packing the kitchen and fragile things — that is hours of work. In the Full service package they are already in the price.')],
    ] as [L, L][],
    road: [l('Дорога', 'Trasa', 'Дорога', 'Distance'), {
      ru: (km, r) => `Первые ${km} км от адреса до адреса входят в цену, дальше — ${r} zł за километр.`,
      pl: (km, r) => `Pierwsze ${km} km od adresu do adresu jest w cenie, dalej ${r} zł za kilometr.`,
      uk: (km, r) => `Перші ${km} км від адреси до адреси входять у ціну, далі — ${r} zł за кілометр.`,
      en: (km, r) => `The first ${km} km from address to address are included, then it is ${r} zł per kilometre.`,
    } as F2] as [L, F2],
    date: [l('Дата', 'Termin', 'Дата', 'Date'),
      l('В конце и начале месяца и в летние субботы переездов больше всего, и цена на 10 % выше. Со вторника по четверг в середине месяца она на 10 % ниже.', 'Pod koniec i na początku miesiąca oraz w letnie soboty przeprowadzek jest najwięcej i cena jest o 10% wyższa. Od wtorku do czwartku w środku miesiąca jest o 10% niższa.', 'Наприкінці й на початку місяця та в літні суботи переїздів найбільше, і ціна на 10 % вища. З вівторка по четвер у середині місяця вона на 10 % нижча.', 'At the end and start of the month and on summer Saturdays demand is highest, and the price is 10% higher. From Tuesday to Thursday in the middle of the month it is 10% lower.')] as [L, L],
  },

  fixed: {
    title: l('Почему фиксированная цена, а не по часам', 'Dlaczego stała cena, a nie za godziny', 'Чому фіксована ціна, а не погодинна', 'Why a fixed price and not an hourly rate'),
    text: l(
      'При оплате по часам итог известен только в конце: пробка, узкая лестница или медленный лифт — и счёт растёт. Мы считаем время заранее по списку вещей или по видео и называем одну цену. Она не меняется в день переезда. По часам у нас только бус с водителем, когда вы грузите сами.',
      'Przy rozliczeniu godzinowym kwotę poznajesz dopiero na końcu: korek, wąska klatka czy wolna winda — i rachunek rośnie. My liczymy czas z góry, na podstawie listy rzeczy albo wideo, i podajemy jedną cenę. Nie zmienia się ona w dniu przeprowadzki. Za godziny rozliczamy tylko bus z kierowcą, gdy ładujesz sam.',
      'За погодинної оплати підсумок відомий лише наприкінці: затор, вузькі сходи чи повільний ліфт — і рахунок зростає. Ми рахуємо час заздалегідь за списком речей або за відео й називаємо одну ціну. Вона не змінюється в день переїзду. Погодинно в нас лише бус із водієм, коли ви вантажите самі.',
      'With an hourly rate you only learn the total at the end: a traffic jam, a narrow staircase or a slow lift, and the bill grows. We work out the time in advance from your list of things or a video and give you one price. It does not change on moving day. Only the van with a driver is charged by the hour, when you do the loading yourself.'),
  },

  save: {
    title: l('Как заплатить меньше', 'Jak zapłacić mniej', 'Як заплатити менше', 'How to pay less'),
    items: [
      l('Выберите вторник, среду или четверг в середине месяца: минус 10 %.', 'Wybierz wtorek, środę lub czwartek w środku miesiąca: minus 10%.', 'Оберіть вівторок, середу або четвер у середині місяця: мінус 10 %.', 'Choose a Tuesday, Wednesday or Thursday in the middle of the month: 10% off.'),
      l('Упакуйте вещи сами и возьмите пакет «Перевозка».', 'Spakuj rzeczy samodzielnie i wybierz pakiet „Transport”.', 'Спакуйте речі самі й візьміть пакет «Перевезення».', 'Pack your things yourself and choose the Transport package.'),
      l('До переезда избавьтесь от лишнего: меньше вещей — ниже цена.', 'Przed przeprowadzką pozbądź się zbędnych rzeczy: mniej rzeczy to niższa cena.', 'До переїзду позбудьтеся зайвого: менше речей — нижча ціна.', 'Clear out what you do not need before the move: fewer things means a lower price.'),
      l('Забронируйте лифт и место для буса у подъезда: короткая переноска дешевле.', 'Zarezerwuj windę i miejsce dla busa pod klatką: krótsze noszenie kosztuje mniej.', 'Забронюйте ліфт і місце для буса біля під’їзду: коротке перенесення дешевше.', 'Reserve the lift and a spot for the van by the entrance: a shorter carry costs less.'),
      l('Нужно перевезти несколько вещей и есть кому грузить — возьмите бус с водителем по часам.', 'Masz do przewiezienia kilka rzeczy i kogoś do pomocy — weź bus z kierowcą na godziny.', 'Треба перевезти кілька речей і є кому вантажити — візьміть бус із водієм погодинно.', 'If you only have a few items and someone to help load, take the van with a driver by the hour.'),
    ] as L[],
  },

  examples: {
    title: l('Три примера', 'Trzy przykłady', 'Три приклади', 'Three examples'),
    a: l('Студия, вещи упакованы, лифт в обоих домах', 'Kawalerka, rzeczy spakowane, winda w obu budynkach', 'Студія, речі спаковані, ліфт в обох будинках', 'A studio, everything packed, a lift in both buildings'),
    b: l('2 комнаты, вещи упакованы, 3 этаж без лифта в обоих домах', '2 pokoje, rzeczy spakowane, 3. piętro bez windy w obu budynkach', '2 кімнати, речі спаковані, 3 поверх без ліфта в обох будинках', 'Two rooms, everything packed, 3rd floor with no lift in both buildings'),
    c: l('2 комнаты «Под ключ»: упаковка, разборка и сборка мебели', '2 pokoje „Pod klucz”: pakowanie, demontaż i montaż mebli', '2 кімнати «Під ключ»: пакування, розбирання та збирання меблів', 'Two rooms, Full service: packing, taking furniture apart and rebuilding it'),
  },

  faqTitle: l('Короткие ответы', 'Krótkie odpowiedzi', 'Короткі відповіді', 'Quick answers'),
  faq: {
    studio: [l('Сколько стоит переезд студии в Варшаве?', 'Ile kosztuje przeprowadzka kawalerki w Warszawie?', 'Скільки коштує переїзд студії у Варшаві?', 'How much does it cost to move a studio in Warsaw?'), {
      ru: (a, b) => `С бригадой и бусом — от ${a} zł с VAT, если вещи упакованы. С упаковкой и сборкой мебели — от ${b} zł.`,
      pl: (a, b) => `Z ekipą i busem — od ${a} zł z VAT, jeśli rzeczy są spakowane. Z pakowaniem i montażem mebli — od ${b} zł.`,
      uk: (a, b) => `З бригадою та бусом — від ${a} zł з VAT, якщо речі спаковані. З пакуванням і збиранням меблів — від ${b} zł.`,
      en: (a, b) => `With a crew and a van, from ${a} zł including VAT if everything is packed. With packing and furniture assembly, from ${b} zł.`,
    } as F2] as [L, F2],
    rise: [l('Может ли цена вырасти в день переезда?', 'Czy cena może wzrosnąć w dniu przeprowadzki?', 'Чи може ціна зрости в день переїзду?', 'Can the price go up on moving day?'),
      l('Нет. Цена, которую вы приняли, не меняется. Если вещей оказалось больше, новую цену мы называем до начала работ, и решение остаётся за вами.', 'Nie. Cena, którą zaakceptujesz, się nie zmienia. Jeśli rzeczy jest więcej, nową cenę podajemy przed rozpoczęciem pracy, a decyzja należy do Ciebie.', 'Ні. Ціна, яку ви прийняли, не змінюється. Якщо речей виявилося більше, нову ціну ми називаємо до початку робіт, і рішення залишається за вами.', 'No. The price you accepted does not change. If there turn out to be more things, we give you a new price before work starts, and the decision is yours.')] as [L, L],
    van: [l('Сколько стоит бус с водителем?', 'Ile kosztuje bus z kierowcą (taxi bagażowe)?', 'Скільки коштує бус із водієм?', 'How much is a van with a driver?'), {
      ru: (a) => `${a} zł в час с VAT, минимум 2 часа. Грузите вы сами.`,
      pl: (a) => `${a} zł za godzinę z VAT, minimum 2 godziny. Ładujesz samodzielnie.`,
      uk: (a) => `${a} zł за годину з VAT, мінімум 2 години. Вантажите ви самі.`,
      en: (a) => `${a} zł per hour including VAT, with a 2-hour minimum. You do the loading.`,
    } as F1] as [L, F1],
    when: [l('Когда переезжать дешевле всего?', 'Kiedy przeprowadzka jest najtańsza?', 'Коли переїжджати найдешевше?', 'When is moving cheapest?'),
      l('Со вторника по четверг в середине месяца. В конце и начале месяца и в летние субботы дороже.', 'Od wtorku do czwartku w środku miesiąca. Pod koniec i na początku miesiąca oraz w letnie soboty jest drożej.', 'З вівторка по четвер у середині місяця. Наприкінці й на початку місяця та в літні суботи дорожче.', 'From Tuesday to Thursday in the middle of the month. The end and start of the month and summer Saturdays cost more.')] as [L, L],
  },
};

/** вопросы и ответы статьи на нужном языке (цены — из формулы): для страницы и для разметки FAQPage */
export const guideFaq = (lang: keyof L): [string, string][] => {
  const f = new Intl.NumberFormat(moneyLocale(lang));
  const q = guide.faq;
  return [
    [q.studio[0][lang], q.studio[1][lang](f.format(GRID[0][0]), f.format(GRID[0][2]))],
    [q.rise[0][lang], q.rise[1][lang]],
    [q.van[0][lang], q.van[1][lang](String(HOURLY))],
    [q.when[0][lang], q.when[1][lang]],
  ];
};
