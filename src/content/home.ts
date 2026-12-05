/**
 * ГЛАВНАЯ — все тексты, каждая фраза сразу на 4 языках (ru, pl, uk, en).
 * Меняем фразу — меняем её на всех языках. Тип L требует все 4 языка.
 *
 * 05.12.2026 — переделано по отзыву веб-дизайнера (docs/feedback/2026-12-05_designer.md): с первого экрана ясно,
 * что мы делаем и где; одно место про цены (виды переездов с ценой «от»); простые конкретные фразы без «повествования»;
 * убраны «Вся квартира в одной коробке», «Ни этаж, ни тяжёлый шкаф…», «Переезд, который не дорожает», «Ваш новый адрес ждёт».
 * Оплата (решение владельца 05.12): по часам — только «Грузотакси» (грузит клиент); когда работает бригада — только фиксированная цена.
 */
import type { L } from '../i18n/text';

const l = (ru: string, pl: string, uk: string, en: string): L => ({ ru, pl, uk, en });

export const home = {
  /** 1. Первый экран: заголовок «что и где» + главные плюсы, фон — видео с бусом по кругу */
  hero: {
    // 05.12.2026: «Варшава» на первом экране (дизайнер: сразу сказать, где работаем; для поиска — польское «Warszawa»)
    kicker: l('Варшава и 100 км вокруг', 'Warszawa i okolice do 100 km', 'Варшава і 100 км довкола', 'Warsaw and up to 100 km around'),
    // 05.12.2026 (владелец): без географии в заголовке — правило маршрута проверяет форма (routeOk в move.ts)
    h1: l('Переезд с бригадой — или просто бус с водителем', 'Przeprowadzka z ekipą — albo sam bus z kierowcą', 'Переїзд із бригадою — або просто бус із водієм', 'A move with a crew — or just a van with a driver'),
    lead: l('Отметьте вещи в форме за пару минут или пришлите видео — цена будет фиксированной.', 'Zaznacz rzeczy w formularzu w kilka minut albo wyślij wideo — cena będzie stała.', 'Позначте речі у формі за кілька хвилин або надішліть відео — ціна буде фіксованою.', 'Tick off your things in the form in a couple of minutes or send a video — the price will be fixed.'),
    // 05.12.2026: без повторов «фиксированная цена» (она уже в тексте выше) и без обещания приложения, которого у клиента ещё нет
    usp: [
      l('Цена не изменится в день переезда', 'Cena nie zmieni się w dniu przeprowadzki', 'Ціна не зміниться в день переїзду', 'The price won’t change on moving day'),
      l('Бережём дом и вещи', 'Chronimy dom i rzeczy', 'Бережемо дім і речі', 'We protect your home and things'),
      l('Ничего не потеряется: каждая коробка подписана', 'Nic nie zginie: każdy karton jest opisany', 'Нічого не загубиться: кожна коробка підписана', 'Nothing gets lost: every box is labelled'),
      l('Фактура VAT, оплата BLIK, картой или наличными', 'Faktura VAT, płatność BLIK-iem, kartą lub gotówką', 'Фактура VAT, оплата BLIK, карткою або готівкою', 'VAT invoice; pay by BLIK, card or cash'),
    ],
    alt: l('Белый бус MELBUS у дома в Варшаве: грузчик ставит белые коробки в кузов', 'Biały bus MELBUS przed domem w Warszawie: pracownik wkłada białe kartony do auta', 'Білий бус MELBUS біля будинку у Варшаві: вантажник ставить білі коробки в кузов', 'A white MELBUS van outside a Warsaw building: a mover loads white boxes'),
  },
  /** 2. Единственный блок про цены: виды переездов с ценой «от» + что входит + грузотакси по часам */
  kinds: {
    h2: l('Что перевозим и по какой цене', 'Co przewozimy i w jakiej cenie', 'Що перевозимо і за якою ціною', 'What we move and at what price'),
    lead: l('Вы заранее знаете, сколько заплатите. Без доплат на месте.', 'Z góry wiesz, ile zapłacisz. Bez dopłat na miejscu.', 'Ви заздалегідь знаєте, скільки заплатите. Без доплат на місці.', 'You know in advance what you’ll pay. No extra fees on the day.'),
    from: l('от', 'od', 'від', 'from'),
    // 05.12.2026 (владелец: «карточки непонятные») — прайс-лист: что везём · пример · цена; строка открывает расчёт
    rows: [
      { k: 'studio', t: l('Квартира-студия', 'Kawalerka', 'Квартира-студія', 'Studio flat'), d: l('до 30 м²', 'do 30 m²', 'до 30 м²', 'up to 30 m²') },
      { k: 'two', t: l('Квартира, 2 комнаты', 'Mieszkanie, 2 pokoje', 'Квартира, 2 кімнати', 'Flat, 2 rooms'), d: l('40–55 м²', '40–55 m²', '40–55 м²', '40–55 m²') },
      { k: 'three', t: l('Квартира, 3 комнаты', 'Mieszkanie, 3 pokoje', 'Квартира, 3 кімнати', 'Flat, 3 rooms'), d: l('60–80 м²', '60–80 m²', '60–80 м²', '60–80 m²') },
      { k: 'house', t: l('Дом', 'Dom', 'Будинок', 'House'), d: l('до 150 м², с гаражом и подвалом', 'do 150 m², z garażem i piwnicą', 'до 150 м², з гаражем і підвалом', 'up to 150 m², with garage and cellar') },
      { k: 'item', t: l('Одна вещь', 'Jedna rzecz', 'Одна річ', 'A single item'), d: l('диван, шкаф, стиральная машина', 'sofa, szafa, pralka', 'диван, шафа, пральна машина', 'a sofa, wardrobe or washing machine') },
      { k: 'van', t: l('Бус с водителем', 'Bus z kierowcą', 'Бус із водієм', 'Van with a driver'), d: l('грузите сами, минимум 2 часа', 'ładujesz sam, minimum 2 godziny', 'вантажите самі, мінімум 2 години', 'you load, 2 hours minimum') },
      { k: 'office', t: l('Офис', 'Biuro', 'Офіс', 'Office'), d: l('ночью и в выходные', 'w nocy i w weekendy', 'уночі та у вихідні', 'nights and weekends') },
      { k: 'eu', t: l('По Польше и в страны ЕС', 'Po Polsce i do krajów UE', 'Польщею та до країн ЄС', 'Across Poland and the EU'), d: l('Краков, Гданьск, Берлин', 'Kraków, Gdańsk, Berlin', 'Краків, Гданськ, Берлін', 'Kraków, Gdańsk, Berlin') },
    ],
    perHour: l('{n} zł/час', '{n} zł/godz.', '{n} zł/год', '{n} zł/hour'),
    byVideoShort: l('по видео', 'z wideo', 'за відео', 'from a video'),
    listNote: l('Цены — пример для пакета «Перевозка» по Варшаве: вещи уже упакованы, мы выносим, везём и заносим. Упаковку, разборку и сборку мебели можно добавить.', 'Ceny to przykład dla pakietu „Transport” w Warszawie: rzeczy są spakowane, wynosimy, wieziemy i wnosimy. Pakowanie, demontaż i montaż mebli można dodać.', 'Ціни — приклад для пакета «Перевезення» по Варшаві: речі вже спаковані, ми виносимо, веземо й заносимо. Пакування, розбирання й збирання меблів можна додати.', 'Prices are an example for the “Transport” package within Warsaw: your things are packed, we carry out, drive and carry in. Packing and furniture assembly can be added.'),
    byVideoFull: l('Цена — по видео', 'Cena — z wideo', 'Ціна — за відео', 'Priced from a video'),
    inclT: l('В фиксированную цену входит', 'W stałej cenie', 'У фіксовану ціну входить', 'The fixed price includes'),
    incl: [
      l('Бус и бригада в фирменной форме', 'Bus i ekipa w firmowych uniformach', 'Бус і бригада у фірмовій формі', 'A van and a uniformed crew'),
      l('Выносим, везём и заносим', 'Wynosimy, wieziemy i wnosimy', 'Виносимо, веземо й заносимо', 'We carry out, drive and carry in'),
      l('Плёнка и одеяла для мебели, защита пола', 'Folia i koce na meble, ochrona podłóg', 'Плівка й ковдри для меблів, захист підлоги', 'Stretch wrap and blankets for furniture, floor protection'),
      l('Этажи, лифт и дорога — уже в цене', 'Piętra, winda i dojazd — już w cenie', 'Поверхи, ліфт і дорога — уже в ціні', 'Floors, lift and travel — already in the price'),
    ],
    extras: l('Упаковку, разборку и сборку мебели можно добавить — форма сразу покажет цену.', 'Pakowanie, demontaż i montaż mebli możesz dodać — formularz od razu pokaże cenę.', 'Пакування, розбирання й збирання меблів можна додати — форма одразу покаже ціну.', 'Add packing and furniture assembly if you need them — the form shows the price straight away.'),
    hourlyT: l('Грузите сами?', 'Ładujesz sam?', 'Вантажите самі?', 'Loading it yourself?'),
    hourlyD: l('Бус с водителем — {n} zł в час, минимум 2 часа. Это единственная услуга по часам: время зависит от вас.', 'Bus z kierowcą — {n} zł za godzinę, minimum 2 godziny. To jedyna usługa rozliczana za godzinę: czas zależy od Ciebie.', 'Бус із водієм — {n} zł на годину, мінімум 2 години. Це єдина послуга з погодинною оплатою: час залежить від вас.', 'A van with a driver for {n} zł an hour, 2 hours minimum. It’s our only hourly service, because the time depends on you.'),
    hourlyLink: l('Посчитать цену по часам', 'Policz cenę za godzinę', 'Порахувати погодинну ціну', 'Price it by the hour'),
    demo: l('Цифры для примера: ставки ещё утверждаются.', 'Ceny przykładowe: stawki są jeszcze ustalane.', 'Цифри для прикладу: ставки ще затверджуються.', 'Sample figures: rates are still being finalised.'),
    next: l('Рассчитать свой переезд', 'Policz swoją przeprowadzkę', 'Розрахувати свій переїзд', 'Price your move'),
  },
  /** табло цены (демо-страница /proto/alive/) */
  price: {
    from: l('от', 'od', 'від', 'from'),
    sr: l('Ориентировочная цена: от', 'Cena orientacyjna: od', 'Орієнтовна ціна: від', 'Approximate price: from'),
    demo: l('Цифры для примера: ставки ещё утверждаются.', 'Ceny przykładowe: stawki są jeszcze ustalane.', 'Цифри для прикладу: ставки ще затверджуються.', 'Sample figures: rates are still being finalised.'),
  },
  label: {
    fixed: l('Фиксированная цена, без доплат на месте', 'Stała cena, bez dopłat na miejscu', 'Фіксована ціна, без доплат на місці', 'Fixed price, no extra fees on the day'),
    box: l('Коробка', 'Karton', 'Коробка', 'Box'),
  },
  /** 4. Шаги. Картинки — public/img/steps/<ключ>.webp (визуализация ИИ, 05.12.2026) */
  steps: {
    h2: l('Как проходит переезд', 'Jak wygląda przeprowadzka', 'Як проходить переїзд', 'How the move works'),
    lead: l('Шесть шагов — от видео на телефоне до последней собранной полки.', 'Sześć kroków — od wideo z telefonu po ostatnią złożoną półkę.', 'Шість кроків — від відео на телефоні до останньої зібраної полиці.', 'Six steps, from a phone video to the last shelf assembled.'),
    note: l('Изображения — визуализация.', 'Zdjęcia to wizualizacja.', 'Зображення — візуалізація.', 'Images are visualisations.'),
    items: [
      ['video', l('Видео или список', 'Wideo lub lista', 'Відео або список', 'Video or list'), l('Снимаете квартиру на телефон или отмечаете вещи в форме — пара минут.', 'Nagrywasz mieszkanie telefonem albo zaznaczasz rzeczy w formularzu — kilka minut.', 'Знімаєте квартиру на телефон або позначаєте речі у формі — кілька хвилин.', 'Film your flat on your phone or tick off your things in the form — a couple of minutes.')],
      ['price', l('Цена', 'Cena', 'Ціна', 'Price'), l('Форма покажет цену сразу, по видео — пришлём в течение 2 часов днём. Дальше она не меняется.', 'Formularz pokaże cenę od razu, z wideo — wyślemy ją w ciągu 2 godzin w dzień. Potem już się nie zmienia.', 'Форма покаже ціну одразу, за відео — надішлемо протягом 2 годин удень. Далі вона не змінюється.', 'The form shows the price at once; from a video we send it within 2 hours (daytime). After that it doesn’t change.')],
      ['booking', l('Бронь', 'Rezerwacja', 'Бронювання', 'Booking'), l('Вносите задаток через BLIK или картой — дата закреплена за вами.', 'Wpłacasz zadatek BLIKIEM lub kartą — termin jest Twój.', 'Вносите завдаток через BLIK або карткою — дата закріплена за вами.', 'Confirm with a deposit by BLIK or card — the date is yours.')],
      ['pack', l('Упаковка', 'Pakowanie', 'Пакування', 'Packing'), l('Пакуем по комнатам в белые коробки. Или пакуете вы — тогда дешевле.', 'Pakujemy pokój po pokoju w białe kartony. Albo pakujesz Ty — wtedy taniej.', 'Пакуємо по кімнатах у білі коробки. Або пакуєте ви — тоді дешевше.', 'We pack room by room into white boxes. Or you pack yourself, and it costs less.')],
      ['road', l('Дорога', 'Droga', 'Дорога', 'On the road'), l('Мебель закреплена ремнями и укрыта одеялами — доезжает целой.', 'Meble są przypięte pasami i owinięte kocami — dojeżdżają w całości.', 'Меблі закріплені ременями й укриті ковдрами — доїжджають цілими.', 'Furniture is strapped down and wrapped in blankets, so it arrives intact.')],
      ['home', l('Новый дом', 'Nowy dom', 'Новий дім', 'New home'), l('Заносим, собираем мебель и расставляем всё по местам.', 'Wnosimy, składamy meble i ustawiamy wszystko na swoje miejsca.', 'Заносимо, збираємо меблі й розставляємо все по місцях.', 'We carry in, assemble the furniture and put everything in place.')],
    ] as [string, L, L][],
  },
  /** 5. Аккуратность (дизайнер: «супер важный блок» — короче и заметнее) */
  std: {
    alt: l('Руки в фирменных перчатках MELBUS упаковывают бокал в бумагу и кладут в коробку', 'Ręce w firmowych rękawicach MELBUS pakują kieliszek w papier i wkładają go do kartonu', 'Руки у фірмових рукавичках MELBUS пакують келих у папір і кладуть у коробку', 'Hands in MELBUS gloves wrap a glass in paper and place it in a box'),
    h2: l('Аккуратность, которую видно', 'Staranność, którą widać', 'Акуратність, яку видно', 'Care you can see'),
    items: [
      [l('Чистота с порога', 'Czystość od progu', 'Чистота з порога', 'Clean from the doorstep'), l('Бахилы и чистые перчатки — до входа в квартиру.', 'Ochraniacze na buty i czyste rękawice — zanim wejdziemy do mieszkania.', 'Бахіли й чисті рукавички — ще до входу в квартиру.', 'Shoe covers and clean gloves before we step inside.')],
      [l('Защита дома', 'Ochrona domu', 'Захист дому', 'Protecting your home'), l('Укрываем пол, дверные косяки и углы. Уходя, убираем за собой.', 'Zabezpieczamy podłogi, futryny i narożniki. Wychodząc, sprzątamy po sobie.', 'Укриваємо підлогу, одвірки й кути. Перед тим як піти, прибираємо за собою.', 'We cover floors, door frames and corners, and tidy up before we leave.')],
      [l('Хрупкое отдельно', 'Delikatne rzeczy osobno', 'Крихке окремо', 'Fragile items packed separately'), l('Посуда в бумаге, бокалы в пузырчатой плёнке, коробки с перегородками.', 'Naczynia w papierze, kieliszki w folii bąbelkowej, kartony z przegródkami.', 'Посуд у папері, келихи в бульбашковій плівці, коробки з перегородками.', 'Dishes in paper, glasses in bubble wrap, boxes with dividers.')],
      [l('Маркировка коробок', 'Oznaczone kartony', 'Маркування коробок', 'Labelled boxes'), l('Цвет — комната, номер — коробка, QR — список вещей. Вы точно знаете, где что лежит.', 'Kolor to pokój, numer to karton, kod QR to lista rzeczy. Zawsze wiesz, gdzie co jest.', 'Колір — кімната, номер — коробка, QR — список речей. Ви точно знаєте, де що лежить.', 'A colour for the room, a number for the box, a QR code for the contents. You always know where everything is.')],
      [l('Одежда на вешалках', 'Ubrania na wieszakach', 'Одяг на вішаках', 'Clothes on hangers'), l('Гардеробные коробки со штангой: вещи приезжают немятыми.', 'Kartony garderobiane z drążkiem: ubrania przyjeżdżają niepogniecione.', 'Гардеробні коробки зі штангою: речі приїжджають нем’ятими.', 'Wardrobe boxes with a rail: clothes arrive uncreased.')],
    ] as [L, L][],
    link: l('Как мы маркируем коробки', 'Jak oznaczamy kartony', 'Як ми маркуємо коробки', 'How we label boxes'),
  },
  /** 3. Гарантия (дизайнер: «супер-блок», показать раньше) */
  guarantee: {
    h2: l('Цена из оферты —<br />окончательная.', 'Cena z oferty —<br />ostateczna.', 'Ціна з оферти —<br />остаточна.', 'The price in the offer<br />is final.'),
    cols: [
      [l('Фиксированная цена', 'Stała cena', 'Фіксована ціна', 'Fixed price'), l('Риск «не уложились по времени» — наш. Сумма из принятой оферты не меняется.', 'Ryzyko „nie zmieściliśmy się w czasie” jest nasze. Kwota z przyjętej oferty się nie zmienia.', 'Ризик «не встигли вчасно» — наш. Сума з прийнятої оферти не змінюється.', 'The risk of running over time is ours. The amount in the accepted offer doesn’t change.')],
      [l('Пунктуальность', 'Punktualność', 'Пунктуальність', 'Punctuality'), l('Окно прибытия — 30 минут. Опоздаем по своей вине — скидка 100 zł за каждые 30 минут.', 'Okno przyjazdu to 30 minut. Jeśli spóźnimy się z naszej winy — 100 zł rabatu za każde 30 minut.', 'Вікно прибуття — 30 хвилин. Запізнимося з нашої вини — знижка 100 zł за кожні 30 хвилин.', 'A 30-minute arrival window. If we’re late through our own fault, you get 100 zł off for every 30 minutes.')],
      [l('Сохранность', 'Bezpieczeństwo mienia', 'Безпека речей', 'Protection'), l('Защищаем мебель, пол и двери. Если что-то случится — рассмотрим рекламацию по нашим правилам.', 'Chronimy meble, podłogi i drzwi. Jeśli coś się stanie — rozpatrzymy reklamację zgodnie z naszym regulaminem.', 'Захищаємо меблі, підлогу й двері. Якщо щось станеться — розглянемо рекламацію за нашими правилами.', 'We protect your furniture, floors and doors. If something happens, we handle the complaint under our terms.')],
    ] as [L, L][],
    link: l('Условия гарантии', 'Warunki gwarancji', 'Умови гарантії', 'Guarantee terms'),
  },
  /** 6. Цифры (дизайнер: «20+» вместо «≈20»; ЕС — отдельной цифрой) */
  facts: [
    [l('5+', '5+', '5+', '5+'), l('лет в логистике', 'lat w logistyce', 'років у логістиці', 'years in logistics')],
    [l('20+', '20+', '20+', '20+'), l('бусов в собственном парке', 'busów we własnej flocie', 'бусів у власному парку', 'vans in our own fleet')],
    [l('7/7', '7/7', '7/7', '7/7'), l('работаем без выходных', 'pracujemy bez dni wolnych', 'працюємо без вихідних', 'no days off')],
    [l('ЕС', 'UE', 'ЄС', 'EU'), l('переезды по Польше и в страны ЕС', 'przeprowadzki po Polsce i do krajów UE', 'переїзди Польщею та до країн ЄС', 'moves across Poland and to EU countries')],
  ] as [L, L][],
  area: {
    h2: l('Варшава и 100 км вокруг', 'Warszawa i okolice do 100 km', 'Варшава і 100 км довкола', 'Within 100 km of Warsaw'),
    lead: l('Мокотув, Воля, Урсынов, Прага, Белоленка и все районы города, Пясечно, Прушков, Легионово, Марки и другие города до 100 км от Варшавы.', 'Mokotów, Wola, Ursynów, Praga, Białołęka i wszystkie dzielnice miasta, Piaseczno, Pruszków, Legionowo, Marki i inne miejscowości do 100 km od Warszawy.', 'Мокотув, Воля, Урсинів, Прага, Бялоленка й усі райони міста, Пясечно, Прушків, Легіоново, Марки та інші міста до 100 км від Варшави.', 'Mokotów, Wola, Ursynów, Praga, Białołęka and every district of the city, plus Piaseczno, Pruszków, Legionowo, Marki and other towns up to 100 km from Warsaw.'),
    euT: l('По Польше и в страны ЕС', 'Po Polsce i do krajów UE', 'Польщею та до країн ЄС', 'Across Poland and the EU'),
    euD: l('Краков, Гданьск, Берлин и дальше. Цену назовём по видео — так же, как в Варшаве.', 'Kraków, Gdańsk, Berlin i dalej. Cenę podamy na podstawie wideo — tak samo jak w Warszawie.', 'Краків, Гданськ, Берлін і далі. Ціну назвемо за відео — так само, як у Варшаві.', 'Kraków, Gdańsk, Berlin and beyond. We price it from a video, just like in Warsaw.'),
    mapAria: l('Карта: Варшава в центре, радиус 100 км, ближайшие города', 'Mapa: Warszawa w centrum, promień 100 km, najbliższe miasta', 'Мапа: Варшава в центрі, радіус 100 км, найближчі міста', 'Map: Warsaw in the centre, a 100 km radius, nearby towns'),
    km: l('100 км', '100 km', '100 км', '100 km'),
    // 05.12.2026: радиус 100 км (владелец). Внешний круг r=180 = 100 км; дальние города — по настоящим координатам, ближние — схематично у круга Варшавы
    places: [
      [200, 200, l('Варшава', 'Warszawa', 'Варшава', 'Warsaw'), true], [196, 138, l('Легионово', 'Legionowo', 'Легіоново', 'Legionowo')], [134, 214, l('Прушков', 'Pruszków', 'Прушків', 'Pruszków')],
      [206, 262, l('Пясечно', 'Piaseczno', 'Пясечно', 'Piaseczno')], [256, 246, l('Отвоцк', 'Otwock', 'Отвоцьк', 'Otwock')], [40, 137, l('Плоцк', 'Płock', 'Плоцьк', 'Płock')],
      [357, 212, l('Седльце', 'Siedlce', 'Седльце', 'Siedlce')], [217, 365, l('Радом', 'Radom', 'Радом', 'Radom')], [152, 70, l('Цеханув', 'Ciechanów', 'Цеханув', 'Ciechanów')],
    ] as [number, number, L, boolean?][],
  },
  faqH2: l('Частые вопросы', 'Najczęstsze pytania', 'Часті питання', 'Frequently asked questions'),
  /** 8. Финал */
  endTitle: l('Готовы к переезду? Узнайте цену', 'Planujesz przeprowadzkę? Sprawdź cenę', 'Готові до переїзду? Дізнайтеся ціну', 'Ready to move? Get your price'),
  finalLead: l('Отметьте вещи в форме или снимите квартиру на телефон — цена не изменится в день переезда.', 'Zaznacz rzeczy w formularzu albo nagraj mieszkanie telefonem — cena nie zmieni się w dniu przeprowadzki.', 'Позначте речі у формі або зніміть квартиру на телефон — ціна не зміниться в день переїзду.', 'Tick off your things in the form or film your flat on your phone — the price won’t change on moving day.'),
  finalAlt: l('Грузчики MELBUS в фирменной форме несут белые коробки к бусу', 'Pracownicy MELBUS w firmowych uniformach niosą białe kartony do busa', 'Вантажники MELBUS у фірмовій формі несуть білі коробки до буса', 'MELBUS movers in uniform carry white boxes to the van'),
};
