/**
 * ВНУТРЕННИЕ СТРАНИЦЫ — заголовки для поиска (meta) и содержание, каждая фраза сразу на 4 языках.
 * Меняем фразу — меняем её на всех языках. Тип L требует все 4 языка.
 */
import type { L } from '../i18n/text';
import { brand } from '../config/brand';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });
const y = brand.facts.years;

/** icons — 3D-иконки к пунктам (public/img/icons/<имя>.webp), по одной на пункт */
export interface LBlock { type: 'list' | 'text' | 'faq' | 'cards'; eyebrow?: L; title: L; lead?: L; items?: [L, L][]; icons?: string[] }
export interface LMedia { video: string; poster: string; alt: L; caption?: L; square?: boolean }
export interface LPage { eyebrow: L; title: L; lead?: L; media?: LMedia; blocks?: LBlock[] }

/** title и description для поиска и превью ссылок; nav — какой пункт меню подсветить */
/** seo — заголовок вкладки и поиска Google (с городом и сутью); если не задан, берётся title */
export const meta: Record<string, { title: L; seo?: L; description: L; nav?: string }> = {
  home: {
    title: l('переезды в Варшаве с фиксированной ценой', 'przeprowadzki w Warszawie ze stałą ceną', 'переїзди у Варшаві з фіксованою ціною', 'moving in Warsaw at a fixed price'),
    description: l('Переезды квартир, домов и офисов по Варшаве, Польше и ЕС. Фиксированная цена по видео, без доплат. Фактура VAT, BLIK, карта или наличные, 7 дней в неделю.', 'Przeprowadzki mieszkań, domów i biur w Warszawie, w Polsce i w UE. Stała cena na podstawie wideo, bez dopłat. Faktura VAT, BLIK, karta lub gotówka, 7 dni w tygodniu.', 'Переїзди квартир, будинків і офісів у Варшаві, Польщі та ЄС. Фіксована ціна за відео, без доплат. Фактура VAT, BLIK, картка або готівка, 7 днів на тиждень.', 'Flat, house and office moves in Warsaw, across Poland and the EU. A fixed price from a video, with no extra fees. VAT invoice, BLIK, card or cash, 7 days a week.'),
  },
  services: {
    title: l('Услуги', 'Usługi', 'Послуги', 'Services'),
    seo: l('Услуги по переезду в Варшаве и рядом', 'Usługi przeprowadzkowe w Warszawie i okolicach', 'Послуги з переїзду у Варшаві та поруч', 'Moving services in Warsaw and nearby'),
    description: l('Переезды квартир, домов и офисов, перевозка и сборка мебели, упаковка и коробки, вывоз старой мебели, уборка.', 'Przeprowadzki mieszkań, domów i biur, transport mebli, pakowanie i kartony, montaż mebli, wywóz starych mebli i sprzątanie.', 'Переїзди квартир, будинків і офісів, перевезення та збирання меблів, пакування й коробки, вивезення старих меблів, прибирання.', 'Flat, house and office moves, furniture transport and assembly, packing and boxes, old furniture removal and cleaning.'),
    nav: 'services',
  },
  pricing: {
    title: l('Цены и расчёт переезда', 'Cennik i wycena przeprowadzki', 'Ціни й розрахунок переїзду', 'Moving prices and quote'),
    seo: l('Цены на переезд в Варшаве — расчёт онлайн', 'Cennik przeprowadzek w Warszawie — wycena online', 'Ціни на переїзд у Варшаві — розрахунок онлайн', 'Moving prices in Warsaw — online quote'),
    description: l('Отметьте вещи или пришлите видео — цена за весь переезд сразу, и она не изменится. Бус с водителем, перевозка, под ключ.', 'Zaznacz rzeczy albo wyślij wideo — od razu cena za całą przeprowadzkę, która się nie zmieni. Bus z kierowcą (taxi bagażowe), transport, pod klucz.', 'Позначте речі або надішліть відео — ціна за весь переїзд одразу, і вона не зміниться. Бус із водієм, перевезення, під ключ.', 'Pick your things or send a video and get a price for the whole move right away — one that won’t change. Van with a driver, transport, full service.'),
    nav: 'pricing',
  },
  how: {
    title: l('Как мы работаем', 'Jak pracujemy', 'Як ми працюємо', 'How we work'),
    seo: l('Как проходит переезд и как работает фиксированная цена', 'Przeprowadzka krok po kroku i gwarancja stałej ceny', 'Як проходить переїзд і як працює фіксована ціна', 'How a fixed-price move works, step by step'),
    description: l('Шаги переезда и стандарты бригады MELBUS: перчатки, бахилы, защита дома, порядок в коробках.', 'Etapy przeprowadzki i standardy ekipy MELBUS: rękawice, ochraniacze na buty, ochrona domu, porządek w kartonach.', 'Кроки переїзду та стандарти бригади MELBUS: рукавички, бахіли, захист дому, порядок у коробках.', 'The steps of a MELBUS move and our crew standards: gloves, shoe covers, home protection, neatly labelled boxes.'),
    nav: 'how',
  },
  faq: {
    title: l('Вопросы и ответы', 'Pytania i odpowiedzi', 'Питання й відповіді', 'Questions and answers'),
    seo: l('Переезд в Варшаве — вопросы и ответы', 'Przeprowadzka w Warszawie — pytania i odpowiedzi', 'Переїзд у Варшаві — питання й відповіді', 'Moving in Warsaw — questions and answers'),
    description: l('Ответы на частые вопросы о переезде с MELBUS.', 'Odpowiedzi na najczęstsze pytania o przeprowadzkę z MELBUS.', 'Відповіді на часті питання про переїзд із MELBUS.', 'Answers to common questions about moving with MELBUS.'),
  },
  contact: {
    title: l('Контакты', 'Kontakt', 'Контакти', 'Contact'),
    seo: l('Контакты — переезды в Варшаве, 7 дней в неделю', 'Kontakt — przeprowadzki Warszawa, 7 dni w tygodniu', 'Контакти — переїзди у Варшаві, 7 днів на тиждень', 'Contact — moving in Warsaw, 7 days a week'),
    description: l('Закажите переезд по Варшаве и в радиусе 100 км: расчёт онлайн за пару минут, работаем 7 дней в неделю. MELBUS Edhar Lekh, NIP 1133069416.', 'Zamów przeprowadzkę w Warszawie i okolicach do 100 km: wycena online w kilka minut, pracujemy 7 dni w tygodniu. MELBUS Edhar Lekh, NIP 1133069416.', 'Замовте переїзд у Варшаві та в радіусі 100 км: розрахунок онлайн за кілька хвилин, працюємо 7 днів на тиждень. MELBUS Edhar Lekh, NIP 1133069416.', 'Book a move in Warsaw or within 100 km: an online quote in a few minutes, 7 days a week. MELBUS Edhar Lekh, NIP 1133069416.'),
    nav: 'contact',
  },
  terms: {
    title: l('Регламент', 'Regulamin', 'Регламент', 'Terms of service'),
    description: l('Регламент оказания услуг MELBUS.', 'Regulamin świadczenia usług MELBUS.', 'Регламент надання послуг MELBUS.', 'MELBUS terms of service.'),
  },
  privacy: {
    title: l('Политика конфиденциальности', 'Polityka prywatności', 'Політика конфіденційності', 'Privacy policy'),
    description: l('Как MELBUS обрабатывает персональные данные.', 'Jak MELBUS przetwarza dane osobowe.', 'Як MELBUS обробляє персональні дані.', 'How MELBUS processes personal data.'),
  },
  cookies: {
    title: l('Cookies', 'Cookies', 'Cookies', 'Cookies'),
    description: l('Политика cookies MELBUS.', 'Polityka cookies MELBUS.', 'Політика cookies MELBUS.', 'MELBUS cookie policy.'),
  },
  complaints: {
    title: l('Рекламации', 'Reklamacje', 'Рекламації', 'Complaints'),
    description: l('Как подать рекламацию в MELBUS.', 'Jak złożyć reklamację w MELBUS.', 'Як подати рекламацію в MELBUS.', 'How to file a complaint with MELBUS.'),
  },
};
meta.lux = meta.home;

