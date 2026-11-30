/**
 * Деньги храним целыми числами в «минимальных единицах»: 1 = 0.01 валюты.
 * 4 000 000 UZS → 400 000 000. Так нет ошибок округления (0.1 + 0.2)
 * и смена валюты не ломает суммы (масштаб у всех валют одинаковый).
 */
export const SCALE = 100;

/** fraction — сколько знаков после запятой показывать. */
export const CURRENCIES = {
  UZS: { fraction: 0 },
  USD: { fraction: 2 },
  RUB: { fraction: 2 },
};

const LOCALES = { ru: 'ru-RU', en: 'en-US', uz: 'ru-RU' };
export const localeFor = (lang) => LOCALES[lang] || 'ru-RU';

const fractionOf = (currency) => CURRENCIES[currency]?.fraction ?? 2;

export function toMinor(major) {
  const n = Number(major);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * SCALE);
}

export const toMajor = (minor) => minor / SCALE;

/** Округление под валюту: для UZS — до целых сумов. mode: 'round' | 'floor'. */
export function roundForCurrency(minor, currency = 'UZS', mode = 'round') {
  const step = 10 ** (2 - Math.min(2, fractionOf(currency)));
  const fn = mode === 'floor' ? Math.floor : Math.round;
  return fn(minor / step) * step;
}

/** 400000000 → "4 000 000 UZS". sign: true → "+" перед положительными. */
export function formatMoney(minor, currency = 'UZS', lang = 'ru', { sign = false } = {}) {
  if (minor == null || Number.isNaN(minor)) return '—';
  const rounded = roundForCurrency(minor, currency);
  const hasCents = fractionOf(currency) > 0 && rounded % SCALE !== 0;
  const digits = hasCents ? fractionOf(currency) : 0;
  const text = new Intl.NumberFormat(localeFor(lang), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.abs(rounded) / SCALE);
  const prefix = rounded < 0 ? '−' : sign && rounded > 0 ? '+' : '';
  return `${prefix}${text} ${currency}`;
}

/** Короткий вид для плиток: 1 250 000 → "1,3M", 35 000 → "35K". */
export function formatShort(minor, currency = '', lang = 'ru') {
  const major = Math.abs(minor) / SCALE;
  let value = major;
  let suffix = '';
  if (major >= 1e6) { value = major / 1e6; suffix = 'M'; }
  else if (major >= 1e3) { value = major / 1e3; suffix = 'K'; }
  const text = new Intl.NumberFormat(localeFor(lang), { maximumFractionDigits: value >= 100 ? 0 : 1 }).format(value);
  return `${minor < 0 ? '−' : ''}${text}${suffix}${currency ? ' ' + currency : ''}`;
}

/**
 * Разбор суммы, введённой текстом. Понимает пробелы, и запятую, и точку как
 * десятичный разделитель («1,5» = «1.5» — раньше на узбекском «1,5» превращалось в 15).
 * Ровно 3 цифры после разделителя считаются тысячами: «1,500» = 1500.
 * Возвращает сумму в минимальных единицах или null.
 */
export function parseAmount(text, currency = 'UZS') {
  if (text == null) return null;
  const s = String(text).replace(/[\s  ]/g, '');
  if (s === '') return null;
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  let intPart = s;
  let frac = '';
  if (lastSep >= 0) {
    intPart = s.slice(0, lastSep).replace(/[.,]/g, '');
    frac = s.slice(lastSep + 1);
    if (frac.length === 3) { intPart += frac; frac = ''; }
  }
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(frac) || frac.length > 2) return null;
  if (intPart === '' && frac === '') return null;
  const minor = Number(intPart || '0') * SCALE + Number((frac + '00').slice(0, 2));
  return roundForCurrency(minor, currency);
}

export const isValidAmount = (minor) => Number.isInteger(minor) && minor > 0;
