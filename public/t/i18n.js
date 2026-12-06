/*
 * MELBUS — тексты кабинета клиента /t/ и страницы коробки /b/ (06.12.2026).
 * Правило проекта: каждая запись — сразу 4 языка { ru, pl, uk, en }. Меняем фразу — меняем на всех языках.
 * Подстановки: {name} {id} {pkg} {w} {t} {n} {u} {a} {b} {p} {d} {title} {from} {to} {names} {c}.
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
    nowDepositD: l('Задаток {d} закрепляет дату за вами. Мы напишем, как его оплатить.', 'Zadatek {d} rezerwuje dla Ciebie termin. Napiszemy, jak go wpłacić.', 'Завдаток {d} закріплює дату за вами. Ми напишемо, як його сплатити.', 'A {d} deposit secures your date. We’ll message you how to pay it.'),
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
    rowDue: l('К оплате', 'Do zapłaty', 'До сплати', 'To pay'),
    payNote: l('Остаток — после переезда, терминал у бригады: BLIK, карта или наличные. Фактура VAT.', 'Resztę płacisz po przeprowadzce — ekipa ma terminal: BLIK, karta lub gotówka. Faktura VAT.', 'Решту — після переїзду, термінал у бригади: BLIK, картка або готівка. Фактура VAT.', 'You pay the balance after the move — the crew has a card terminal: BLIK, card or cash. VAT invoice included.'),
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
  };

  /* адреса сайта по языкам (главная и «Цены и расчёт») */
  const HOME = { pl: '/', en: '/en/', ru: '/ru/', uk: '/uk/' };
  const PRICING = { pl: '/cennik/', en: '/en/pricing/', ru: '/ru/ceny/', uk: '/uk/tsiny/' };

  let cur = 'pl';
  const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? String(v[k]) : m)) : s);
  /** перевод по ключу; v — подстановки */
  const t = (key, v, lang = cur) => {
    const rec = L[key];
    if (!rec) return key;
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

  window.MT = { L, t, plural, HOME, PRICING, setLang: (x) => { cur = x; }, get lang() { return cur; } };
})();
