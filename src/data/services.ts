/**
 * Услуги — каждая фраза сразу на 4 языках (ru, pl, uk, en). Меняем текст — меняем на всех языках.
 * id — постоянный ключ (адреса страниц строятся из slug на нужном языке).
 * media — готовый ролик для первого экрана страницы услуги (public/video).
 */
import type { L } from '../i18n/text';
import { HOURLY, KM_FREE, KM_RATE, ZONE_KM } from './move';
import type { Locale } from '../i18n/routes';

export interface Service {
  id: string;
  slug: L;
  group: 'move' | 'extra';
  /** 3D-иконка: public/img/icons/<icon>.webp (tools/icons/cut-icons.py) */
  icon: string;
  title: L;
  /** заголовок вкладки и поиска Google: услуга + город */
  seo: L;
  short: L;
  lead: L;
  includes: L[];
  media: { video: string; poster: string };
  /** картинка карточки на странице «Услуги» */
  img: string;
  /** свои вопросы и ответы на странице услуги (и в разметке FAQPage для Google) */
  faq?: [L, L][];
  /** куда ведёт кнопка «Рассчитать»: добавка к адресу формы, напр. '?lvl=1' */
  formQuery?: string;
}

const V = {
  film: { video: '/video/hero.mp4', poster: '/img/hero/hero.webp' },   // 05.12.2026: вместо фильма — чёткое видео с бусом
  pack: { video: '/video/pack.mp4', poster: '/img/site/pack.webp' },
  van: { video: '/video/van.mp4', poster: '/img/site/van-side.webp' },
  gloves: { video: '/video/gloves.mp4', poster: '/img/site/gloves.webp' },
  tape: { video: '/video/tape.mp4', poster: '/img/site/tape.webp' },
  load: { video: '/video/load.mp4', poster: '/img/site/load.webp' },   // 05.12.2026: бус у дома, грузчики с коробками (вместо «квартиры в коробке» из фильма)
};

/**
 * 18.11.2026: 5 услуг вместо 12 (решение владельца: «много лишних страниц, людей сбивают с толку»).
 * Пианино и сейфы — внутри «Мебель и отдельные вещи», ЕС — внутри «По Польше и ЕС»; упаковка, коробки, сборка,
 * вывоз и уборка — допы в форме «Цены и расчёт». Старые адреса ведут на новые (public/_redirects).
 * img — картинка карточки (визуализация ИИ, подпись «Визуализация» на странице услуг).
 */
