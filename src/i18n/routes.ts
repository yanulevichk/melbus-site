/**
 * Таблица маршрутов: один ключ страницы → свой адрес на каждом языке.
 * Все 4 языка включены. PL — основной (без префикса): «/», RU — /ru/, UA — /uk/, EN — /en/.
 */
import { serviceSlug } from '../data/services';
import { areaPrefix } from '../data/areas';

export type Locale = 'ru' | 'pl' | 'uk' | 'en';

/** порядок = порядок в переключателе языков (владелец 19.11.2026: PL · EN · RU · UA) */
export const locales: Record<Locale, { label: string; name: string; htmlLang: string; prefix: string; enabled: boolean }> = {
  pl: { label: 'PL', name: 'Polski', htmlLang: 'pl', prefix: '', enabled: true },
  en: { label: 'EN', name: 'English', htmlLang: 'en', prefix: '/en', enabled: true },
  ru: { label: 'RU', name: 'Русский', htmlLang: 'ru', prefix: '/ru', enabled: true },
  uk: { label: 'UA', name: 'Українська', htmlLang: 'uk', prefix: '/uk', enabled: true },
};

export const enabledLocales = (Object.keys(locales) as Locale[]).filter((l) => locales[l].enabled);

export type PageKey =
  | 'home' | 'services' | 'pricing' | 'calculator' | 'quote' | 'guarantee' | 'how'
  | 'about' | 'faq' | 'contact' | 'terms' | 'privacy' | 'cookies' | 'complaints' | 'lux'
  | 'areas' | 'offer' | 'cost' | `service:${string}` | `area:${string}`;

/** слаги страниц; '' = главная языка */
export const slugs: Record<string, Partial<Record<Locale, string>>> = {
  home:       { ru: '', pl: '', uk: '', en: '' },
  services:   { ru: 'uslugi', pl: 'uslugi', uk: 'poslugy', en: 'services' },
  pricing:    { ru: 'ceny', pl: 'cennik', uk: 'tsiny', en: 'pricing' },
  calculator: { ru: 'kalkulyator', pl: 'kalkulator', uk: 'kalkulyator', en: 'calculator' },
  quote:      { ru: 'zayavka', pl: 'wycena', uk: 'zayavka', en: 'quote' },
  guarantee:  { ru: 'garantiya-ceny', pl: 'gwarancja-stalej-ceny', uk: 'garantiya-tsiny', en: 'fixed-price-guarantee' },
  how:        { ru: 'kak-my-rabotaem', pl: 'jak-pracujemy', uk: 'yak-my-pratsyuyemo', en: 'how-we-work' },
  about:      { ru: 'o-nas', pl: 'o-nas', uk: 'pro-nas', en: 'about' },
  faq:        { ru: 'voprosy', pl: 'faq', uk: 'pytannya', en: 'faq' },
  contact:    { ru: 'kontakty', pl: 'kontakt', uk: 'kontakty', en: 'contact' },
  terms:      { ru: 'reglament', pl: 'regulamin', uk: 'reglament', en: 'terms' },
  privacy:    { ru: 'konfidencialnost', pl: 'polityka-prywatnosci', uk: 'konfidentsiynist', en: 'privacy' },
  cookies:    { ru: 'cookies', pl: 'cookies', uk: 'cookies', en: 'cookies' },
  complaints: { ru: 'reklamacii', pl: 'reklamacje', uk: 'reklamatsii', en: 'complaints' },
  areas:      { ru: 'rayony', pl: 'gdzie-dzialamy', uk: 'rayony', en: 'areas' },
  // 26.12.2026: статья под вопрос «сколько стоит переезд в Варшаве» (views/Guide.astro)
  cost:       { ru: 'skolko-stoit-pereezd-v-varshave', pl: 'ile-kosztuje-przeprowadzka-warszawa', uk: 'skilky-koshtuye-pereyizd-u-varshavi', en: 'moving-cost-warsaw' },
  offer:      { ru: 'oferta', pl: 'oferta', uk: 'oferta', en: 'offer' }, // оферта по ссылке (noindex)
  lux:        { ru: 'lux', pl: 'lux', uk: 'lux', en: 'lux' }, // копия главной (noindex): люкс-версия стала главной 12.11.2026
};

export function href(locale: Locale, key: PageKey): string {
  const p = locales[locale].prefix;
  if (key.startsWith('area:')) return `${p}/${areaPrefix[locale]}-${key.slice(5)}/`;
  if (key.startsWith('service:')) {
    return `${p}/${slugs.services[locale]}/${serviceSlug(key.slice(8), locale)}/`;
  }
  const s = slugs[key]?.[locale] ?? '';
  return s ? `${p}/${s}/` : `${p}/` || '/';
}
