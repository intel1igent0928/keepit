/**
 * Даты операций храним строкой «YYYY-MM-DD» (местная дата, без часового пояса).
 * Вся арифметика — через номер дня, поэтому нет сдвигов из-за UTC и перехода на летнее время.
 */
const pad = (n) => String(n).padStart(2, '0');
const DAY_MS = 86400000;

export const isISODate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const todayISO = (now = new Date()) => toISODate(now);

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function dayNumber(iso) {
  const { y, m, d } = parseISO(iso);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDayNumber(n) {
  const dt = new Date(n * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const addDays = (iso, n) => fromDayNumber(dayNumber(iso) + n);

/** a − b в днях. */
export const diffDays = (a, b) => dayNumber(a) - dayNumber(b);

/** m — месяц 1..12. */
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Дата по году, месяцу и дню. Месяц может «перелезать» (13 → январь след. года),
 * а день обрезается до конца месяца: 31-е в ноябре → 30-е.
 */
export function makeDate(y, m, day) {
  const dt = new Date(Date.UTC(y, m - 1, 1));
  const yy = dt.getUTCFullYear();
  const mm = dt.getUTCMonth() + 1;
  return `${yy}-${pad(mm)}-${pad(Math.min(Math.max(1, day), daysInMonth(yy, mm)))}`;
}

/** «2026-11» — месяц с 1, а не с 0, как было в старой версии. */
export const monthKey = (iso) => iso.slice(0, 7);

export const weekday = (iso) => new Date(dayNumber(iso) * DAY_MS).getUTCDay();

export const isWorkday = (iso) => {
  const w = weekday(iso);
  return w !== 0 && w !== 6;
};

/** Сколько дней в [from, toExclusive) удовлетворяет условию. */
export function countDays(from, toExclusive, predicate = () => true) {
  let count = 0;
  for (let n = dayNumber(from); n < dayNumber(toExclusive); n++) {
    if (predicate(fromDayNumber(n))) count++;
  }
  return count;
}

export const minDate = (a, b) => (a < b ? a : b);
export const maxDate = (a, b) => (a > b ? a : b);
