import ru from './ru.json';
import en from './en.json';
import uz from './uz.json';

export const DICTS = { ru, en, uz };

export const LANGS = [
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'uz', label: "O'zbekcha", flag: '🇺🇿' },
];

/** Язык по language_code из Telegram. */
export function detectLang(code) {
  const c = (code || '').toLowerCase();
  if (c.startsWith('uz')) return 'uz';
  if (['ru', 'be', 'kk', 'ky', 'tg', 'uk'].some((p) => c.startsWith(p))) return 'ru';
  return c ? 'en' : 'ru';
}

/**
 * t('rel.inDays', { n: 5 }) → «Через 5 дней».
 * Значение-объект — формы множественного числа; {days} подставляет нужную форму слова «день».
 */
export function translate(lang, key, params = {}) {
  const dict = DICTS[lang] || DICTS.ru;
  let value = dict[key] ?? DICTS.ru[key] ?? key;
  if (typeof value === 'object') {
    const form = new Intl.PluralRules(lang).select(params.n ?? 0);
    value = value[form] ?? value.other;
  }
  return value.replace(/\{(\w+)\}/g, (match, name) => {
    if (name === 'days' && params.days == null && params.n != null) return translate(lang, 'days', { n: params.n });
    return params[name] != null ? String(params[name]) : match;
  });
}

export const makeT = (lang) => (key, params) => translate(lang, key, params);

export const categoryName = (category, lang) => category?.name || translate(lang, `cat.${category?.id}`);
export const accountName = (account, lang) => account?.name || translate(lang, `acc.${account?.id}`);

/** Текст ошибки бизнес-логики. */
export function errorText(error, lang) {
  const key = `error.${error?.code}`;
  return (DICTS[lang] || DICTS.ru)[key] ? translate(lang, key, error.params) : translate(lang, 'error.unknown');
}