export const pages: Record<string, LPage> = {
  // 18.11.2026: «Гарантия цены» и «О нас» влиты в «Как мы работаем» (меньше страниц); старые адреса → 301 (public/_redirects)

  how: {
    eyebrow: l('Как мы работаем', 'Jak pracujemy', 'Як ми працюємо', 'How we work'),
    title: l('Переезд<br>шаг за шагом', 'Przeprowadzka<br>krok po kroku', 'Переїзд<br>крок за кроком', 'Your move,<br>step by step'),
    lead: l('Шесть шагов переезда, фиксированная цена и наши гарантии.', 'Sześć kroków przeprowadzki, stała cena i nasze gwarancje.', 'Шість кроків переїзду, фіксована ціна й наші гарантії.', 'The six steps of a move, the fixed price and our guarantees.'),
    // 05.12.2026: вместо мутного фильма (отзыв дизайнера) — чёткое видео с бусом с первого экрана главной
    media: { video: '/video/hero.mp4', poster: '/img/hero/hero.webp',
      alt: l('Белый бус MELBUS у дома в Варшаве: грузчик ставит белые коробки в кузов', 'Biały bus MELBUS przed domem w Warszawie: pracownik wkłada białe kartony do auta', 'Білий бус MELBUS біля будинку у Варшаві: вантажник ставить білі коробки в кузов', 'A white MELBUS van outside a Warsaw building: a mover loads white boxes'),
      caption: l('Бус и бригада MELBUS — каждый переезд по одним правилам.', 'Bus i ekipa MELBUS — każda przeprowadzka według tych samych zasad.', 'Бус і бригада MELBUS — кожен переїзд за тими самими правилами.', 'A MELBUS van and crew — every move follows the same rules.') },
    blocks: [
      { type: 'list', icons: ['phone', 'tag', 'calendar', 'box', 'pin', 'keys'], eyebrow: l('Шаги', 'Kroki', 'Кроки', 'Steps'), title: l('Как проходит<br>переезд', 'Jak wygląda<br>przeprowadzka', 'Як проходить<br>переїзд', 'How the move<br>works'), items: [
        [l('Видео или список', 'Wideo lub lista', 'Відео або список', 'Video or list'), l('Снимаете квартиру на телефон или отмечаете вещи в форме.', 'Nagrywasz mieszkanie telefonem albo zaznaczasz rzeczy w formularzu.', 'Знімаєте квартиру на телефон або позначаєте речі у формі.', 'You film your flat or tick off your things in the form.')],
        [l('Цена', 'Cena', 'Ціна', 'Price'), l('Форма — сразу, по видео — в течение 2 часов днём.', 'Formularz — od razu, z wideo — w ciągu 2 godzin w dzień.', 'Форма — одразу, за відео — протягом 2 годин удень.', 'The form shows it at once; from a video within 2 hours (daytime).')],
        [l('Бронь', 'Rezerwacja', 'Бронювання', 'Booking'), l('Задаток — BLIK или картой.', 'Zadatek BLIK-iem lub kartą.', 'Завдаток — BLIK або карткою.', 'A deposit by BLIK or card.')],
        [l('Упаковка', 'Pakowanie', 'Пакування', 'Packing'), l('Бригада пакует по комнатам.', 'Ekipa pakuje pokój po pokoju.', 'Бригада пакує по кімнатах.', 'The crew packs room by room.')],
        [l('Дорога', 'Droga', 'Дорога', 'On the road'), l('Мебель закреплена и укрыта.', 'Meble przypięte i owinięte.', 'Меблі закріплені й укриті.', 'Furniture strapped down and wrapped.')],
        [l('Новый дом', 'Nowy dom', 'Новий дім', 'New home'), l('Заносим, собираем, расставляем.', 'Wnosimy, składamy, ustawiamy.', 'Заносимо, збираємо, розставляємо.', 'We carry in, assemble and arrange.')],
      ] },
      { type: 'list', eyebrow: l('Как это работает', 'Jak to działa', 'Як це працює', 'How it works'), title: l('Как работает<br>фиксированная цена', 'Jak działa<br>stała cena', 'Як працює<br>фіксована ціна', 'How the fixed<br>price works'), items: [
        [l('Цена фиксируется по видео', 'Cenę ustalamy na podstawie wideo', 'Ціна фіксується за відео', 'The price is fixed from a video'), l('Мы видим вещи, этажи и подъезд заранее, поэтому считаем точно.', 'Rzeczy, piętra i klatkę schodową widzimy z góry, więc liczymy dokładnie.', 'Ми бачимо речі, поверхи й під’їзд заздалегідь, тому рахуємо точно.', 'We see the items, floors and stairwell in advance, so we price accurately.')],
        [l('Работа затянулась — не ваша проблема', 'Trwa dłużej? To nie Twój problem', 'Робота затяглася — не ваша проблема', 'Taking longer isn’t your problem'), l('Пробки, тяжёлый шкаф, узкая лестница, которую вы показали на видео, — всё это уже в цене.', 'Korki, ciężka szafa, wąskie schody widoczne na wideo — to wszystko jest już w cenie.', 'Затори, важка шафа, вузькі сходи, які ви показали на відео, — усе це вже в ціні.', 'Traffic, a heavy wardrobe, narrow stairs you showed us on video — it’s all already in the price.')],
        [l('Изменения — только с вашего согласия', 'Zmiany — tylko za Twoją zgodą', 'Зміни — лише з вашої згоди', 'Changes only with your consent'), l('Если вещей заметно больше или изменился адрес, бригадир оформляет изменение в приложении. Вы принимаете его до начала работ.', 'Jeśli rzeczy jest wyraźnie więcej albo zmienił się adres, brygadzista zgłasza zmianę w aplikacji. Akceptujesz ją przed rozpoczęciem pracy.', 'Якщо речей помітно більше або змінилася адреса, бригадир оформлює зміну в застосунку. Ви приймаєте її до початку робіт.', 'If there are noticeably more items or the address changes, the crew leader logs the change in the app. You accept it before work begins.')],
        [l('Мелочи бесплатно', 'Drobiazgi gratis', 'Дрібниці безкоштовно', 'Small extras are free'), l('До 5 коробок или один небольшой предмет сверх списка — без доплаты.', 'Do 5 kartonów albo jeden mały przedmiot spoza listy — bez dopłaty.', 'До 5 коробок або один невеликий предмет поза списком — без доплати.', 'Up to 5 boxes or one small item not on the list — at no extra cost.')],
      ] },
      { type: 'cards', eyebrow: l('Дополнительно', 'Dodatkowo', 'Додатково', 'Plus'), title: l('Наши гарантии', 'Nasze gwarancje', 'Наші гарантії', 'Our guarantees'), items: [
        [l('Пунктуальность', 'Punktualność', 'Пунктуальність', 'Punctuality'), l('Окно прибытия — 30 минут. Опоздаем по своей вине — скидка 100 zł за каждые 30 минут опоздания.', 'Okno przyjazdu — 30 minut. Jeśli spóźnimy się z naszej winy, dostaniesz 100 zł rabatu za każde 30 minut spóźnienia.', 'Вікно прибуття — 30 хвилин. Запізнимося з нашої вини — знижка 100 zł за кожні 30 хвилин запізнення.', 'A 30-minute arrival window. If we’re late through our own fault, you get 100 zł off for every 30 minutes of delay.')],
        [l('Сохранность', 'Bezpieczeństwo mienia', 'Схоронність', 'Careful handling'), l('Защищаем дом и мебель. Повреждения — по процедуре рекламации.', 'Chronimy dom i meble. Uszkodzenia — zgodnie z procedurą reklamacyjną.', 'Захищаємо дім і меблі. Пошкодження — за процедурою рекламації.', 'We protect your home and furniture. Any damage is handled under the complaints procedure.')],
        [l('Фактура', 'Faktura', 'Фактура', 'Invoice'), l('Всегда выставляем фактуру VAT.', 'Zawsze wystawiamy fakturę VAT.', 'Завжди виставляємо фактуру VAT.', 'We always issue a VAT invoice.')],
      ] },
      // 05.12.2026 (владелец): блок «Стандарты бригады — Что вы увидите в своём доме» убран — то же есть на главной в «Аккуратности»
      // 05.12.2026 (владелец): блок «Почему мы — дисциплина курьерской службы» убран — «курьерские службы — не плюс»
    ],
  },


  faq: {
    eyebrow: l('Вопросы', 'Pytania', 'Питання', 'Questions'),
    title: l('Частые<br>вопросы', 'Najczęstsze<br>pytania', 'Часті<br>питання', 'Frequently asked<br>questions'),
  },

  contact: {
    eyebrow: l('Контакты', 'Kontakt', 'Контакти', 'Contact'),
    title: l('Свяжитесь<br>с нами', 'Skontaktuj się<br>z nami', 'Зв’яжіться<br>з нами', 'Get<br>in touch'),
    lead: l('Работаем 7 дней в неделю. Варшава и 100 км вокруг.', 'Pracujemy 7 dni w tygodniu. Warszawa i okolice do 100 km.', 'Працюємо 7 днів на тиждень. Варшава і 100 км довкола.', 'We work 7 days a week, within 100 km of Warsaw.'),
  },
};

