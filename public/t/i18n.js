/*
 * MELBUS — тексты кабинета клиента /t/ и страницы коробки /b/ (06.12.2026).
 * Правило проекта: каждая запись — сразу 4 языка { ru, pl, uk, en }. Меняем фразу — меняем на всех языках.
 * Подстановки: {name} {id} {pkg} {w} {t} {n} {u} {a} {b} {p} {d} {r} {title} {from} {to} {names} {c}.
 * Этап 2 (23.12.2026): связь с фирмой, задаток и оплата, «Как подготовиться», заметка бригаде, сообщения, распаковка коробок,
 *   протокол приёмки, отзыв, сообщение о проблеме, Telegram. MT.missing — ключи, которых не нашлось (для проверки).
 * Множественное число: «одна|несколько|много» (pl, ru, uk) и «one|other» (en) — MT.plural(n, key).
 * Решения вычитки: «задаток / zadatek / завдаток / deposit»; «ЕС / UE / ЄС / EU»; без обещаний страховки и возмещения.
 */
(() => {
  'use strict';
  const l = (ru, pl, uk, en) => ({ ru, pl, uk, en });

  const L = {
    /* общее */
    title: l('Мой переезд · MELBUS', 'Moja przeprowadzka · MELBUS', 'Мій переїзд · MELBUS', 'My move · MELBUS'),
    bTitleDoc: l('Коробка MELBUS', 'Karton MELBUS', 'Коробка MELBUS', 'MELBUS box'),
    lang: l('Язык', 'Język', 'Мова', 'Language'),
    loading: l('Загружаем…', 'Wczytujemy…', 'Завантажуємо…', 'Loading…'),
    retry: l('Попробовать ещё раз', 'Spróbuj ponownie', 'Спробувати ще раз', 'Try again'),
    offlineCached: l('Нет интернета. Показываем данные на {t}.', 'Brak internetu. Pokazujemy dane z {t}.', 'Немає інтернету. Показуємо дані на {t}.', 'No internet. Showing data from {t}.'),
    offlineH: l('Нет интернета', 'Brak internetu', 'Немає інтернету', 'No internet connection'),
    offlineP: l('Проверьте связь — страница обновится сама, как только сеть появится.', 'Sprawdź połączenie — strona odświeży się sama, gdy wróci sieć.', 'Перевірте зв’язок — сторінка оновиться сама, щойно з’явиться мережа.', 'Check your connection — the page will refresh by itself once you’re back online.'),
    errH: l('Что-то пошло не так', 'Coś poszło nie tak', 'Щось пішло не так', 'Something went wrong'),
    errP: l('Попробуйте ещё раз через минуту.', 'Spróbuj ponownie za chwilę.', 'Спробуйте ще раз за хвилину.', 'Please try again in a minute.'),
    updated: l('Обновлено в {t}', 'Aktualizacja: {t}', 'Оновлено о {t}', 'Updated {t}'),
    hello: l('Здравствуйте', 'Dzień dobry', 'Вітаємо', 'Hello'),
    today: l('Сегодня', 'Dziś', 'Сьогодні', 'Today'),
    tomorrow: l('Завтра', 'Jutro', 'Завтра', 'Tomorrow'),
    inDays: l('Через {n} {u}', 'Za {n} {u}', 'Через {n} {u}', 'In {n} {u}'),
    days: l('день|дня|дней', 'dzień|dni|dni', 'день|дні|днів', 'day|days'),
    noDate: l('Дату согласуем', 'Termin ustalimy', 'Дату погодимо', 'Date to be agreed'),
    arrivalW: l('Прибытие бригады: {w}', 'Przyjazd ekipy: {w}', 'Прибуття бригади: {w}', 'Crew arrives: {w}'),
    close: l('Закрыть', 'Zamknij', 'Закрити', 'Close'),
    prev: l('Предыдущее фото', 'Poprzednie zdjęcie', 'Попереднє фото', 'Previous photo'),
    next: l('Следующее фото', 'Następne zdjęcie', 'Наступне фото', 'Next photo'),
    boxesN: l('коробка|коробки|коробок', 'karton|kartony|kartonów', 'коробка|коробки|коробок', 'box|boxes'),
    site: l('Сайт MELBUS', 'Strona MELBUS', 'Сайт MELBUS', 'MELBUS website'),

    /* список переездов на телефоне */
    listH: l('Ваши переезды', 'Twoje przeprowadzki', 'Ваші переїзди', 'Your moves'),
    listP: l('Они сохранены на этом телефоне.', 'Zapisaliśmy je na tym telefonie.', 'Вони збережені на цьому телефоні.', 'They’re saved on this phone.'),
    emptyH: l('Здесь появится ваш переезд', 'Tu pojawi się Twoja przeprowadzka', 'Тут з’явиться ваш переїзд', 'Your move will appear here'),
    emptyP: l('Ссылку на эту страницу мы пришлём в SMS или WhatsApp, когда вы примете оферту. Откройте её на этом телефоне — мы запомним переезд, и здесь будет видно, как он идёт.',
      'Link do tej strony wyślemy SMS-em lub na WhatsApp, gdy zaakceptujesz ofertę. Otwórz go na tym telefonie — zapamiętamy przeprowadzkę i zobaczysz tu, jak przebiega.',
      'Посилання на цю сторінку ми надішлемо в SMS або WhatsApp, коли ви приймете оферту. Відкрийте його на цьому телефоні — ми запам’ятаємо переїзд, і тут буде видно, як він іде.',
      'We’ll send you a link to this page by text or WhatsApp once you accept your offer. Open it on this phone — we’ll remember your move and you’ll see here how it’s going.'),
    emptyCta: l('Узнать цену переезда', 'Sprawdź cenę przeprowadzki', 'Дізнатися ціну переїзду', 'Get a price for your move'),
    remove: l('Убрать с телефона', 'Usuń z telefonu', 'Прибрати з телефона', 'Remove from this phone'),
    removeQ: l('Убрать этот переезд с телефона? Ссылка из сообщения продолжит работать.', 'Usunąć tę przeprowadzkę z telefonu? Link z wiadomości nadal będzie działać.', 'Прибрати цей переїзд з телефона? Посилання з повідомлення й далі працюватиме.', 'Remove this move from your phone? The link in your message will keep working.'),
    allMoves: l('Все переезды', 'Wszystkie przeprowadzki', 'Усі переїзди', 'All moves'),
    moveNo: l('Переезд {id}', 'Przeprowadzka {id}', 'Переїзд {id}', 'Move {id}'),

    /* шапка переезда */
    h_booked: l('{name}, дата забронирована', '{name}, termin jest zarezerwowany', '{name}, дату заброньовано', '{name}, your date is booked'),
    h_confirmed: l('{name}, переезд подтверждён', '{name}, przeprowadzka potwierdzona', '{name}, переїзд підтверджено', '{name}, your move is confirmed'),
    h_in_progress: l('{name}, ваш переезд идёт', '{name}, przeprowadzka trwa', '{name}, ваш переїзд триває', '{name}, your move is under way'),
    h_done: l('{name}, готово! С новосельем', '{name}, gotowe! Witaj w nowym domu', '{name}, готово! З новосіллям', '{name}, all done! Welcome home'),
    h_cancelled: l('Переезд отменён', 'Przeprowadzka anulowana', 'Переїзд скасовано', 'Move cancelled'),

    /* карточка «сейчас» */
    nowDepositT: l('Ждём задаток', 'Czekamy na zadatek', 'Чекаємо на завдаток', 'Waiting for your deposit'),
    nowDepositD: l('Задаток {d} закрепляет дату за вами. Как оплатить — ниже.', 'Zadatek {d} rezerwuje dla Ciebie termin. Jak go wpłacić — poniżej.', 'Завдаток {d} закріплює дату за вами. Як сплатити — нижче.', 'A {d} deposit secures your date. See below for how to pay.'),
    nowPrepT: l('Готовим переезд', 'Przygotowujemy przeprowadzkę', 'Готуємо переїзд', 'Getting your move ready'),
    nowReadyT: l('Всё готово к переезду', 'Wszystko gotowe do przeprowadzki', 'Усе готово до переїзду', 'All set for your move'),
    nowWaitD: l('В день переезда здесь будет видно, когда бригада выехала и что лежит в каждой коробке.', 'W dniu przeprowadzki zobaczysz tu, kiedy ekipa wyjedzie i co jest w każdym kartonie.', 'У день переїзду тут буде видно, коли бригада виїхала і що лежить у кожній коробці.', 'On moving day you’ll see here when the crew sets off and what’s inside every box.'),
    nowDoneT: l('Переезд завершён', 'Przeprowadzka zakończona', 'Переїзд завершено', 'Move complete'),
    nowDoneD: l('Спасибо, что выбрали MELBUS.', 'Dziękujemy za wybór MELBUS.', 'Дякуємо, що обрали MELBUS.', 'Thank you for choosing MELBUS.'),
    nowCancelD: l('Если это ошибка — напишите нам.', 'Jeśli to pomyłka, napisz do nas.', 'Якщо це помилка — напишіть нам.', 'If this is a mistake, please message us.'),
    d_depart: l('Скоро будем у вас', 'Wkrótce będziemy u Ciebie', 'Скоро будемо у вас', 'We’ll be with you soon'),
    d_arrive: l('Сейчас начнём', 'Zaraz zaczynamy', 'Зараз почнемо', 'We’re about to start'),
    d_protect: l('Фото «до» показывают, в каком состоянии всё было до нашей работы', 'Zdjęcia „przed” pokazują, jak wszystko wyglądało przed naszą pracą', 'Фото «до» показують, який вигляд усе мало до нашої роботи', '“Before” photos show how everything looked before we started'),
    d_pack: l('У каждой коробки — наклейка с QR и фото содержимого', 'Każdy karton ma naklejkę z kodem QR i zdjęcie zawartości', 'Кожна коробка має наліпку з QR і фото вмісту', 'Every box gets a QR label and a photo of what’s inside'),
    d_load: l('Каждую коробку сканируем у буса — ничего не забудем', 'Każdy karton skanujemy przy busie — niczego nie zostawimy', 'Кожну коробку скануємо біля буса — нічого не забудемо', 'We scan every box at the van, so nothing gets left behind'),
    d_unload: l('Коробки сразу несём в нужные комнаты', 'Kartony od razu trafiają do właściwych pokoi', 'Коробки одразу несемо до потрібних кімнат', 'Boxes go straight to the right rooms'),
    d_assemble: l('Мебель встаёт на свои места', 'Meble wracają na swoje miejsca', 'Меблі стають на свої місця', 'Furniture goes back where it belongs'),
    d_accept: l('Проверяем всё вместе с вами', 'Sprawdzamy wszystko razem z Tobą', 'Перевіряємо все разом з вами', 'We check everything together with you'),
    stepOf: l('Шаг {a} из {b}', 'Krok {a} z {b}', 'Крок {a} з {b}', 'Step {a} of {b}'),
    ofN: l('{a} из {b}', '{a} z {b}', '{a} з {b}', '{a} of {b}'),

    /* лента шагов */
    tlH: l('Как идёт переезд', 'Jak idzie przeprowadzka', 'Як іде переїзд', 'How your move is going'),
    tl_booked: l('Дата забронирована', 'Termin zarezerwowany', 'Дату заброньовано', 'Date booked'),
    tl_bookedD: l('Оферта принята', 'Oferta zaakceptowana', 'Оферту прийнято', 'Offer accepted'),
    tl_confirmed: l('Переезд подтверждён', 'Przeprowadzka potwierdzona', 'Переїзд підтверджено', 'Move confirmed'),
    tl_confirmedD: l('Задаток получен', 'Zadatek otrzymany', 'Завдаток отримано', 'Deposit received'),
    tl_depart: l('Едут: {names}', 'Jadą: {names}', 'Їдуть: {names}', 'On the way: {names}'),
    tl_pack: l('Упаковано коробок: {n}', 'Spakowane kartony: {n}', 'Спаковано коробок: {n}', 'Boxes packed: {n}'),
    tl_load: l('В бусе: {a} из {b}', 'W busie: {a} z {b}', 'У бусі: {a} з {b}', 'In the van: {a} of {b}'),
    tl_unload: l('Занесено: {a} из {b}', 'Wniesione: {a} z {b}', 'Занесено: {a} з {b}', 'Carried in: {a} of {b}'),
    tl_done: l('Готово', 'Gotowe', 'Готово', 'Done'),
    since: l('с {t}', 'od {t}', 'з {t}', 'since {t}'),

    /* согласие на доп. работу */
    askH: l('Нужно ваше согласие', 'Potrzebna Twoja zgoda', 'Потрібна ваша згода', 'We need your approval'),
    askLead: l('Бригада предлагает дополнительную работу', 'Ekipa proponuje dodatkową pracę', 'Бригада пропонує додаткову роботу', 'The crew suggests some extra work'),
    askAgree: l('Соглашаюсь на доплату {p}', 'Zgadzam się na dopłatę {p}', 'Погоджуюся на доплату {p}', 'I agree to the extra charge of {p}'),
    askName: l('Имя и фамилия', 'Imię i nazwisko', 'Ім’я та прізвище', 'Full name'),
    askYes: l('Согласовать', 'Akceptuję', 'Погодити', 'Approve'),
    askNo: l('Не нужно', 'Nie, dziękuję', 'Не потрібно', 'No, thanks'),
    askRule: l('Без вашего согласия бригада эту работу не начнёт. Цена переезда не меняется.', 'Bez Twojej zgody ekipa nie zacznie tej pracy. Cena przeprowadzki się nie zmienia.', 'Без вашої згоди бригада цю роботу не почне. Ціна переїзду не змінюється.', 'The crew won’t start this work without your approval. The price of your move stays the same.'),
    askNeed: l('Отметьте согласие на доплату.', 'Zaznacz zgodę na dopłatę.', 'Позначте згоду на доплату.', 'Please tick to agree to the extra charge.'),
    askOk: l('Согласовано в {t}: {title}, {p}. Итог ниже обновлён.', 'Zaakceptowano o {t}: {title}, {p}. Podsumowanie poniżej jest już zaktualizowane.', 'Погоджено о {t}: {title}, {p}. Підсумок нижче оновлено.', 'Approved at {t}: {title}, {p}. The total below has been updated.'),
    askNoOk: l('Вы отказались: {title}. Эту работу не делаем, цена не меняется.', 'Odmówiono: {title}. Nie wykonujemy tej pracy, cena się nie zmienia.', 'Ви відмовилися: {title}. Цю роботу не робимо, ціна не змінюється.', 'Declined: {title}. We won’t do this work and the price stays the same.'),
    sending: l('Отправляем…', 'Wysyłamy…', 'Надсилаємо…', 'Sending…'),
    errSend: l('Не получилось отправить. Попробуйте ещё раз.', 'Nie udało się wysłać. Spróbuj ponownie.', 'Не вдалося надіслати. Спробуйте ще раз.', 'Couldn’t send that. Please try again.'),
    errOffline: l('Нет интернета. Попробуйте, когда связь появится.', 'Brak internetu. Spróbuj, gdy wróci połączenie.', 'Немає інтернету. Спробуйте, коли з’явиться зв’язок.', 'No internet. Try again once you’re back online.'),

    /* оценка */
    rateH: l('Как мы справились?', 'Jak nam poszło?', 'Як ми впоралися?', 'How did we do?'),
    rateP: l('Оценку видим только мы — она помогает работать лучше.', 'Ocenę widzimy tylko my — pomaga nam pracować lepiej.', 'Оцінку бачимо лише ми — вона допомагає працювати краще.', 'Only we see your rating — it helps us do better.'),
    star: l('{n} из 5', '{n} z 5', '{n} з 5', '{n} of 5'),
    rateComment: l('Комментарий (по желанию)', 'Komentarz (opcjonalnie)', 'Коментар (за бажанням)', 'Comment (optional)'),
    rateSend: l('Отправить оценку', 'Wyślij ocenę', 'Надіслати оцінку', 'Send rating'),
    ratePick: l('Выберите от 1 до 5 звёзд.', 'Wybierz od 1 do 5 gwiazdek.', 'Виберіть від 1 до 5 зірок.', 'Choose 1 to 5 stars.'),
    rateThanks: l('Спасибо за оценку!', 'Dziękujemy za ocenę!', 'Дякуємо за оцінку!', 'Thank you for your rating!'),
    rateThanksP: l('Если что-то не так — напишите нам, разберёмся.', 'Jeśli coś jest nie tak, napisz do nas — wyjaśnimy to.', 'Якщо щось не так — напишіть нам, розберемося.', 'If anything isn’t right, message us and we’ll sort it out.'),

    /* коробки */
    boxesH: l('Коробки', 'Kartony', 'Коробки', 'Boxes'),
    boxesWait: l('Появятся здесь, когда бригада начнёт упаковку. На каждой — наклейка с QR: наведите камеру и увидите, что внутри.', 'Pojawią się tu, gdy ekipa zacznie pakowanie. Każdy karton dostanie naklejkę z kodem QR — zeskanuj ją aparatem, a zobaczysz, co jest w środku.', 'З’являться тут, коли бригада почне пакування. На кожній — наліпка з QR: наведіть камеру й побачите, що всередині.', 'They’ll appear here once the crew starts packing. Each box gets a QR label — scan it with your camera to see what’s inside.'),
    boxesTip: l('Наведите камеру телефона на QR коробки — откроется её содержимое.', 'Zeskanuj aparatem kod QR na kartonie — zobaczysz jego zawartość.', 'Наведіть камеру телефона на QR коробки — відкриється її вміст.', 'Point your phone camera at a box’s QR code to see what’s inside.'),
    cnt_packed: l('Упаковано', 'Spakowane', 'Спаковано', 'Packed'),
    cnt_loaded: l('В бусе', 'W busie', 'У бусі', 'In the van'),
    cnt_new: l('На новом месте', 'Na nowym miejscu', 'На новому місці', 'At the new place'),
    bs_packed: l('упакована', 'spakowany', 'спакована', 'packed'),
    bs_loaded: l('в бусе', 'w busie', 'у бусі', 'in the van'),
    bs_unloaded: l('выгружена', 'rozładowany', 'вивантажена', 'unloaded'),
    bs_placed: l('в своей комнате', 'w swoim pokoju', 'у своїй кімнаті', 'in its room'),
    bs_unpacked: l('распакована', 'rozpakowany', 'розпакована', 'unpacked'),
    fragile: l('Хрупкое', 'Delikatne', 'Крихке', 'Fragile'),
    firstNight: l('Первая ночь', 'Pierwsza noc', 'Перша ніч', 'First night'),
    firstNightD: l('Самое нужное на первую ночь — откройте её первой.', 'Najpotrzebniejsze rzeczy na pierwszą noc — otwórz go najpierw.', 'Найпотрібніше на першу ніч — відкрийте її першою.', 'Essentials for the first night — open this one first.'),
    inside: l('Внутри', 'W środku', 'Всередині', 'Inside'),
    noContents: l('Содержимое не записано', 'Zawartość nie została opisana', 'Вміст не записано', 'Contents not listed'),
    code: l('Код {c}', 'Kod {c}', 'Код {c}', 'Code {c}'),
    boxPath: l('Путь коробки', 'Droga kartonu', 'Шлях коробки', 'Box journey'),
    bt_packed: l('Упакована', 'Spakowany', 'Спакована', 'Packed'),
    bt_loaded: l('Погружена в бус', 'Załadowany do busa', 'Завантажена в бус', 'Loaded into the van'),
    bt_unloaded: l('Выгружена', 'Rozładowany', 'Вивантажена', 'Unloaded'),
    bt_placed: l('В своей комнате', 'W swoim pokoju', 'У своїй кімнаті', 'In its room'),
    boxPhotos: l('Фото при упаковке', 'Zdjęcia z pakowania', 'Фото під час пакування', 'Photos taken while packing'),

    /* вещи */
    itemsH: l('Мебель и техника', 'Meble i sprzęt', 'Меблі й техніка', 'Furniture and appliances'),
    itemListed: l('в списке', 'na liście', 'у списку', 'on the list'),
    itemsDone: l('Готово: {a} из {b}', 'Gotowe: {a} z {b}', 'Готово: {a} з {b}', 'Done: {a} of {b}'),

    /* фото */
    photosH: l('Фото', 'Zdjęcia', 'Фото', 'Photos'),
    photosP: l('Бригада фотографирует по ходу работы — видно, в каком состоянии всё было до и после.', 'Ekipa robi zdjęcia w trakcie pracy — widać na nich, jak wszystko wyglądało przed i po.', 'Бригада фотографує під час роботи — видно, який вигляд усе мало до й після.', 'The crew takes photos as they work, so you can see how everything looked before and after.'),
    pk_before: l('До начала', 'Przed pracą', 'До початку', 'Before'),
    pk_after: l('После', 'Po pracy', 'Після', 'After'),
    pk_parking: l('Подъезд и парковка', 'Wejście i parking', 'Під’їзд і парковка', 'Entrance and parking'),
    pk_box: l('Коробка', 'Karton', 'Коробка', 'Box'),
    pk_item: l('Вещь', 'Rzecz', 'Річ', 'Item'),
    pk_other: l('Фото', 'Zdjęcie', 'Фото', 'Photo'),
    morePhotos: l('Показать все фото ({n})', 'Pokaż wszystkie zdjęcia ({n})', 'Показати всі фото ({n})', 'Show all photos ({n})'),

    /* бригада и адреса */
    crewH: l('Ваша бригада', 'Twoja ekipa', 'Ваша бригада', 'Your crew'),
    crewSoon: l('Имена бригады появятся здесь перед переездом.', 'Skład ekipy pojawi się tu przed przeprowadzką.', 'Склад бригади з’явиться тут перед переїздом.', 'Your crew will be shown here before the move.'),
    van: l('Белый бус MELBUS', 'Biały bus MELBUS', 'Білий бус MELBUS', 'White MELBUS van'),
    vans: l('Белые бусы MELBUS', 'Białe busy MELBUS', 'Білі буси MELBUS', 'White MELBUS vans'),
    addrH: l('Адреса', 'Adresy', 'Адреси', 'Addresses'),
    from: l('Откуда', 'Skąd', 'Звідки', 'From'),
    to: l('Куда', 'Dokąd', 'Куди', 'To'),
    floor: l('этаж {n}', 'piętro {n}', 'поверх {n}', 'floor {n}'),
    ground: l('партер', 'parter', 'партер', 'ground floor'),
    lift: l('лифт есть', 'jest winda', 'ліфт є', 'with a lift'),
    noLift: l('без лифта', 'bez windy', 'без ліфта', 'no lift'),

    /* деньги */
    moneyH: l('Оплата', 'Płatność', 'Оплата', 'Payment'),
    rowPrice: l('Переезд «{pkg}», фиксированная цена', 'Przeprowadzka „{pkg}”, stała cena', 'Переїзд «{pkg}», фіксована ціна', '“{pkg}” move, fixed price'),
    rowPriceH: l('«{pkg}», оценка по часам', '„{pkg}”, szacunek za godziny', '«{pkg}», оцінка за години', '“{pkg}”, hourly estimate'),
    rowExtras: l('Дополнительные работы', 'Dodatkowe prace', 'Додаткові роботи', 'Extra work'),
    rowTotal: l('Итого', 'Razem', 'Разом', 'Total'),
    rowDeposit: l('Задаток', 'Zadatek', 'Завдаток', 'Deposit'),
    depOk: l('получен', 'otrzymany', 'отримано', 'received'),
    depPart: l('получено {p}', 'wpłacono {p}', 'отримано {p}', '{p} received'),
    depWait: l('ждём', 'do wpłaty', 'очікуємо', 'to be paid'),
    rowPaid: l('Оплачено', 'Zapłacono', 'Сплачено', 'Paid'),
    rowDue: l('Осталось оплатить', 'Pozostało do zapłaty', 'Залишилося сплатити', 'Left to pay'),
    hourlyNote: l('Итоговая сумма — по фактическому времени работы.', 'Ostateczna kwota zależy od faktycznego czasu pracy.', 'Підсумкова сума — за фактичним часом роботи.', 'The final amount depends on the actual working time.'),
    paidAll: l('Всё оплачено. Спасибо!', 'Wszystko zapłacone. Dziękujemy!', 'Усе сплачено. Дякуємо!', 'All paid. Thank you!'),
    cs_proposed: l('ждёт согласия', 'czeka na zgodę', 'чекає на згоду', 'awaiting approval'),
    cs_approved: l('согласовано', 'zaakceptowane', 'погоджено', 'approved'),
    cs_rejected: l('отказ', 'odrzucone', 'відмова', 'declined'),
    cs_done: l('сделано', 'wykonane', 'зроблено', 'done'),
    inclH: l('Уже входит в цену', 'Już w cenie', 'Уже входить у ціну', 'Already included'),

    /* подвал */
    guarantee: l('Цена, которую вы приняли, не меняется. Любая доп. работа — только с вашего согласия и до её начала.', 'Zaakceptowana cena się nie zmienia. Każda dodatkowa praca — tylko za Twoją zgodą, zanim się zacznie.', 'Ціна, яку ви прийняли, не змінюється. Будь-яка дод. робота — лише з вашої згоди й до її початку.', 'The price you accepted doesn’t change. Any extra work happens only with your approval, before it starts.'),
    footer: l('MELBUS · фактура VAT · BLIK, карта или наличные', 'MELBUS · faktura VAT · BLIK, karta lub gotówka', 'MELBUS · фактура VAT · BLIK, картка або готівка', 'MELBUS · VAT invoice · BLIK, card or cash'),

    /* неверная ссылка */
    nfH: l('Не нашли этот переезд', 'Nie znaleźliśmy tej przeprowadzki', 'Не знайшли цей переїзд', 'We couldn’t find this move'),
    nfP: l('Возможно, ссылка неполная или устарела. Откройте её ещё раз из сообщения MELBUS или напишите нам.', 'Link może być niepełny albo nieaktualny. Otwórz go ponownie z wiadomości od MELBUS albo napisz do nas.', 'Можливо, посилання неповне або застаріле. Відкрийте його ще раз із повідомлення MELBUS або напишіть нам.', 'The link may be incomplete or out of date. Open it again from your MELBUS message, or get in touch.'),

    /* «на экран телефона» */
    a2hsIos: l('Добавьте страницу на экран «Домой»: «Поделиться» → «На экран „Домой“».', 'Dodaj stronę do ekranu początkowego: „Udostępnij” → „Do ekranu początkowego”.', 'Додайте сторінку на початковий екран: «Поділитися» → «На початковий екран».', 'Add this page to your Home Screen: Share → Add to Home Screen.'),
    a2hs: l('Добавьте страницу на экран телефона — переезд всегда будет под рукой.', 'Dodaj stronę do ekranu telefonu — przeprowadzka będzie zawsze pod ręką.', 'Додайте сторінку на екран телефона — переїзд завжди буде під рукою.', 'Add this page to your home screen to keep your move at hand.'),
    a2hsBtn: l('Добавить', 'Dodaj', 'Додати', 'Add'),

    /* страница коробки /b/ */
    bTitle: l('Коробка MELBUS', 'Karton MELBUS', 'Коробка MELBUS', 'MELBUS box'),
    bMineK: l('Ваша коробка', 'Twój karton', 'Ваша коробка', 'Your box'),
    bOpen: l('Открыть мой переезд', 'Otwórz moją przeprowadzkę', 'Відкрити мій переїзд', 'Open my move'),
    bStranger: l('Эта коробка едет с MELBUS. Что внутри, видит только владелец.', 'Ten karton jedzie z MELBUS. Zawartość widzi tylko właściciel.', 'Ця коробка їде з MELBUS. Що всередині, бачить лише власник.', 'This box is moving with MELBUS. Only its owner can see what’s inside.'),
    bOwnerHint: l('Это ваша коробка? Откройте на этом телефоне ссылку на переезд из сообщения MELBUS и отсканируйте код ещё раз.', 'To Twój karton? Otwórz na tym telefonie link do przeprowadzki z wiadomości od MELBUS i zeskanuj kod jeszcze raz.', 'Це ваша коробка? Відкрийте на цьому телефоні посилання на переїзд із повідомлення MELBUS і відскануйте код ще раз.', 'Is this your box? Open the move link from your MELBUS message on this phone, then scan the code again.'),
    bAbout: l('MELBUS — переезды с бригадой: фиксированная цена, белые коробки с QR и опись каждой коробки.', 'MELBUS — przeprowadzki z ekipą: stała cena, białe kartony z kodem QR i opis każdego kartonu.', 'MELBUS — переїзди з бригадою: фіксована ціна, білі коробки з QR і опис кожної коробки.', 'MELBUS — moves with a crew: a fixed price, white boxes with QR codes and a list of what’s in each one.'),
    bSite: l('Узнать о MELBUS', 'Poznaj MELBUS', 'Дізнатися про MELBUS', 'About MELBUS'),
    bFreeH: l('Эта наклейка ещё не на коробке', 'Ta naklejka nie jest jeszcze na kartonie', 'Ця наліпка ще не на коробці', 'This label isn’t on a box yet'),
    bFreeP: l('Когда бригада упакует коробку, по этому коду откроется её описание.', 'Gdy ekipa spakuje karton, pod tym kodem pojawi się jego opis.', 'Коли бригада спакує коробку, за цим кодом відкриється її опис.', 'Once the crew packs a box, its details will show up under this code.'),
    bUnknownH: l('Не нашли этот код', 'Nie znaleźliśmy tego kodu', 'Не знайшли цей код', 'We couldn’t find this code'),
    bUnknownP: l('Проверьте, что это наклейка MELBUS, и отсканируйте ещё раз. Если коробка наша — напишите нам, поможем.', 'Sprawdź, czy to naklejka MELBUS, i zeskanuj ją ponownie. Jeśli karton jest od nas — napisz, pomożemy.', 'Перевірте, що це наліпка MELBUS, і відскануйте ще раз. Якщо коробка наша — напишіть нам, допоможемо.', 'Check that it’s a MELBUS label and scan it again. If it’s one of our boxes, get in touch and we’ll help.'),
    bWhere: l('Где коробка', 'Gdzie jest karton', 'Де коробка', 'Where the box is'),

    /* ===== этап 2 (23.12.2026) ===== */
    /* связь с фирмой */
    call: l('Позвонить', 'Zadzwoń', 'Подзвонити', 'Call us'),
    write: l('Написать', 'Napisz', 'Написати', 'Message us'),
    waRow: l('Написать в WhatsApp', 'Napisz na WhatsAppie', 'Написати у WhatsApp', 'Message us on WhatsApp'),
    helpH: l('Связь с MELBUS', 'Kontakt z MELBUS', 'Зв’язок із MELBUS', 'Contact MELBUS'),
    helpP: l('Есть вопрос или что-то изменилось? Напишите — менеджер свяжется с вами.', 'Masz pytanie albo coś się zmieniło? Napisz — menedżer skontaktuje się z Tobą.', 'Маєте запитання або щось змінилося? Напишіть — менеджер зв’яжеться з вами.', 'Got a question, or has something changed? Send a message and our manager will get back to you.'),
    msgBtn: l('Написать менеджеру', 'Napisz do menedżera', 'Написати менеджеру', 'Message the manager'),
    resBtn: l('Попросить перенос', 'Poproś o zmianę terminu', 'Попросити перенести', 'Ask to reschedule'),
    canLink: l('Нужно отменить переезд?', 'Chcesz odwołać przeprowadzkę?', 'Потрібно скасувати переїзд?', 'Need to cancel the move?'),
    msgH: l('Сообщение менеджеру', 'Wiadomość do menedżera', 'Повідомлення менеджеру', 'Message to the manager'),
    msgPh: l('Напишите вопрос или просьбу', 'Napisz pytanie lub prośbę', 'Напишіть запитання або прохання', 'Type your question or request'),
    msgSend: l('Отправить', 'Wyślij', 'Надіслати', 'Send'),
    msgNeed: l('Напишите хотя бы пару слов.', 'Napisz chociaż kilka słów.', 'Напишіть хоча б кілька слів.', 'Please write at least a few words.'),
    msgOk: l('Сообщение отправлено в {t}. Менеджер прочитает его и свяжется с вами.', 'Wiadomość wysłana o {t}. Menedżer ją przeczyta i skontaktuje się z Tobą.', 'Повідомлення надіслано о {t}. Менеджер прочитає його і зв’яжеться з вами.', 'Message sent at {t}. Our manager will read it and get back to you.'),
    resH: l('Перенос переезда', 'Zmiana terminu', 'Перенесення переїзду', 'Reschedule the move'),
    resP: l('Выберите удобную дату. Нынешняя дата остаётся в силе, пока менеджер не подтвердит новую.', 'Wybierz dogodny dzień. Obecny termin obowiązuje, dopóki menedżer nie potwierdzi nowego.', 'Виберіть зручну дату. Теперішня дата чинна, доки менеджер не підтвердить нову.', 'Choose a date that suits you. Your current date stays in place until our manager confirms the new one.'),
    resDate: l('Новая дата', 'Nowy termin', 'Нова дата', 'New date'),
    resWhy: l('Комментарий (по желанию)', 'Komentarz (opcjonalnie)', 'Коментар (за бажанням)', 'Comment (optional)'),
    resSend: l('Отправить просьбу', 'Wyślij prośbę', 'Надіслати прохання', 'Send request'),
    resNeed: l('Выберите новую дату.', 'Wybierz nowy termin.', 'Виберіть нову дату.', 'Please choose a new date.'),
    resOk: l('Просьба о переносе на {d} отправлена. Дата изменится после подтверждения — менеджер свяжется с вами.', 'Prośba o zmianę terminu na {d} została wysłana. Termin zmieni się po potwierdzeniu — menedżer skontaktuje się z Tobą.', 'Прохання перенести на {d} надіслано. Дата зміниться після підтвердження — менеджер зв’яжеться з вами.', 'Your request to move the date to {d} has been sent. The date will change once it’s confirmed — our manager will get back to you.'),
    canH: l('Отмена переезда', 'Odwołanie przeprowadzki', 'Скасування переїзду', 'Cancel the move'),
    canP: l('Напишите причину, если хотите. Переезд будет отменён только после подтверждения менеджера.', 'Jeśli chcesz, napisz powód. Przeprowadzka zostanie odwołana dopiero po potwierdzeniu przez menedżera.', 'Напишіть причину, якщо хочете. Переїзд буде скасовано лише після підтвердження менеджера.', 'Tell us why if you like. The move will only be cancelled once our manager confirms it.'),
    canWhy: l('Причина (по желанию)', 'Powód (opcjonalnie)', 'Причина (за бажанням)', 'Reason (optional)'),
    canSend: l('Отправить просьбу об отмене', 'Wyślij prośbę o odwołanie', 'Надіслати прохання про скасування', 'Send cancellation request'),
    canOk: l('Просьба об отмене отправлена. Менеджер свяжется с вами, чтобы подтвердить.', 'Prośba o odwołanie została wysłana. Menedżer skontaktuje się z Tobą, żeby ją potwierdzić.', 'Прохання про скасування надіслано. Менеджер зв’яжеться з вами, щоб підтвердити.', 'Your cancellation request has been sent. Our manager will get in touch to confirm.'),
    msgsH: l('Ваши сообщения', 'Twoje wiadomości', 'Ваші повідомлення', 'Your messages'),
    mk_msg: l('Сообщение', 'Wiadomość', 'Повідомлення', 'Message'),
    mk_reschedule: l('Просьба о переносе', 'Prośba o zmianę terminu', 'Прохання перенести', 'Reschedule request'),
    mk_rescheduleD: l('Просьба о переносе на {d}', 'Prośba o zmianę terminu na {d}', 'Прохання перенести на {d}', 'Request to reschedule to {d}'),
    mk_cancel: l('Просьба об отмене', 'Prośba o odwołanie', 'Прохання про скасування', 'Cancellation request'),
    msgSent: l('отправлено', 'wysłano', 'надіслано', 'sent'),
    msgSeen: l('прочитано', 'przeczytano', 'прочитано', 'read'),
    errLimit: l('Вы отправили несколько сообщений подряд. Попробуйте чуть позже.', 'Wysłano kilka wiadomości z rzędu. Spróbuj ponownie trochę później.', 'Ви надіслали кілька повідомлень поспіль. Спробуйте трохи пізніше.', 'You’ve sent several messages in a row. Please try again a little later.'),
    errLimitCall: l('Вы отправили несколько сообщений подряд. Попробуйте чуть позже или позвоните нам.', 'Wysłano kilka wiadomości z rzędu. Spróbuj ponownie trochę później albo zadzwoń do nas.', 'Ви надіслали кілька повідомлень поспіль. Спробуйте трохи пізніше або зателефонуйте нам.', 'You’ve sent several messages in a row. Please try again a little later, or give us a call.'),

    /* Telegram */
    tgT: l('Получать сообщения о переезде в Telegram', 'Wiadomości o przeprowadzce w Telegramie', 'Отримувати повідомлення про переїзд у Telegram', 'Get updates about your move on Telegram'),
    tgP: l('Напишем, когда бригада выедет, приедет и когда переезд завершится.', 'Napiszemy, gdy ekipa wyjedzie, dotrze na miejsce i gdy przeprowadzka się zakończy.', 'Напишемо, коли бригада виїде, приїде і коли переїзд завершиться.', 'We’ll message you when the crew sets off, arrives and when the move is complete.'),
    tgBtn: l('Подключить Telegram', 'Połącz z Telegramem', 'Під’єднати Telegram', 'Connect Telegram'),
    tgOpen: l('Открыть Telegram', 'Otwórz Telegram', 'Відкрити Telegram', 'Open Telegram'),
    tgHint: l('В Telegram нажмите «Start» («Начать»). Ссылка действует 30 минут.', 'W Telegramie naciśnij „Start”. Link jest ważny 30 minut.', 'У Telegram натисніть «Start» («Почати»). Посилання дійсне 30 хвилин.', 'In Telegram, tap “Start”. The link is valid for 30 minutes.'),
    tgOn: l('Telegram подключён', 'Telegram połączony', 'Telegram під’єднано', 'Telegram connected'),
    tgOnP: l('Сообщения о переезде придут в Telegram.', 'Wiadomości o przeprowadzce przyjdą na Telegram.', 'Повідомлення про переїзд надходитимуть у Telegram.', 'Updates about your move will arrive on Telegram.'),
    tgOff: l('Отключить', 'Odłącz', 'Від’єднати', 'Disconnect'),

    /* оплата и задаток */
    depH: l('Задаток {d}', 'Zadatek {d}', 'Завдаток {d}', 'Deposit: {d}'),
    depP: l('Задаток закрепляет дату за вами. Оплатите его удобным способом.', 'Zadatek rezerwuje dla Ciebie termin. Wpłać go w wygodny sposób.', 'Завдаток закріплює дату за вами. Сплатіть його зручним способом.', 'The deposit secures your date. Pay it whichever way suits you.'),
    depPartP: l('Получено {p} из {d}. Осталось внести {r}.', 'Otrzymaliśmy {p} z {d}. Do wpłaty zostało {r}.', 'Отримано {p} з {d}. Залишилося внести {r}.', 'We’ve received {p} of {d}. {r} left to pay.'),
    depBlik: l('BLIK на телефон', 'BLIK na telefon', 'BLIK на телефон', 'BLIK to phone'),
    depTransfer: l('Перевод на счёт', 'Przelew na konto', 'Переказ на рахунок', 'Bank transfer'),
    depPhone: l('Номер телефона', 'Numer telefonu', 'Номер телефону', 'Phone number'),
    depName: l('Получатель', 'Odbiorca', 'Отримувач', 'Recipient'),
    depAccount: l('Номер счёта', 'Numer konta', 'Номер рахунку', 'Account number'),
    depTitle: l('Название перевода', 'Tytuł przelewu', 'Призначення платежу', 'Payment reference'),
    depAmount: l('Сумма', 'Kwota', 'Сума', 'Amount'),
    depAfter: l('Когда задаток придёт, здесь появится «Переезд подтверждён».', 'Gdy zadatek do nas dotrze, zobaczysz tu „Przeprowadzka potwierdzona”.', 'Коли завдаток надійде, тут з’явиться «Переїзд підтверджено».', 'Once the deposit arrives, you’ll see “Move confirmed” here.'),
    depAskT: l('Задаток уточнит менеджер', 'Szczegóły zadatku przekaże menedżer', 'Завдаток уточнить менеджер', 'Our manager will confirm the deposit details'),
    depAskP: l('Мы свяжемся с вами и подскажем, как оплатить {d}.', 'Skontaktujemy się z Tobą i powiemy, jak wpłacić {d}.', 'Ми зв’яжемося з вами й підкажемо, як сплатити {d}.', 'We’ll get in touch and tell you how to pay {d}.'),
    depOkP: l('Задаток {d} получен. Дата закреплена за вами.', 'Zadatek {d} otrzymany. Termin jest zarezerwowany dla Ciebie.', 'Завдаток {d} отримано. Дату закріплено за вами.', 'Deposit of {d} received. Your date is secured.'),
    or: l('или', 'albo', 'або', 'or'),
    copy: l('Скопировать', 'Kopiuj', 'Скопіювати', 'Copy'),
    copied: l('Скопировано', 'Skopiowano', 'Скопійовано', 'Copied'),
    payCrewT: l('Оплата у бригады', 'Płatność u ekipy', 'Оплата в бригади', 'Paying the crew'),
    payCrewP: l('Остаток — после переезда: терминал (BLIK, карта) или наличные. Фактура VAT.', 'Resztę płacisz po przeprowadzce: terminal (BLIK, karta) lub gotówka. Faktura VAT.', 'Решту — після переїзду: термінал (BLIK, картка) або готівка. Фактура VAT.', 'You pay the balance after the move: card terminal (BLIK, card) or cash. VAT invoice included.'),
    nowDepositD0: l('Задаток {d} закрепляет дату за вами. Как его оплатить, подскажет менеджер.', 'Zadatek {d} rezerwuje dla Ciebie termin. Jak go wpłacić, powie menedżer.', 'Завдаток {d} закріплює дату за вами. Як його сплатити, підкаже менеджер.', 'A {d} deposit secures your date. Our manager will tell you how to pay it.'),
    nowTodayT: l('Сегодня ваш переезд', 'Dziś Twoja przeprowadzka', 'Сьогодні ваш переїзд', 'Your move is today'),
    nowTodayD: l('Как только бригада выедет, вы увидите это здесь.', 'Gdy tylko ekipa wyjedzie, zobaczysz to tutaj.', 'Щойно бригада виїде, ви побачите це тут.', 'As soon as the crew sets off, you’ll see it here.'),

    /* как подготовиться */
    prepH: l('Как подготовиться', 'Jak się przygotować', 'Як підготуватися', 'How to get ready'),
    prepP: l('Отмечайте сделанное — галочки сохраняются на этом телефоне.', 'Odhaczaj to, co gotowe — zaznaczenia zapisują się na tym telefonie.', 'Позначайте зроблене — позначки зберігаються на цьому телефоні.', 'Tick things off as you go — your ticks are saved on this phone.'),
    prepAll: l('Всё готово. До встречи в день переезда!', 'Wszystko gotowe. Do zobaczenia w dniu przeprowadzki!', 'Усе готово. До зустрічі в день переїзду!', 'All set. See you on moving day!'),
    prep_nopackT: l('Упаковывать ничего не нужно', 'Nie musisz niczego pakować', 'Пакувати нічого не потрібно', 'You don’t need to pack anything'),
    prep_nopackD: l('Коробки, плёнку и скотч привезём с собой. Вещи пусть остаются на своих местах.', 'Kartony, folię i taśmę przywieziemy ze sobą. Rzeczy mogą zostać na swoich miejscach.', 'Коробки, плівку й скотч привеземо із собою. Речі нехай лишаються на своїх місцях.', 'We bring the boxes, wrap and tape. Leave everything where it is.'),
    prep_markT: l('Отметьте, что не упаковывать', 'Oznacz, czego nie pakować', 'Позначте, що не пакувати', 'Mark what shouldn’t be packed'),
    prep_markD: l('То, что остаётся или едет с вами, сложите в одном месте и покажите бригаде.', 'Rzeczy, które zostają albo jadą z Tobą, odłóż w jedno miejsce i pokaż je ekipie.', 'Те, що лишається або їде з вами, складіть в одному місці й покажіть бригаді.', 'Put anything that stays behind or travels with you in one place and show it to the crew.'),
    prep_keepT: l('Документы и ценности — при себе', 'Dokumenty i kosztowności miej przy sobie', 'Документи й цінні речі — при собі', 'Keep documents and valuables with you'),
    prep_keepD: l('Документы, украшения, деньги, лекарства, ключи и зарядки сложите в отдельную сумку — она едет с вами.', 'Dokumenty, biżuterię, gotówkę, leki, klucze i ładowarki spakuj do osobnej torby — pojedzie z Tobą.', 'Документи, прикраси, гроші, ліки, ключі й зарядки складіть в окрему сумку — вона їде з вами.', 'Put documents, jewellery, cash, medicines, keys and chargers in a separate bag that travels with you.'),
    prep_nightT: l('Продумайте первую ночь', 'Pomyśl o pierwszej nocy', 'Подумайте про першу ніч', 'Think about the first night'),
    prep_nightD: l('Постель, полотенца, чайник, зарядки: скажите бригаде — сложим их в коробку с пометкой «Первая ночь», и вы быстро её найдёте.', 'Pościel, ręczniki, czajnik, ładowarki — powiedz ekipie, a spakujemy je do kartonu z oznaczeniem „Pierwsza noc”, żeby łatwo było go znaleźć.', 'Постіль, рушники, чайник, зарядки: скажіть бригаді — складемо їх у коробку з позначкою «Перша ніч», і ви швидко її знайдете.', 'Bedding, towels, kettle, chargers — tell the crew and we’ll pack them in a box marked “First night” so it’s easy to find.'),
    prep_fridgeT: l('Разморозьте холодильник', 'Rozmroź lodówkę', 'Розморозьте холодильник', 'Defrost the fridge'),
    prep_fridgeD: l('Выключите его за 24 часа до переезда и вытрите насухо. Продукты переложите в сумку-холодильник.', 'Wyłącz ją 24 godziny przed przeprowadzką i wytrzyj do sucha. Jedzenie przełóż do torby termicznej.', 'Вимкніть його за 24 години до переїзду й витріть насухо. Продукти перекладіть у термосумку.', 'Switch it off 24 hours before the move and wipe it dry. Put food in a cool bag.'),
    prep_washerT: l('Отключите стиральную машину', 'Odłącz pralkę', 'Від’єднайте пральну машину', 'Disconnect the washing machine'),
    prep_washerD: l('Перекройте воду, отсоедините шланги и слейте остатки воды. То же — с посудомоечной машиной.', 'Zakręć wodę, odłącz węże i spuść resztki wody. To samo zrób ze zmywarką.', 'Перекрийте воду, від’єднайте шланги й злийте залишки води. Те саме — з посудомийною машиною.', 'Turn off the water, disconnect the hoses and drain what’s left. Do the same with the dishwasher.'),
    prep_liftT: l('Лифт и место для буса', 'Winda i miejsce dla busa', 'Ліфт і місце для буса', 'Lift and a parking spot'),
    prep_liftD: l('Спросите у администрации дома, можно ли забронировать лифт и место у подъезда — на обоих адресах. Чем ближе бус ко входу, тем быстрее переезд.', 'Zapytaj administrację budynku, czy można zarezerwować windę i miejsce przy wejściu — pod oboma adresami. Im bliżej wejścia stanie bus, tym szybciej pójdzie przeprowadzka.', 'Запитайте в адміністрації будинку, чи можна забронювати ліфт і місце біля під’їзду — на обох адресах. Що ближче бус до входу, то швидше переїзд.', 'Ask the building manager whether you can reserve the lift and a space by the entrance — at both addresses. The closer the van parks, the quicker the move.'),
    prep_planT: l('Решите, что где будет стоять', 'Zdecyduj, co gdzie stanie', 'Вирішіть, що де стоятиме', 'Decide where things will go'),
    prep_planD: l('Подумайте, куда на новом месте поставить мебель, — расставим её сразу по местам.', 'Pomyśl, gdzie w nowym miejscu ustawić meble — od razu postawimy je na swoje miejsca.', 'Подумайте, куди на новому місці поставити меблі, — одразу розставимо їх по місцях.', 'Think about where the furniture should stand in your new place — we’ll put it there straight away.'),
    prep_listT: l('Проверьте список вещей', 'Sprawdź listę rzeczy', 'Перевірте список речей', 'Check your list of items'),
    prep_listD: l('Вещей стало больше или меньше, чем в оферте? Напишите менеджеру заранее — подготовимся.', 'Rzeczy jest więcej albo mniej niż w ofercie? Napisz wcześniej do menedżera — przygotujemy się.', 'Речей стало більше чи менше, ніж в оферті? Напишіть менеджеру заздалегідь — підготуємося.', 'More or fewer things than in your offer? Message the manager in advance so we can prepare.'),
    prep_boxesT: l('Упакуйте вещи в коробки', 'Spakuj rzeczy do kartonów', 'Спакуйте речі в коробки', 'Pack your things into boxes'),
    prep_boxesD: l('К приезду бригады коробки должны быть закрыты и заклеены скотчем. Одна коробка — не тяжелее 20 кг.', 'Przed przyjazdem ekipy kartony powinny być zamknięte i zaklejone taśmą. Jeden karton — nie cięższy niż 20 kg.', 'До приїзду бригади коробки мають бути закриті й заклеєні скотчем. Одна коробка — не важча за 20 кг.', 'Boxes should be closed and taped before the crew arrives. Keep each box under 20 kg.'),
    prep_labelT: l('Подпишите коробки', 'Opisz kartony', 'Підпишіть коробки', 'Label the boxes'),
    prep_labelD: l('Напишите комнату и что внутри — занесём сразу куда нужно. На хрупком крупно напишите «Хрупкое».', 'Napisz pokój i zawartość — wniesiemy je od razu tam, gdzie trzeba. Na delikatnych rzeczach napisz wyraźnie „Delikatne”.', 'Напишіть кімнату й що всередині — занесемо одразу куди треба. На крихкому великими літерами напишіть «Крихке».', 'Write the room and what’s inside, so we carry each box to the right place. Mark fragile boxes “Fragile” in large letters.'),
    prep_emptyT: l('Освободите шкафы и комоды', 'Opróżnij szafy i komody', 'Звільніть шафи й комоди', 'Empty wardrobes and drawers'),
    prep_emptyD: l('Мебель переносим пустой. Выньте вещи, снимите полки и стёкла, которые могут выпасть.', 'Meble przenosimy puste. Wyjmij rzeczy, zdejmij półki i szyby, które mogłyby wypaść.', 'Меблі переносимо порожніми. Вийміть речі, зніміть полиці та скло, які можуть випасти.', 'We carry furniture empty. Take everything out and remove loose shelves and glass.'),
    prep_pathT: l('Освободите проходы', 'Zrób miejsce w przejściach', 'Звільніть проходи', 'Clear the way'),
    prep_pathD: l('Коридор, прихожая, лестничная площадка: уберите обувь, коврики и всё, что мешает пройти с мебелью.', 'Korytarz, przedpokój, klatka schodowa — schowaj buty, dywaniki i wszystko, co przeszkadza w przejściu z meblami.', 'Коридор, передпокій, сходовий майданчик: приберіть взуття, килимки й усе, що заважає пройти з меблями.', 'Hallway, entrance, landing — move shoes, rugs and anything else that gets in the way of carrying furniture.'),
    prep_readyT: l('Соберите всё до приезда буса', 'Przygotuj wszystko przed przyjazdem busa', 'Зберіть усе до приїзду буса', 'Have everything ready before the van arrives'),
    prep_readyD: l('Бус оплачивается по часам. Если вещи уже упакованы и стоят у выхода, погрузка займёт меньше времени.', 'Za busa płacisz za godziny. Jeśli rzeczy są już spakowane i stoją przy wyjściu, załadunek potrwa krócej.', 'Бус оплачується погодинно. Якщо речі вже спаковані й стоять біля виходу, завантаження триватиме менше.', 'The van is paid by the hour. If your things are packed and waiting by the door, loading takes less time.'),
    prep_helpersT: l('Позовите помощников', 'Poproś kogoś o pomoc', 'Покличте помічників', 'Ask someone to help'),
    prep_helpersD: l('Водитель ведёт бус, а грузите и разгружаете вы. Вдвоём-втроём это быстрее и безопаснее.', 'Kierowca prowadzi busa, a załadunek i rozładunek są po Twojej stronie. We dwie–trzy osoby pójdzie szybciej i bezpieczniej.', 'Водій веде бус, а вантажите й розвантажуєте ви. Удвох-утрьох це швидше й безпечніше.', 'The driver drives the van; loading and unloading is up to you. Two or three people make it quicker and safer.'),
    prep_weightT: l('Закройте и заклейте коробки', 'Zamknij i zaklej kartony', 'Закрийте й заклейте коробки', 'Close and tape your boxes'),
    prep_weightD: l('Каждая — не тяжелее 20 кг: такие удобно носить и ставить друг на друга.', 'Każdy nie cięższy niż 20 kg — takie łatwo nosić i ustawiać jeden na drugim.', 'Кожна — не важча за 20 кг: такі зручно носити й ставити одна на одну.', 'No more than 20 kg each — they’re easier to carry and stack.'),
    prep_wrapT: l('Защитите мебель и технику', 'Zabezpiecz meble i sprzęt', 'Захистіть меблі й техніку', 'Protect furniture and appliances'),
    prep_wrapD: l('Оберните углы и стёкла одеялами, плёнкой или картоном — так вещи не поцарапаются в дороге.', 'Owiń rogi i szyby kocami, folią albo tekturą — dzięki temu nic się nie porysuje w drodze.', 'Обгорніть кути та скло ковдрами, плівкою або картоном — так речі не подряпаються в дорозі.', 'Wrap corners and glass in blankets, film or cardboard so nothing gets scratched on the way.'),

    /* заметка для бригады */
    noteH: l('Заметка для бригады', 'Notatka dla ekipy', 'Нотатка для бригади', 'Note for the crew'),
    noteP: l('Код домофона, подъезд, где можно поставить бус — всё, что поможет бригаде быстро вас найти.', 'Kod do domofonu, klatka, miejsce, gdzie może stanąć bus — wszystko, co pomoże ekipie szybko do Ciebie trafić.', 'Код домофона, під’їзд, де можна поставити бус — усе, що допоможе бригаді швидко вас знайти.', 'Intercom code, which entrance, where the van can park — anything that helps the crew find you quickly.'),
    noteFrom: l('Откуда · {a}', 'Skąd · {a}', 'Звідки · {a}', 'From · {a}'),
    noteTo: l('Куда · {a}', 'Dokąd · {a}', 'Куди · {a}', 'To · {a}'),
    notePhFrom: l('Например: домофон 24, вход со двора', 'Np. domofon 24, wejście od podwórza', 'Наприклад: домофон 24, вхід із двору', 'E.g. intercom 24, entrance from the courtyard'),
    notePhTo: l('Например: бус можно поставить у шлагбаума', 'Np. bus może stanąć przy szlabanie', 'Наприклад: бус можна поставити біля шлагбаума', 'E.g. the van can park by the barrier'),
    noteSave: l('Сохранить заметку', 'Zapisz notatkę', 'Зберегти нотатку', 'Save note'),
    noteOk: l('Сохранено в {t}. Бригада увидит заметку.', 'Zapisano o {t}. Ekipa zobaczy notatkę.', 'Збережено о {t}. Бригада побачить нотатку.', 'Saved at {t}. The crew will see your note.'),
    noteYours: l('Ваша заметка: {n}', 'Twoja notatka: {n}', 'Ваша нотатка: {n}', 'Your note: {n}'),
    noteClosed: l('Переезд уже начался, поэтому заметку изменить нельзя. Скажите бригаде на месте.', 'Przeprowadzka już się zaczęła, więc notatki nie można zmienić. Powiedz ekipie na miejscu.', 'Переїзд уже почався, тому нотатку змінити не можна. Скажіть бригаді на місці.', 'The move has already started, so the note can’t be changed. Please tell the crew in person.'),

    /* коробки: поиск и распаковка */
    boxSearch: l('Поиск по коробкам', 'Szukaj w kartonach', 'Пошук у коробках', 'Search your boxes'),
    boxSearchPh: l('Что ищете? Например, чайник', 'Czego szukasz? Np. czajnik', 'Що шукаєте? Наприклад, чайник', 'What are you looking for? E.g. kettle'),
    boxNone: l('Ничего не нашли. Попробуйте другое слово.', 'Nic nie znaleźliśmy. Spróbuj innego słowa.', 'Нічого не знайшли. Спробуйте інше слово.', 'Nothing found. Try a different word.'),
    unpOf: l('Распаковано {a} из {b}', 'Rozpakowane: {a} z {b}', 'Розпаковано {a} з {b}', 'Unpacked: {a} of {b}'),
    unpP: l('Отмечайте распакованные коробки — сразу видно, что осталось.', 'Odhaczaj rozpakowane kartony — od razu widać, co zostało.', 'Позначайте розпаковані коробки — одразу видно, що залишилося.', 'Tick off boxes as you unpack them, so you can see what’s left.'),
    unpAll: l('Все коробки распакованы. С новосельем!', 'Wszystkie kartony rozpakowane. Miłego mieszkania!', 'Усі коробки розпаковано. З новосіллям!', 'Every box is unpacked. Enjoy your new home!'),
    unpMark: l('Отметить: распаковано', 'Oznacz jako rozpakowany', 'Позначити: розпаковано', 'Mark as unpacked'),
    unpUndo: l('Вернуть: ещё не распакована', 'Cofnij: jeszcze nierozpakowany', 'Повернути: ще не розпакована', 'Undo: not unpacked yet'),
    openFirst: l('Откройте первой', 'Otwórz najpierw', 'Відкрийте першою', 'Open first'),
    bt_unpacked: l('Распакована', 'Rozpakowany', 'Розпакована', 'Unpacked'),
    errUnpack: l('Эту коробку ещё не привезли — отметить можно после выгрузки.', 'Ten karton jeszcze nie dojechał — oznaczysz go po rozładunku.', 'Цю коробку ще не привезли — позначити можна після вивантаження.', 'This box hasn’t arrived yet — you can tick it off once it’s unloaded.'),

    /* протокол приёмки */
    protH: l('Протокол приёмки', 'Protokół odbioru', 'Протокол приймання', 'Handover report'),
    protP: l('Что сделано, оплаты и ваша подпись — одним документом. Можно распечатать или сохранить в PDF.', 'Co zostało zrobione, płatności i Twój podpis — w jednym dokumencie. Możesz go wydrukować albo zapisać jako PDF.', 'Що зроблено, оплати й ваш підпис — одним документом. Можна надрукувати або зберегти в PDF.', 'What was done, payments and your signature — in one document. You can print it or save it as a PDF.'),
    protOpen: l('Открыть протокол', 'Otwórz protokół', 'Відкрити протокол', 'Open the report'),
    protPrint: l('Распечатать или сохранить PDF', 'Drukuj lub zapisz PDF', 'Надрукувати або зберегти PDF', 'Print or save as PDF'),
    protBack: l('Назад к переезду', 'Wróć do przeprowadzki', 'Назад до переїзду', 'Back to your move'),
    protErrP: l('Не получилось открыть протокол. Попробуйте ещё раз.', 'Nie udało się otworzyć protokołu. Spróbuj ponownie.', 'Не вдалося відкрити протокол. Спробуйте ще раз.', 'Couldn’t open the report. Please try again.'),
    protWaitP: l('Протокол появится после приёмки работы.', 'Protokół pojawi się po odbiorze prac.', 'Протокол з’явиться після приймання роботи.', 'The report will be available after the handover.'),
    pr_date: l('Дата переезда', 'Data przeprowadzki', 'Дата переїзду', 'Move date'),
    pr_at: l('Работа принята', 'Odbiór prac', 'Роботу прийнято', 'Handover'),
    pr_client: l('Клиент', 'Klient', 'Клієнт', 'Client'),
    pr_pkg: l('Пакет', 'Pakiet', 'Пакет', 'Package'),
    pr_steps: l('Ход работ', 'Przebieg prac', 'Перебіг робіт', 'Timeline'),
    pr_boxesV: l('Доставлено {a} из {b}', 'Dostarczono {a} z {b}', 'Доставлено {a} з {b}', 'Delivered: {a} of {b}'),
    pr_extras: l('Дополнительные работы с вашим согласием', 'Dodatkowe prace za Twoją zgodą', 'Додаткові роботи з вашої згоди', 'Extra work you approved'),
    pr_payments: l('Платежи', 'Wpłaty', 'Платежі', 'Payments received'),
    pr_remarks: l('Замечания', 'Uwagi', 'Зауваження', 'Remarks'),
    pr_noRemarks: l('Замечаний нет.', 'Brak uwag.', 'Зауважень немає.', 'No remarks.'),
    pr_sign: l('Подпись клиента', 'Podpis klienta', 'Підпис клієнта', 'Client’s signature'),
    pr_noSign: l('Подпись не сохранена.', 'Podpis nie został zapisany.', 'Підпис не збережено.', 'No signature on file.'),
    pr_note: l('Комментарий при приёмке', 'Komentarz przy odbiorze', 'Коментар під час приймання', 'Comment at handover'),
    pr_done: l('сделано', 'wykonano', 'зроблено', 'done'),
    pk2_deposit: l('Задаток', 'Zadatek', 'Завдаток', 'Deposit'),
    pk2_final: l('Оплата переезда', 'Płatność za przeprowadzkę', 'Оплата переїзду', 'Payment for the move'),
    pk2_extra: l('Дополнительные работы', 'Dodatkowe prace', 'Додаткові роботи', 'Extra work'),
    pk2_refund: l('Возврат', 'Zwrot', 'Повернення', 'Refund'),
    via_link: l('согласовано онлайн', 'zaakceptowano online', 'погоджено онлайн', 'approved online'),
    via_signature: l('подпись на месте', 'podpis na miejscu', 'підпис на місці', 'signed on site'),
    via_phone: l('согласовано по телефону', 'uzgodniono telefonicznie', 'погоджено телефоном', 'agreed by phone'),

    /* оценка → отзыв или «что не так» */
    reviewP: l('Рады, что всё понравилось. Если найдётся минута, оставьте отзыв в Google — он помогает другим выбрать, с кем переезжать.', 'Cieszymy się, że wszystko się udało. Jeśli znajdziesz chwilę, zostaw opinię w Google — pomaga innym wybrać firmę do przeprowadzki.', 'Раді, що все сподобалося. Якщо знайдете хвилинку, залиште відгук у Google — він допомагає іншим обрати, з ким переїжджати.', 'We’re glad it went well. If you have a minute, please leave a Google review — it helps others choose who to move with.'),
    reviewBtn: l('Оставить отзыв в Google', 'Zostaw opinię w Google', 'Залишити відгук у Google', 'Leave a Google review'),
    rateGoodP: l('Рады, что всё понравилось.', 'Cieszymy się, że wszystko się udało.', 'Раді, що все сподобалося.', 'We’re glad it went well.'),
    rateBadP: l('Жаль, что не всё прошло как надо. Расскажите, что не так, — мы разберёмся.', 'Przykro nam, że nie wszystko poszło jak trzeba. Napisz, co było nie tak — wyjaśnimy to.', 'Шкода, що не все пройшло як слід. Розкажіть, що не так, — ми розберемося.', 'We’re sorry it didn’t all go as it should. Tell us what went wrong and we’ll look into it.'),
    rateBadBtn: l('Расскажите, что не так', 'Napisz, co poszło nie tak', 'Розкажіть, що не так', 'Tell us what went wrong'),
    rateBadSent: l('Ваше сообщение о проблеме у нас — статус ниже.', 'Twoje zgłoszenie jest już u nas — status znajdziesz niżej.', 'Ваше повідомлення про проблему в нас — статус нижче.', 'We’ve got your report — you can see its status below.'),
    rateEdit: l('Изменить оценку', 'Zmień ocenę', 'Змінити оцінку', 'Change rating'),

    /* сообщение о проблеме (рекламация) */
    claimH: l('Что-то не так?', 'Coś jest nie tak?', 'Щось не так?', 'Something not right?'),
    claimP: l('Повреждение, опоздание, не хватает вещи — напишите нам. Ответ появится здесь.', 'Uszkodzenie, spóźnienie, brakuje jakiejś rzeczy — napisz do nas. Odpowiedź pojawi się tutaj.', 'Пошкодження, запізнення, бракує якоїсь речі — напишіть нам. Відповідь з’явиться тут.', 'Damage, a delay, something missing — let us know. Our reply will appear here.'),
    claimBtn: l('Сообщить о проблеме', 'Zgłoś problem', 'Повідомити про проблему', 'Report a problem'),
    claimMore: l('Сообщить ещё об одной проблеме', 'Zgłoś kolejny problem', 'Повідомити ще про одну проблему', 'Report another problem'),
    claimKindL: l('Что случилось', 'Co się stało', 'Що сталося', 'What happened'),
    ck_damage: l('Повреждение', 'Uszkodzenie', 'Пошкодження', 'Damage'),
    ck_delay: l('Опоздание', 'Spóźnienie', 'Запізнення', 'Delay'),
    ck_other: l('Другое', 'Inne', 'Інше', 'Something else'),
    claimText: l('Опишите подробнее', 'Opisz dokładniej', 'Опишіть докладніше', 'Tell us more'),
    claimTextPh: l('Что произошло и с какой вещью', 'Co się stało i której rzeczy dotyczy', 'Що сталося і з якою річчю', 'What happened and which item it concerns'),
    claimPhotos: l('Фото (до 5)', 'Zdjęcia (do 5)', 'Фото (до 5)', 'Photos (up to 5)'),
    claimAdd: l('Добавить фото', 'Dodaj zdjęcie', 'Додати фото', 'Add a photo'),
    claimNeed: l('Опишите, что случилось, — хотя бы в двух словах.', 'Opisz, co się stało — chociaż w kilku słowach.', 'Опишіть, що сталося, — хоча б кількома словами.', 'Please describe what happened, even briefly.'),
    claimOk: l('Мы получили ваше сообщение. Разберёмся и ответим здесь.', 'Otrzymaliśmy Twoje zgłoszenie. Wyjaśnimy sprawę i odpowiemy tutaj.', 'Ми отримали ваше повідомлення. Розберемося й відповімо тут.', 'We’ve received your report. We’ll look into it and reply here.'),
    claimUntil: l('Сообщить о проблеме можно до {d}.', 'Problem możesz zgłosić do {d}.', 'Повідомити про проблему можна до {d}.', 'You can report a problem until {d}.'),
    claimClosedP: l('Срок для сообщений о проблемах по этому переезду закончился. Если что-то нужно — напишите менеджеру.', 'Termin na zgłoszenia do tej przeprowadzki już minął. Jeśli czegoś potrzebujesz, napisz do menedżera.', 'Термін для повідомлень про проблеми щодо цього переїзду минув. Якщо щось потрібно — напишіть менеджеру.', 'The time for reporting problems with this move has passed. If you need anything, message the manager.'),
    cst_new: l('получили', 'otrzymaliśmy', 'отримали', 'received'),
    cst_work: l('разбираемся', 'wyjaśniamy', 'розбираємося', 'looking into it'),
    cst_done: l('решено', 'rozwiązane', 'вирішено', 'resolved'),
    claimReply: l('Ответ MELBUS', 'Odpowiedź MELBUS', 'Відповідь MELBUS', 'Reply from MELBUS'),
    claimWait: l('Ответим здесь, как только разберёмся.', 'Odpowiemy tutaj, gdy tylko wyjaśnimy sprawę.', 'Відповімо тут, щойно розберемося.', 'We’ll reply here as soon as we’ve looked into it.'),
    phUp: l('Загружаем фото…', 'Wysyłamy zdjęcie…', 'Завантажуємо фото…', 'Uploading photo…'),
    phBad: l('Не получилось добавить это фото. Попробуйте другое.', 'Nie udało się dodać tego zdjęcia. Spróbuj innego.', 'Не вдалося додати це фото. Спробуйте інше.', 'Couldn’t add that photo. Please try another one.'),
    phMax: l('Можно добавить до 5 фото.', 'Możesz dodać do 5 zdjęć.', 'Можна додати до 5 фото.', 'You can add up to 5 photos.'),
    phOff: l('Фото сейчас не загрузить. Отправьте без фото — менеджер свяжется с вами.', 'Teraz nie da się wysłać zdjęć. Wyślij zgłoszenie bez nich — menedżer skontaktuje się z Tobą.', 'Фото зараз не завантажити. Надішліть без фото — менеджер зв’яжеться з вами.', 'Photos can’t be uploaded right now. Send your report without them and our manager will get in touch.'),
    phRemove: l('Убрать фото {n}', 'Usuń zdjęcie {n}', 'Прибрати фото {n}', 'Remove photo {n}'),
    phN: l('Фото {n}', 'Zdjęcie {n}', 'Фото {n}', 'Photo {n}'),
    errClaimLimit: l('Сегодня вы уже отправили несколько сообщений о проблеме. Напишите менеджеру или попробуйте завтра.', 'Dziś wysłano już kilka zgłoszeń. Napisz do menedżera albo spróbuj jutro.', 'Сьогодні ви вже надіслали кілька повідомлень про проблему. Напишіть менеджеру або спробуйте завтра.', 'You’ve already sent several reports today. Message the manager or try again tomorrow.'),
  };

  /* адреса сайта по языкам (главная и «Цены и расчёт») */
  const HOME = { pl: '/', en: '/en/', ru: '/ru/', uk: '/uk/' };
  const PRICING = { pl: '/cennik/', en: '/en/pricing/', ru: '/ru/ceny/', uk: '/uk/tsiny/' };

  let cur = 'pl';
  const missing = new Set();
  const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? String(v[k]) : m)) : s);
  /** перевод по ключу; v — подстановки */
  const t = (key, v, lang = cur) => {
    const rec = L[key];
    if (!rec) { missing.add(key); return key; }
    return fill(rec[lang] || rec.pl, v);
  };
  /** форма множественного числа: plural(5, 'boxesN') → «kartonów» */
  const plural = (n, key, lang = cur) => {
    const forms = t(key, null, lang).split('|');
    let cat = 'other';
    try { cat = new Intl.PluralRules(lang === 'uk' ? 'uk' : lang).select(n); } catch (e) { /* старый браузер */ }
    if (lang === 'en') return forms[cat === 'one' ? 0 : 1] || forms[0];
    return forms[{ one: 0, few: 1, many: 2 }[cat] ?? 2] || forms[forms.length - 1];
  };

  window.MT = { L, t, plural, HOME, PRICING, missing, setLang: (x) => { cur = x; }, get lang() { return cur; } };
})();