export const services: Service[] = [
  {
    id: 'pereezd-kvartiry', group: 'move', icon: 'block', media: V.film, img: '/img/services/kvartira.webp',
    slug: { ru: 'pereezd-kvartiry', pl: 'przeprowadzka-mieszkania', uk: 'pereyizd-kvartyry', en: 'flat-moving' },
    seo: { ru: 'Переезд квартиры в Варшаве — фиксированная цена', pl: 'Przeprowadzka mieszkania w Warszawie — stała cena', uk: 'Переїзд квартири у Варшаві — фіксована ціна', en: 'Flat moving in Warsaw — fixed price' },
    title: { ru: 'Переезд квартиры', pl: 'Przeprowadzka mieszkania', uk: 'Переїзд квартири', en: 'Flat move' },
    short: { ru: 'Студии и 2–4 комнаты', pl: 'Kawalerki i 2–4 pokoje', uk: 'Студії та 2–4 кімнати', en: 'Studios and 2–4-room flats' },
    lead: { ru: 'Снимите квартиру на видео — в течение 2 часов пришлём цену, которая не изменится. Упакуем, перевезём, соберём мебель и расставим всё по местам.', pl: 'Nagraj mieszkanie telefonem — w ciągu 2 godzin wyślemy cenę, która się nie zmieni. Spakujemy, przewieziemy, skręcimy meble i ustawimy wszystko na swoje miejsca.', uk: 'Зніміть квартиру на відео — протягом 2 годин надішлемо ціну, яка не зміниться. Запакуємо, перевеземо, зберемо меблі й розставимо все по місцях.', en: 'Film your flat — within 2 hours we’ll send a price that won’t change. We pack, move, reassemble the furniture and put everything in its place.' },
    includes: [
      { ru: 'Защита пола, дверей и углов', pl: 'Ochrona podłóg, drzwi i narożników', uk: 'Захист підлоги, дверей і кутів', en: 'Floors, doors and corners protected' },
      { ru: 'Плёнка, одеяла и ремни для мебели', pl: 'Folia, koce i pasy do mebli', uk: 'Плівка, ковдри й ремені для меблів', en: 'Stretch wrap, blankets and straps for furniture' },
      { ru: 'Белые коробки с наклейками комнат', pl: 'Białe kartony z naklejkami pokoi', uk: 'Білі коробки з наліпками кімнат', en: 'White boxes with room labels' },
      { ru: 'Сборка и расстановка по комнатам', pl: 'Montaż i rozstawienie po pokojach', uk: 'Збирання й розстановка по кімнатах', en: 'Assembly and everything placed room by room' },
    ],
  },
  {
    id: 'pereezd-doma', group: 'move', icon: 'house', media: V.load, img: '/img/services/dom.webp',
    slug: { ru: 'pereezd-doma', pl: 'przeprowadzka-domu', uk: 'pereyizd-budynku', en: 'house-moving' },
    seo: { ru: 'Переезд дома в Варшаве и пригороде', pl: 'Przeprowadzka domu w Warszawie i okolicach', uk: 'Переїзд будинку у Варшаві та передмісті', en: 'House moving in Warsaw and nearby' },
    title: { ru: 'Переезд дома', pl: 'Przeprowadzka domu', uk: 'Переїзд будинку', en: 'House move' },
    short: { ru: 'С гаражом, подвалом и садом', pl: 'Z garażem, piwnicą i ogrodem', uk: 'З гаражем, підвалом і садом', en: 'Garage, cellar and garden included' },
    lead: { ru: 'Пройдитесь по дому с телефоном — гараж, подвал и чердак тоже покажите. Цену пришлём в течение 2 часов, и она не изменится. Если вещей много, приедут сразу несколько бусов.', pl: 'Przejdź się po domu z telefonem — pokaż też garaż, piwnicę i strych. Cenę wyślemy w ciągu 2 godzin i się nie zmieni. Gdy rzeczy jest dużo, przyjedzie od razu kilka busów.', uk: 'Пройдіться будинком із телефоном — гараж, підвал і горище теж покажіть. Ціну надішлемо протягом 2 годин, і вона не зміниться. Якщо речей багато, приїдуть одразу кілька бусів.', en: 'Walk through the house with your phone and show us the garage, cellar and attic too. We’ll send a price within 2 hours, and it won’t change. If there’s a lot to move, several vans come at once.' },
    includes: [
      { ru: 'Несколько бусов в один день', pl: 'Kilka busów jednego dnia', uk: 'Кілька бусів в один день', en: 'Several vans on the same day' },
      { ru: 'Садовая мебель, велосипеды, инструмент', pl: 'Meble ogrodowe, rowery, narzędzia', uk: 'Садові меблі, велосипеди, інструмент', en: 'Garden furniture, bikes and tools' },
      { ru: 'Упаковка и разборка мебели', pl: 'Pakowanie i demontaż mebli', uk: 'Пакування та розбирання меблів', en: 'Packing and furniture disassembly' },
      { ru: 'Сборка и расстановка на новом месте', pl: 'Montaż i rozstawienie w nowym miejscu', uk: 'Збирання й розстановка на новому місці', en: 'Assembly and setup at the new place' },
    ],
  },
  {
    id: 'pereezd-ofisa', group: 'move', icon: 'desk', media: V.van, img: '/img/services/ofis.webp',
    slug: { ru: 'pereezd-ofisa', pl: 'przeprowadzka-biura', uk: 'pereyizd-ofisu', en: 'office-moving' },
    seo: { ru: 'Переезд офиса и фирмы в Варшаве', pl: 'Przeprowadzka biura i firmy w Warszawie', uk: 'Переїзд офісу й фірми у Варшаві', en: 'Office and company moves in Warsaw' },
    title: { ru: 'Переезд офиса', pl: 'Przeprowadzka biura', uk: 'Переїзд офісу', en: 'Office move' },
    short: { ru: 'Ночью и в выходные', pl: 'W nocy i w weekendy', uk: 'Уночі та у вихідні', en: 'Nights and weekends' },
    lead: { ru: 'Снимите рабочие места, шкафы и технику — цену пришлём в течение 2 часов. Переедем ночью или в выходные, чтобы утром все работали на новом месте.', pl: 'Nagraj stanowiska pracy, szafy i sprzęt — cenę wyślemy w ciągu 2 godzin. Przeprowadzimy się w nocy lub w weekend, żeby rano wszyscy pracowali już w nowym miejscu.', uk: 'Зніміть робочі місця, шафи й техніку — ціну надішлемо протягом 2 годин. Переїдемо вночі або у вихідні, щоб уранці всі працювали на новому місці.', en: 'Film the desks, cabinets and equipment — we’ll send a price within 2 hours. We move at night or over the weekend, so everyone is working at the new place by morning.' },
    includes: [
      { ru: 'План расстановки по номерам мест', pl: 'Plan rozstawienia według numerów stanowisk', uk: 'План розстановки за номерами місць', en: 'A layout plan by desk number' },
      { ru: 'Упаковка техники и документов', pl: 'Pakowanie sprzętu i dokumentów', uk: 'Пакування техніки й документів', en: 'Equipment and documents packed' },
      { ru: 'Разборка и сборка столов и шкафов', pl: 'Demontaż i montaż biurek i szaf', uk: 'Розбирання та збирання столів і шаф', en: 'Desks and cabinets taken apart and reassembled' },
      { ru: 'Фактура VAT на фирму', pl: 'Faktura VAT na firmę', uk: 'Фактура VAT на фірму', en: 'VAT invoice for your company' },
    ],
  },
  {
    id: 'perevozka-mebeli', group: 'move', icon: 'sofa', media: V.gloves, img: '/img/services/mebel.webp',
    slug: { ru: 'perevozka-mebeli', pl: 'transport-mebli', uk: 'perevezennya-mebliv', en: 'furniture-transport' },
    seo: { ru: 'Перевозка мебели в Варшаве с заносом', pl: 'Transport mebli w Warszawie z wniesieniem', uk: 'Перевезення меблів у Варшаві із занесенням', en: 'Furniture transport in Warsaw, carried in' },
    title: { ru: 'Мебель и отдельные вещи', pl: 'Meble i pojedyncze rzeczy', uk: 'Меблі та окремі речі', en: 'Furniture and single items' },
    short: { ru: 'Диван с OLX, шкаф, пианино', pl: 'Sofa z OLX, szafa, pianino', uk: 'Диван з OLX, шафа, піаніно', en: 'A sofa from OLX, a wardrobe, a piano' },
    lead: { ru: 'Один диван, шкаф или пианино: заберём из магазина, у продавца с OLX или из старой квартиры и занесём в нужную комнату.', pl: 'Jedna sofa, szafa czy pianino: odbierzemy ze sklepu, od sprzedawcy z OLX albo ze starego mieszkania i wniesiemy do właściwego pokoju.', uk: 'Один диван, шафа чи піаніно: заберемо з магазину, у продавця з OLX або зі старої квартири й занесемо до потрібної кімнати.', en: 'One sofa, a wardrobe or a piano: we collect it from the shop, an OLX seller or your old flat and carry it into the right room.' },
    includes: [
      { ru: 'Подъём на любой этаж', pl: 'Wniesienie na każde piętro', uk: 'Підйом на будь-який поверх', en: 'Carried up to any floor' },
      { ru: 'Плёнка и одеяла для мебели', pl: 'Folia i koce na meble', uk: 'Плівка й ковдри для меблів', en: 'Stretch wrap and blankets for furniture' },
      { ru: 'Пианино и сейфы — ремни, тележки, бригада из 3–4 человек', pl: 'Pianina i sejfy — pasy, wózki, ekipa 3–4 osób', uk: 'Піаніно й сейфи — ремені, візки, бригада з 3–4 осіб', en: 'Pianos and safes: straps, dollies and a crew of 3–4' },
      { ru: 'Сборка на месте, если нужно', pl: 'Montaż na miejscu, jeśli trzeba', uk: 'Збирання на місці, якщо потрібно', en: 'Assembly on site if needed' },
    ],
  },
  {
    // 26.12.2026: отдельная страница под частый запрос «taxi bagażowe Warszawa» (владелец: «делай»). По-русски — «Бус с водителем».
    id: 'bus-s-voditelem', group: 'move', icon: 'wheel', media: V.van, img: '/img/services/bus.webp',
    slug: { ru: 'bus-s-voditelem', pl: 'taxi-bagazowe-bus-z-kierowca', uk: 'bus-z-vodiyem', en: 'van-with-driver' },
    seo: { ru: 'Бус с водителем в Варшаве — оплата по часам', pl: 'Taxi bagażowe Warszawa — bus z kierowcą na godziny', uk: 'Бус із водієм у Варшаві — вантажне таксі погодинно', en: 'Van with a driver in Warsaw — hourly hire' },
    title: { ru: 'Бус с водителем', pl: 'Bus z kierowcą', uk: 'Бус із водієм', en: 'Van with a driver' },
    short: { ru: 'Грузите сами, платите по часам', pl: 'Ładujesz sam, płacisz za godziny', uk: 'Вантажите самі, платите погодинно', en: 'You load, you pay by the hour' },
    lead: {
      ru: 'Большой бус с водителем: вы грузите сами, мы везём. Оплата по часам, минимум два часа. Удобно для покупки с OLX, перевозки нескольких вещей или небольшого переезда своими силами.',
      pl: 'Duży bus z kierowcą, czyli taxi bagażowe: ładujesz sam, my wieziemy. Płacisz za godziny, minimum dwie. Dobre na zakup z OLX, przewóz kilku rzeczy albo małą przeprowadzkę własnymi siłami.',
      uk: 'Великий бус із водієм, тобто вантажне таксі: вантажите самі, ми веземо. Оплата погодинна, мінімум дві години. Зручно для покупки з OLX, перевезення кількох речей або невеликого переїзду власними силами.',
      en: 'A large van with a driver: you load, we drive. You pay by the hour, with a two-hour minimum. Handy for an OLX purchase, a few items or a small do-it-yourself move.',
    },
    includes: [
      { ru: `${HOURLY} zł в час, минимум 2 часа`, pl: `${HOURLY} zł za godzinę, minimum 2 godziny`, uk: `${HOURLY} zł за годину, мінімум 2 години`, en: `${HOURLY} zł per hour, 2-hour minimum` },
      { ru: 'Бус на 13 м³: диван, шкаф, холодильник и коробки за один рейс', pl: 'Bus 13 m³: sofa, szafa, lodówka i kartony w jednym kursie', uk: 'Бус на 13 м³: диван, шафа, холодильник і коробки за один рейс', en: 'A 13 m³ van: a sofa, a wardrobe, a fridge and boxes in one trip' },
      { ru: 'Ремни и одеяла, чтобы закрепить мебель в бусе', pl: 'Pasy i koce do zabezpieczenia mebli w busie', uk: 'Ремені й ковдри, щоб закріпити меблі в бусі', en: 'Straps and blankets to secure furniture in the van' },
      { ru: 'Нужны грузчики — выберите пакет «Перевозка» с фиксированной ценой', pl: 'Potrzebujesz ekipy — wybierz pakiet „Transport” ze stałą ceną', uk: 'Потрібні вантажники — оберіть пакет «Перевезення» з фіксованою ціною', en: 'Need movers? Choose the Transport package at a fixed price' },
    ],
    formQuery: '?lvl=1',
    faq: [
      [{ ru: 'Сколько стоит бус с водителем в Варшаве?', pl: 'Ile kosztuje taxi bagażowe w Warszawie?', uk: 'Скільки коштує бус із водієм у Варшаві?', en: 'How much is a van with a driver in Warsaw?' },
       { ru: `${HOURLY} zł в час с VAT, минимум 2 часа, то есть от ${HOURLY * 2} zł. Первые ${KM_FREE} км между адресами входят в цену, дальше — ${KM_RATE.toFixed(2).replace('.', ',')} zł за километр.`,
         pl: `${HOURLY} zł za godzinę z VAT, minimum 2 godziny, czyli od ${HOURLY * 2} zł. Pierwsze ${KM_FREE} km między adresami jest w cenie, dalej ${KM_RATE.toFixed(2).replace('.', ',')} zł za kilometr.`,
         uk: `${HOURLY} zł за годину з VAT, мінімум 2 години, тобто від ${HOURLY * 2} zł. Перші ${KM_FREE} км між адресами входять у ціну, далі — ${KM_RATE.toFixed(2).replace('.', ',')} zł за кілометр.`,
         en: `${HOURLY} zł per hour including VAT, with a 2-hour minimum, so from ${HOURLY * 2} zł. The first ${KM_FREE} km between addresses are included, then it is ${KM_RATE.toFixed(2)} zł per kilometre.` }],
      [{ ru: 'Водитель помогает грузить?', pl: 'Czy kierowca pomaga w załadunku?', uk: 'Водій допомагає вантажити?', en: 'Does the driver help with loading?' },
       { ru: 'В этом пакете грузите вы. Водитель ведёт бус и закрепляет вещи ремнями. Если нужна бригада, выберите пакет «Перевозка»: цена будет фиксированной.',
         pl: 'W tym pakiecie ładujesz samodzielnie. Kierowca prowadzi busa i zabezpiecza rzeczy pasami. Jeśli potrzebujesz ekipy, wybierz pakiet „Transport” — cena będzie stała.',
         uk: 'У цьому пакеті вантажите ви. Водій веде бус і закріплює речі ременями. Якщо потрібна бригада, оберіть пакет «Перевезення»: ціна буде фіксованою.',
         en: 'With this package you do the loading. The driver drives the van and secures your things with straps. If you need a crew, choose the Transport package: the price will be fixed.' }],
      [{ ru: 'Что поместится в бус?', pl: 'Co zmieści się w busie?', uk: 'Що поміститься в бус?', en: 'What fits in the van?' },
       { ru: 'Кузов — 13 м³. Это диван, шкаф, холодильник, стиральная машина и около 20 коробок за один рейс или вещи из небольшой студии.',
         pl: 'Przestrzeń ładunkowa ma 13 m³. To sofa, szafa, lodówka, pralka i około 20 kartonów w jednym kursie albo rzeczy z małej kawalerki.',
         uk: 'Кузов — 13 м³. Це диван, шафа, холодильник, пральна машина й близько 20 коробок за один рейс або речі з невеликої студії.',
         en: 'The load space is 13 m³. That is a sofa, a wardrobe, a fridge, a washing machine and about 20 boxes in one trip, or the contents of a small studio.' }],
      [{ ru: 'Где вы работаете и как оплатить?', pl: 'Gdzie działacie i jak zapłacić?', uk: 'Де ви працюєте і як оплатити?', en: 'Where do you work and how do I pay?' },
       { ru: `Варшава и до ${ZONE_KM} км вокруг, 7 дней в неделю. Оплата после перевозки: BLIK, карта или наличные. Выставляем фактуру VAT.`,
         pl: `Warszawa i okolice do ${ZONE_KM} km, 7 dni w tygodniu. Płatność po przewozie: BLIK, karta lub gotówka. Wystawiamy fakturę VAT.`,
         uk: `Варшава й до ${ZONE_KM} км довкола, 7 днів на тиждень. Оплата після перевезення: BLIK, картка або готівка. Виставляємо фактуру VAT.`,
         en: `Warsaw and up to ${ZONE_KM} km around it, 7 days a week. You pay after the job by BLIK, card or cash. We issue a VAT invoice.` }],
    ],
  },
  {
    id: 'mezhdugorodnie', group: 'move', icon: 'road', media: V.van, img: '/img/services/mezhgorod.webp',
    slug: { ru: 'mezhdugorodnie', pl: 'przeprowadzki-miedzymiastowe', uk: 'mizhmiski-pereyizdy', en: 'long-distance-moves' },
    seo: { ru: 'Междугородние переезды из Варшавы по Польше', pl: 'Przeprowadzki międzymiastowe z Warszawy po Polsce', uk: 'Міжміські переїзди з Варшави по Польщі', en: 'Long-distance moves from Warsaw across Poland' },
    title: { ru: 'По Польше и в страны ЕС', pl: 'Po Polsce i do krajów UE', uk: 'Польщею та до країн ЄС', en: 'Across Poland and the EU' },
    short: { ru: 'Краков, Гданьск, Берлин', pl: 'Kraków, Gdańsk, Berlin', uk: 'Краків, Гданськ, Берлін', en: 'Kraków, Gdańsk, Berlin' },
    lead: { ru: 'Из Варшавы в Краков, Гданьск или Берлин — один бус и одна бригада от двери до двери. Без перегрузок и чужих грузов по пути.', pl: 'Z Warszawy do Krakowa, Gdańska czy Berlina — jeden bus i jedna ekipa od drzwi do drzwi. Bez przeładunków i doładunków po drodze.', uk: 'З Варшави до Кракова, Гданська чи Берліна — один бус і одна бригада від дверей до дверей. Без перевантажень і чужих вантажів у дорозі.', en: 'From Warsaw to Kraków, Gdańsk or Berlin: one van and one crew, door to door. No reloading and no other cargo on the way.' },
    includes: [
      { ru: 'Отдельный бус только для ваших вещей', pl: 'Osobny bus tylko na Twoje rzeczy', uk: 'Окремий бус лише для ваших речей', en: 'A van just for your belongings' },
      { ru: 'Цена с дорогой — известна заранее', pl: 'Cena z dojazdem — znana z góry', uk: 'Ціна з дорогою — відома заздалегідь', en: 'The price includes the road and is known in advance' },
      { ru: 'Доставка в оговорённый день', pl: 'Dostawa w ustalonym dniu', uk: 'Доставка в узгоджений день', en: 'Delivery on the agreed day' },
      { ru: 'Разгрузка и сборка на месте', pl: 'Rozładunek i montaż na miejscu', uk: 'Розвантаження та збирання на місці', en: 'Unloading and assembly on site' },
    ],
  },
];

