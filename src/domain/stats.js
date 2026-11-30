import { addDays } from './dates.js';
import { getPeriod, previousPeriod } from './period.js';

/** Настоящая трата: расход, не связанный с долгом (возврат долга — не «потратил на еду»). */
export const isSpending = (tx) => tx.type === 'expense' && !tx.debtId;
/** Стартовый остаток из онбординга — не заработок. */
export const isEarning = (tx) => tx.type === 'income' && !tx.debtId && tx.categoryId !== 'opening';

const inRange = (tx, from, toExclusive) => tx.date >= from && tx.date < toExclusive;

export function spendingByCategory(state, from, toExclusive) {
  const map = new Map();
  for (const tx of state.transactions) {
    if (!isSpending(tx) || !inRange(tx, from, toExclusive)) continue;
    const key = tx.categoryId || 'other';
    const row = map.get(key) || { categoryId: key, amount: 0, count: 0 };
    row.amount += tx.amount;
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export function totals(state, from, toExclusive) {
  let income = 0;
  let expense = 0;
  for (const tx of state.transactions) {
    if (!inRange(tx, from, toExclusive)) continue;
    if (isEarning(tx)) income += tx.amount;
    else if (isSpending(tx)) expense += tx.amount;
  }
  return { income, expense, net: income - expense };
}

/**
 * Сравнение с прошлым периодом «день в день»: сколько потрачено за первые N дней
 * этого периода и за те же N дней прошлого. Раньше карточка сравнения не работала вообще.
 */
export function comparePeriods(state, todayIso) {
  const period = getPeriod(state, todayIso);
  const prev = previousPeriod(state, period);
  const n = period.daysElapsed;
  const current = totals(state, period.start, addDays(todayIso, 1)).expense;
  const prevEnd = addDays(prev.start, Math.min(n, prev.daysTotal));
  const previous = totals(state, prev.start, prevEnd).expense;
  const hasHistory = state.transactions.some((t) => t.date < period.start);
  return {
    current,
    previous,
    diffPct: hasHistory && previous > 0 ? Math.round(((current - previous) / previous) * 100) : null,
  };
}
