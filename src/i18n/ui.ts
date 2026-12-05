/** Общие подписи интерфейса — каждая сразу на 4 языках (см. text.ts). */
import type { L } from './text';

export const ui = {
  nav: {
    services: { ru: 'Услуги', pl: 'Usługi', uk: 'Послуги', en: 'Services' },
    pricing: { ru: 'Цены и расчёт', pl: 'Cennik i wycena', uk: 'Ціни й розрахунок', en: 'Prices and quote' },
    how: { ru: 'Как мы работаем', pl: 'Jak pracujemy', uk: 'Як ми працюємо', en: 'How we work' },
    guarantee: { ru: 'Гарантия цены', pl: 'Gwarancja ceny', uk: 'Гарантія ціни', en: 'Price guarantee' },
    about: { ru: 'О нас', pl: 'O nas', uk: 'Про нас', en: 'About us' },
    contact: { ru: 'Контакты', pl: 'Kontakt', uk: 'Контакти', en: 'Contact' },
    faq: { ru: 'Вопросы и ответы', pl: 'Pytania i odpowiedzi', uk: 'Питання й відповіді', en: 'FAQ' },
  },
  cta: {
    price: { ru: 'Рассчитать цену', pl: 'Oblicz cenę', uk: 'Розрахувати ціну', en: 'Get a price' },
    video: { ru: 'Отправить видео', pl: 'Wyślij wideo', uk: 'Надіслати відео', en: 'Send a video' },
    call: { ru: 'Позвонить', pl: 'Zadzwoń', uk: 'Подзвонити', en: 'Call' },
    whatsapp: { ru: 'WhatsApp', pl: 'WhatsApp', uk: 'WhatsApp', en: 'WhatsApp' },
    writeWhatsapp: { ru: 'Написать в WhatsApp', pl: 'Napisz na WhatsApp', uk: 'Написати у WhatsApp', en: 'Message us on WhatsApp' },
    quote: { ru: 'Получить цену', pl: 'Otrzymaj wycenę', uk: 'Отримати ціну', en: 'Get a quote' },
    menu: { ru: 'Меню', pl: 'Menu', uk: 'Меню', en: 'Menu' },
    close: { ru: 'Закрыть', pl: 'Zamknij', uk: 'Закрити', en: 'Close' },
  },
  a11y: {
    home: { ru: 'главная', pl: 'strona główna', uk: 'головна', en: 'home' },
    mainNav: { ru: 'Основное меню', pl: 'Menu główne', uk: 'Головне меню', en: 'Main menu' },
    quick: { ru: 'Быстрые действия', pl: 'Szybkie akcje', uk: 'Швидкі дії', en: 'Quick actions' },
    skip: { ru: 'Перейти к содержанию', pl: 'Przejdź do treści', uk: 'Перейти до вмісту', en: 'Skip to content' },
    langs: { ru: 'Язык', pl: 'Język', uk: 'Мова', en: 'Language' },
  },
  footer: {
    note: { ru: 'Переезды квартир, домов и офисов по Варшаве, Польше и ЕС.', pl: 'Przeprowadzki mieszkań, domów i biur w Warszawie, w Polsce i w UE.', uk: 'Переїзди квартир, будинків і офісів Варшавою, Польщею та ЄС.', en: 'Flat, house and office moves in Warsaw, across Poland and the EU.' },
    company: { ru: 'Компания', pl: 'Firma', uk: 'Компанія', en: 'Company' },
    docs: { ru: 'Документы', pl: 'Dokumenty', uk: 'Документи', en: 'Documents' },
    terms: { ru: 'Регламент', pl: 'Regulamin', uk: 'Регламент', en: 'Terms' },
    privacy: { ru: 'Политика конфиденциальности', pl: 'Polityka prywatności', uk: 'Політика конфіденційності', en: 'Privacy policy' },
    cookies: { ru: 'Cookies', pl: 'Cookies', uk: 'Cookies', en: 'Cookies' },
    complaints: { ru: 'Рекламации', pl: 'Reklamacje', uk: 'Рекламації', en: 'Complaints' },
    // 05.12.2026: плашки «Визуализация» на картинках убраны (владелец); одно пояснение — здесь, в подвале (прозрачность ИИ, EU AI Act ст. 50)
    ai: { ru: 'Часть фото и видео на сайте создана с помощью ИИ.', pl: 'Część zdjęć i filmów na stronie powstała z pomocą AI.', uk: 'Частину фото й відео на сайті створено за допомогою ШІ.', en: 'Some photos and videos on this site were created with AI.' },
  },
  aiLabel: { ru: 'Визуализация', pl: 'Wizualizacja', uk: 'Візуалізація', en: 'Visualisation' },
  cursorOpen: { ru: 'Открыть', pl: 'Otwórz', uk: 'Відкрити', en: 'Open' },
  cursorWatch: { ru: 'Смотреть', pl: 'Zobacz', uk: 'Дивитися', en: 'Watch' },
  svcAi: { ru: 'Картинки — визуализация, созданная ИИ.', pl: 'Obrazy to wizualizacje stworzone przez AI.', uk: 'Зображення — візуалізація, створена ШІ.', en: 'Images are AI-generated visualisations.' },
  sceneSoon: { ru: 'Здесь будет сцена', pl: 'Tu pojawi się scena', uk: 'Тут буде сцена', en: 'Scene coming soon' },
  ctaBand: {
    title: { ru: 'Нужно перевезти вещи?<br>Узнайте цену', pl: 'Musisz przewieźć rzeczy?<br>Sprawdź cenę', uk: 'Потрібно перевезти речі?<br>Дізнайтеся ціну', en: 'Need to move your things?<br>Get a price' },
    lead: { ru: 'Отметьте вещи в форме за пару минут или пришлите видео — цена будет фиксированной.', pl: 'Zaznacz rzeczy w formularzu w kilka minut albo wyślij wideo — cena będzie stała.', uk: 'Позначте речі у формі за кілька хвилин або надішліть відео — ціна буде фіксованою.', en: 'Tick off your things in the form in a couple of minutes or send a video — the price will be fixed.' },
  },
  notFound: {
    title: { ru: 'Страница не найдена', pl: 'Nie znaleziono strony', uk: 'Сторінку не знайдено', en: 'Page not found' },
    eyebrow: { ru: 'Ошибка 404', pl: 'Błąd 404', uk: 'Помилка 404', en: 'Error 404' },
    h1: { ru: 'Страница<br />не найдена', pl: 'Nie ma<br />takiej strony', uk: 'Сторінку<br />не знайдено', en: 'Page<br />not found' },
    lead: { ru: 'Вернитесь на главную.', pl: 'Wróć na stronę główną.', uk: 'Поверніться на головну.', en: 'Go back to the home page.' },
    home: { ru: 'На главную', pl: 'Na stronę główną', uk: 'На головну', en: 'Back to homepage' },
  },
} satisfies Record<string, L | Record<string, L>>;
