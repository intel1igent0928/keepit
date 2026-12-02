import { addDays, diffDays } from './dates.js';
import { getSummary } from './budget.js';
import { getPeriod } from './period.js';
import { savingsSummary } from './savings.js';
import { spendingByCategory } from './stats.js';

/**
 * Карточки главной: неделя, серия в лимите, ближайшая цель, куда ушли деньги.
 * Всё считается из журнала — ничего не хранится отдельно.
 */

const walletIds = (state) => new Set(state.accounts.filter((a) => a.type === 'wallet').map((a) => a.id));

/**
 * Траты «из лимита» за день — ровно то, что уменьшает «Можно сегодня»:
 * расходы с кошелька без плановых платежей, долгов и дневных бюджетов (обеды, проезд).
 */
export function limitSpending(state, dayIso) {
  const wallets = walletIds(state);
  const daily = new Set(state.dailyBudgets.map((b) => b.categoryId));
  return state.transactions
    .filter((t) => t.date === dayIso && t.type === 'expense' && wallets.has(t.accountId) && !t.planKey && !t.debtId && !daily.has(t.categoryId))
    .reduce((s, t) => s + t.amount, 0);
}

/** Лимит дня, каким он был утром этого дня (по операциям до него). */
export function limitAt(state, dayIso) {
  const before = { ...state, transactions: state.transactions.filter((t) => t.date < dayIso) };
  return getSummary(before, dayIso).perDay;
}

/** Последние 7 дней: траты из лимита и лимит каждого дня. */
export function weekSpending(state, todayIso) {
  const start = state.settings.startDate || todayIso;
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(todayIso, i - 6);
    const active = date >= start;
    const spent = active ? limitSpending(state, date) : 0;
    const limit = active ? limitAt(state, date) : 0;
    return { date, spent, limit, active, over: active && spent > limit };
  });
}

/**
 * Серия: сколько дней подряд траты не выходили за лимит.
 * Сегодня считается, пока ещё в лимите; если сегодня перебрал — серия обнуляется.
 * Рекорд — самая длинная серия с начала пользования (не дальше 120 дней).
 */
export function limitStreak(state, todayIso, maxDays = 120) {
  const start = state.settings.startDate || todayIso;
  const span = Math.min(maxDays, diffDays(todayIso, start) + 1);
  if (span <= 0) return { current: 0, best: 0, todayOk: true };
  const ok = [];
  for (let i = span - 1; i >= 0; i--) {
    const date = addDays(todayIso, -i);
    ok.push(limitSpending(state, date) <= limitAt(state, date));
  }
  const todayOk = ok[ok.length - 1];
  let current = 0;
  for (let i = ok.length - 1; i >= 0 && ok[i]; i--) current++;
  let best = 0;
  let run = 0;
  for (const v of ok) {
    run = v ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best, todayOk };
}

/**
 * Ближайшая цель: незавершённая с ближайшим сроком; если сроков нет — та, что ближе всего к финишу.
 */
export function nearestGoal(state, todayIso) {
  const open = savingsSummary(state, todayIso).goals.filter((g) => g.remaining > 0);
  if (!open.length) return null;
  const withDeadline = open.filter((g) => g.deadline).sort((a, b) => (a.deadline < b.deadline ? -1 : 1));
  return withDeadline[0] || [...open].sort((a, b) => b.pct - a.pct)[0];
}

/** Куда ушли деньги в текущем периоде: топ категорий и их доля. */
export function topCategories(state, todayIso, n = 3) {
  const period = getPeriod(state, todayIso);
  const rows = spendingByCategory(state, period.start, period.end);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return {
    total,
    rows: rows.slice(0, n).map((r) => ({ ...r, share: total > 0 ? r.amount / total : 0 })),
  };
}
