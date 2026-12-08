import { CURRENCIES, SCALE, localeFor, toMinor } from '../domain/money.js';

/**
 * Состояние поля «Сумма». Набирают обычной клавиатурой телефона, здесь — разбор и пробелы между тысячами.
 *   int   — цифры целой части ('1250000')
 *   frac  — null (запятой нет) | '' | '5' | '50' — копейки, только для USD/RUB
 *   fresh — сумма подставлена заранее (план, шаблон): первая цифра заменяет её, а не дописывается
 *           («Телефон 50 000» → набрал 55000 → 55 000, без стирания).
 */
export const EMPTY = Object.freeze({ int: '', frac: null, fresh: false });
export const MAX_INT_DIGITS = 12;

const fraction = (currency) => CURRENCIES[currency]?.fraction ?? 2;
export const hasCents = (currency) => fraction(currency) > 0;

export function inputFromMinor(minor, currency = 'UZS', { fresh = true } = {}) {
  if (!Number.isFinite(minor) || minor <= 0) return EMPTY;
  const int = String(Math.floor(minor / SCALE));
  const cents = minor % SCALE;
  if (!cents || !hasCents(currency)) return { int, frac: null, fresh };
  return { int, frac: String(cents).padStart(2, '0').replace(/0$/, ''), fresh };
}

export function inputToMinor({ int, frac }) {
  const whole = Number(int || '0');
  const cents = frac ? Number((frac + '00').slice(0, 2)) : 0;
  return whole * SCALE + cents;
}

export const isEmptyInput = ({ int, frac }) => int === '' && frac == null;

/**
 * Текст поля → сумма. Точка и запятая — дробная часть только там, где есть копейки; в остальных
 * случаях это разделители тысяч. Вставка из буфера («50 000.00») разбирается отдельно: две цифры
 * после последнего знака — копейки.
 */
export function parseAmountText(text, currency = 'UZS', lang = 'ru', { paste = false } = {}) {
  const s = String(text).replace(/[^\d.,]/g, '');
  const { group, decimal } = separators(lang);
  let cut = -1;
  if (paste) cut = s.search(/[.,]\d{1,2}$/);
  else if (hasCents(currency)) {
    cut = /[.,]/.test(group) ? s.indexOf(decimal) : s.search(/[.,]/);
    if (cut < 0 && /[.,]$/.test(s)) cut = s.length - 1; // на клавиатуре телефона может быть только «другой» знак
  }
  const digits = (v) => v.replace(/\D/g, '');
  const int = digits(cut < 0 ? s : s.slice(0, cut)).replace(/^0+(?=\d)/, '').slice(0, MAX_INT_DIGITS);
  const frac = hasCents(currency) && cut >= 0 ? digits(s.slice(cut + 1)).slice(0, fraction(currency)) : null;
  if (!int && frac == null) return EMPTY;
  return { int: int || '0', frac, fresh: false };
}

/** Только то, что набрал человек: цифры (пробелы между тысячами не считаются). */
export const significant = (text) => text.replace(/\D/g, '');

/** Место курсора в новом тексте: после стольких же знаков, сколько было до него. */
export function caretAt(text, { digits, afterDecimal }) {
  let pos = 0;
  for (let left = digits; pos < text.length && left > 0; pos++) if (/\d/.test(text[pos])) left--;
  return afterDecimal && pos < text.length ? pos + 1 : pos;
}

/**
 * Одна правка в поле. Стёрли пробел между тысячами — стираем цифру перед ним, иначе ⌫ «не работает».
 */
export function editAmount({ before, beforeText, text, caret, inputType, currency, lang }) {
  let head = text.slice(0, caret);
  const tail = text.slice(caret);
  let value = parseAmountText(text, currency, lang, { paste: inputType === 'insertFromPaste' });
  const same = value.int === before.int && value.frac === before.frac;
  if (same && inputType === 'deleteContentBackward' && text.length < beforeText.length) {
    head = head.replace(/\d(?=\D*$)/, '');
    value = parseAmountText(head + tail, currency, lang);
  }
  return { value, caret: { digits: significant(head).length, afterDecimal: value.frac != null && /[.,]$/.test(head) } };
}

/** «000»: 25 → 25 000. */
export function addThousand(input) {
  if (!Number(input.int) || input.frac != null || input.int.length + 3 > MAX_INT_DIGITS) return input;
  return { int: `${input.int}000`, frac: null, fresh: false };
}

/** Быстрые кнопки «+10K»: прибавляют к тому, что набрано. */
export function addToInput(input, deltaMinor, currency = 'UZS') {
  const base = input.fresh ? 0 : inputToMinor(input);
  const next = inputFromMinor(base + deltaMinor, currency, { fresh: false });
  return next.int.length > MAX_INT_DIGITS ? input : next;
}

/** Суммы быстрых кнопок под валюту. */
const QUICK = { UZS: [10_000, 50_000, 100_000], USD: [10, 50, 100], RUB: [100, 500, 1_000] };
export const quickAmounts = (currency) => (QUICK[currency] || QUICK.USD).map(toMinor);

function separators(lang) {
  const parts = new Intl.NumberFormat(localeFor(lang)).formatToParts(12345.6);
  return {
    group: parts.find((p) => p.type === 'group')?.value ?? ' ',
    decimal: parts.find((p) => p.type === 'decimal')?.value ?? ',',
  };
}

/** «1250000» → «1 250 000»; с копейками — «12,5» (запятая или точка — по языку). */
export function formatInput({ int, frac }, lang = 'ru') {
  const { group, decimal } = separators(lang);
  const intText = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return frac == null ? intText : `${intText}${decimal}${frac}`;
}
