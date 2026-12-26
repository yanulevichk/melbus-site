/**
 * Единый источник правды о бренде.
 * Логотип, цвета и контакты меняются ЗДЕСЬ — и обновляются по всему сайту.
 * Всё, что помечено TODO, — заглушки до утверждения.
 */
export const brand = {
  name: 'MELBUS',
  // Реквизиты (JDG, CEIDG) — от владельца 14.11.2026; населённый пункт для 05-090 — по справочникам (Falenty Duże, gm. Raszyn)
  legal: {
    company: 'MELBUS Edhar Lekh',
    address: 'ul. Źródlana 40, 05-090 Falenty Duże',
    nip: '1133069416',
  },
  // Контакты: пусто = на сайте НЕ показываем (ни выдуманных номеров, ни чужих адресов). Владелец даст телефон и e-mail —
  // вписать сюда, и они появятся в шапке, подвале, нижней панели телефона, на «Контактах» и в разметке для Google.
  contact: {
    phone: '',        // как показывать: '+48 500 100 200'
    phoneHref: '',    // для ссылки: '+48500100200'
    whatsapp: '',     // только цифры: '48500100200'
    telegram: '',     // имя без @
    email: '',        // после регистрации домена
  },
  area: 'Warszawa + 100 km',
  hours: '7 / 7',
  facts: {
    years: 5, // «5+ лет в логистике»
  },
  site: 'https://melbus.pl', // TODO: финальный домен
} as const;

export type Brand = typeof brand;
const c: { phone: string; whatsapp: string; telegram: string; email: string } = brand.contact;
/** что из контактов уже задано (пустое на сайте скрыто) */
export const has = { phone: !!c.phone, whatsapp: !!c.whatsapp, telegram: !!c.telegram, email: !!c.email };
