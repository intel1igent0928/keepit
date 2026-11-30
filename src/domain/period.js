import { addDays, diffDays, makeDate, parseISO } from './dates.js';

/**
 * Период бюджета — от выплаты до следующей выплаты.
 * Все расчёты (траты, платежи, «можно сегодня») ведутся внутри ОДНОГО периода.
 * Раньше часть считалась по календарному месяцу, часть — от зарплаты, и 1-го числа баланс скакал.
 *
 * Режимы:
 *  payday    — есть план дохода с днями выплат (зарплата, аванс + зарплата)
 *  allowance — студент: «дали деньги на N дней»
 *  month     — дохода по расписанию нет → календарный месяц
 */

export const activeIncomePlans = (state) => state.incomePlans.filter((p) => p.active !== false);

/** Даты выплат в месяце. День 31 в ноябре → 30-е (раньше зарплата 31-го в таких месяцах «не приходила»). */
export function payDatesInMonth(y, m, days) {
  return [...new Set(days.map((d) => makeDate(y, m, d)))].sort();
}

export function payDatesAround(todayIso, days, monthsBack = 1, monthsForward = 1) {
  const { y, m } = parseISO(todayIso);
  const out = [];
  for (let k = -monthsBack; k <= monthsForward; k++) out.push(...payDatesInMonth(y, m + k, days));
  return [...new Set(out)].sort();
}

function finalize(start, end, todayIso, mode, extra = {}) {
  return {
    start,
    end, // не включительно: день следующей выплаты
    mode,
    daysTotal: diffDays(end, start),
    daysLeft: Math.max(1, diffDays(end, todayIso)),
    daysElapsed: Math.max(1, diffDays(todayIso, start) + 1),
    ...extra,
  };
}

export function getPeriod(state, todayIso) {
  const days = activeIncomePlans(state).flatMap((p) => p.days || []);
  if (days.length) {
    const dates = payDatesAround(todayIso, days);
    const start = dates.filter((d) => d <= todayIso).pop();
    const end = dates.find((d) => d > todayIso);
    return finalize(start, end, todayIso, 'payday');
  }
  const allowance = state.settings?.allowance;
  if (allowance?.start && allowance?.days > 0) {
    const end = addDays(allowance.start, allowance.days);
    if (end > todayIso) return finalize(allowance.start, end, todayIso, 'allowance');
    // Срок «карманных» вышел — считаем, что живём одним днём, пока не добавят деньги.
    return finalize(allowance.start, addDays(todayIso, 1), todayIso, 'allowance', { expired: true });
  }
  const { y, m } = parseISO(todayIso);
  return finalize(makeDate(y, m, 1), makeDate(y, m + 1, 1), todayIso, 'month');
}

/** Предыдущий период — для сравнения «как в прошлый раз». */
export const previousPeriod = (state, period) => getPeriod(state, addDays(period.start, -1));
