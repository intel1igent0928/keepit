import { addDays, dayNumber, diffDays, minDate, todayISO, weekday } from '../domain/dates.js';
import { limitAt, limitSpending } from '../domain/insights.js';
import { formatMoney } from '../domain/money.js';
import { savingsBalance } from '../domain/savings.js';
import { spendingByCategory, totals } from '../domain/stats.js';
import { categoryName, translate } from '../i18n/index.js';

const TOP = 3;
const VARIANTS = 3;

/** Понедельник недели, в которую попадает день. */
export const weekStart = (iso) => addDays(iso, -((weekday(iso) + 6) % 7));

/**
 * «Итоги недели» (пн–вс) для сообщения бота — готовым текстом на языке пользователя:
 * сколько потрачено и как это к прошлой неделе, на что, сколько дней в лимите, сколько отложено
 * и в конце живая строчка по настроению недели (каждую неделю другая).
 */
export function buildWeek(state, start, todayIso = todayISO()) {
  const { lang, currency, startDate } = state.settings;
  const t = (key, params) => translate(lang, key, params);
  const money = (v) => formatMoney(v, currency, lang);
  const end = minDate(addDays(start, 7), addDays(todayIso, 1)); // не включая
  const spent = totals(state, start, end).expense;
  const before = totals(state, addDays(start, -7), start).expense;
  const lines = [t('week.spent', { amount: money(spent) })];
  if (before > 0 && spent !== before) {
    lines.push(t(spent < before ? 'week.less' : 'week.more', { amount: money(Math.abs(spent - before)) }));
  }

  const top = spendingByCategory(state, start, end).slice(0, TOP);
  if (top.length) {
    lines.push('', t('week.top'));
    for (const row of top) {
      const category = state.categories.find((c) => c.id === row.categoryId) || { id: row.categoryId };
      lines.push(`• ${categoryName(category, lang)} — ${money(row.amount)}`);
    }
  }

  const first = startDate && startDate > start ? startDate : start;
  const days = Math.max(0, diffDays(end, first));
  let ok = 0;
  for (let i = 0; i < days; i++) {
    const day = addDays(first, i);
    if (limitSpending(state, day) <= Math.max(0, limitAt(state, day))) ok++;
  }
  // Стартовый остаток копилки — не «отложил за неделю».
  const saved = savingsBalance(state, state.transactions.filter((x) => x.date >= start && x.date < end && x.categoryId !== 'opening'));
  lines.push('');
  if (days) lines.push(t('week.limit', { ok, days }));
  if (saved > 0) lines.push(t('week.saved', { amount: money(saved) }));

  const mood = !days || ok / days >= 0.7 ? 'good' : ok / days >= 0.4 ? 'mid' : 'hard';
  const variant = (Math.floor(dayNumber(start) / 7) % VARIANTS) + 1;
  lines.push('', t(`week.${mood}${variant}`));

  const empty = !state.transactions.some((x) => x.date >= start && x.date < end && x.categoryId !== 'opening');
  return { start, text: lines.join('\n').slice(0, 1500), empty };
}

/** Эта и прошлая неделя: отчёт уходит в понедельник, когда в приложении уже началась новая. */
export function buildWeeks(state, todayIso = todayISO()) {
  const current = weekStart(todayIso);
  return [addDays(current, -7), current].map((start) => buildWeek(state, start, todayIso));
}