export const serviceById = (id: string) => services.find((s) => s.id === id);
export const serviceSlug = (id: string, locale: Locale) => serviceById(id)?.slug[locale] ?? id;

// подписи раздела услуг
export const servicesText = {
  groups: { move: { ru: 'Переезды', pl: 'Przeprowadzki', uk: 'Переїзди', en: 'Moves' }, extra: { ru: 'Дополнительные услуги', pl: 'Usługi dodatkowe', uk: 'Додаткові послуги', en: 'Extra services' } },
  eyebrow: { ru: 'Услуги', pl: 'Usługi', uk: 'Послуги', en: 'Services' },
  title: { ru: 'Наши<br>услуги', pl: 'Nasze<br>usługi', uk: 'Наші<br>послуги', en: 'Our<br>services' },
  lead: { ru: 'От одной коробки до офиса на три этажа. Каждая услуга — с фиксированной ценой и бригадой MELBUS.', pl: 'Od jednego kartonu po biuro na trzech piętrach. Każda usługa ze stałą ceną i ekipą MELBUS.', uk: 'Від однієї коробки до офісу на три поверхи. Кожна послуга — з фіксованою ціною та бригадою MELBUS.', en: 'From a single box to a three-floor office. Every service comes with a fixed price and a MELBUS crew.' },
  one: { ru: 'Услуга', pl: 'Usługa', uk: 'Послуга', en: 'Service' },
  incEyebrow: { ru: 'Что входит', pl: 'Co obejmuje', uk: 'Що входить', en: 'What’s included' },
  incTitle: { ru: 'Включено<br>в фиксированную цену', pl: 'Wliczone<br>w stałą cenę', uk: 'Включено<br>у фіксовану ціну', en: 'Included<br>in the fixed price' },
  more: { ru: 'Ещё услуги', pl: 'Inne usługi', uk: 'Інші послуги', en: 'More services' },
} satisfies Record<string, L | Record<string, L>>;