export const misc = {
  faqTitle: l('Частые вопросы', 'Najczęstsze pytania', 'Часті питання', 'Frequently asked questions'),
  contactTitle: l('Как связаться', 'Jak się skontaktować', 'Як зв’язатися', 'How to reach us'),
  phone: l('Телефон', 'Telefon', 'Телефон', 'Phone'),
  contactFormT: l('Заявка на сайте', 'Zgłoszenie na stronie', 'Заявка на сайті', 'Request on the website'),
  contactFormV: l('Оставьте заявку в форме расчёта — мы перезвоним.', 'Zostaw zgłoszenie w formularzu wyceny — oddzwonimy.', 'Залиште заявку у формі розрахунку — ми передзвонимо.', 'Leave a request in the price form and we will call you back.'),
  contactFirm: l('Фирма', 'Firma', 'Фірма', 'Company'),
  email: l('Email', 'E-mail', 'Email', 'Email'),
  docs: l('Документы', 'Dokumenty', 'Документи', 'Documents'),
  legalLead: l('Документ готовим вместе с юристом. Скоро здесь появится полный текст.', 'Dokument przygotowujemy wspólnie z prawnikiem. Wkrótce pojawi się tu pełna treść.', 'Документ готуємо разом із юристом. Незабаром тут з’явиться повний текст.', 'We are preparing this document with a lawyer. The full text will appear here soon.'),
};
