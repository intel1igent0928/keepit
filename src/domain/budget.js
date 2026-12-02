import { fail } from './errors.js';
import { addDays, countDays, isWorkday, todayISO } from './dates.js';
import { accountBalance, addTransaction, findByPlanKey } from './ledger.js';
import { roundForCurrency } from './money.js';
import { getPeriod } from './period.js';
import { getPlanItems, pendingItems } from './plan.js';
import { debtsSummary } from './debts.js';
import { upcomingEvents } from './events.js';

/**
 * Цифры для главного экрана.
 *
 *   На руках            = баланс кошельков (факт из журнала)
 *   Обязательно         = неоплаченные платежи/взносы периода + автонакопление (если зарплата уже пришла)
 *                         + долги «я должен» со сроком в этом периоде + бюджеты событий (если отмечено)
 *   Резерв на каждый день = дневные бюджеты (обед/проезд) × оставшиеся дни
 *   Свободно            = На руках − Обязательно − Резерв
 *   Можно сегодня       = Свободно (на утро) ÷ дней до следующей выплаты
 *   Осталось сегодня    = Можно сегодня − уже потрачено сегодня
 */

const OBLIGATION_KINDS = ['recurring', 'installment', 'autosave'];
const OPEN_STATUSES = ['upcoming', 'due', 'overdue', 'snoozed'];

const dayMatches = (budget) => (iso) => budget.days === 'all' || isWorkday(iso);

export function getSummary(state, todayIso) {
  const period = getPeriod(state, todayIso);
  const items = getPlanItems(state, todayIso, period);
  const currency = state.settings.currency;

  const walletIds = state.accounts.filter((a) => a.type === 'wallet').map((a) => a.id);
  const isWallet = (id) => walletIds.includes(id);
  const wallet = walletIds.reduce((s, id) => s + accountBalance(state, id), 0);
  const savings = state.accounts.filter((a) => a.type === 'savings').reduce((s, a) => s + accountBalance(state, a.id), 0);

  const obligationItems = items.filter(
    (i) => OBLIGATION_KINDS.includes(i.kind) && OPEN_STATUSES.includes(i.status) && i.dueDate < period.end && i.amount > 0,
  );
  const obligations = obligationItems.reduce((s, i) => s + i.amount, 0);

  const debtsDueList = debtsSummary(state).iOwe.filter((d) => d.dueDate && d.dueDate < period.end);
  const debtsDue = debtsDueList.reduce((s, d) => s + d.remaining, 0);

  const eventsReserveList = upcomingEvents(state, todayIso, 400).filter(
    (e) => e.reserve && e.budget > 0 && e.nextDate < period.end,
  );
  const eventsReserve = eventsReserveList.reduce((s, e) => s + e.budget, 0);

  const todayTxs = state.transactions.filter((t) => t.date === todayIso && t.type === 'expense' && isWallet(t.accountId));
  const dailyCategoryIds = new Set(state.dailyBudgets.map((b) => b.categoryId));

  // Резерв на дневные бюджеты: завтра…конец периода полностью + сегодняшний остаток.
  let dailyReserve = 0;
  const dailyRows = state.dailyBudgets.map((b) => {
    const futureDays = countDays(addDays(todayIso, 1), period.end, dayMatches(b));
    const todayEligible = dayMatches(b)(todayIso);
    const spentToday = todayTxs.filter((t) => t.categoryId === b.categoryId && !t.planKey).reduce((s, t) => s + t.amount, 0);
    const todayLeft = todayEligible ? Math.max(0, b.amount - spentToday) : 0;
    const reserve = b.amount * futureDays + todayLeft;
    dailyReserve += reserve;
    return { ...b, today: todayEligible, spentToday, todayLeft, futureDays, reserve };
  });

  // Траты «сверх плана» за сегодня — то, что уменьшает лимит на сегодня.
  const spentToday = todayTxs
    .filter((t) => !t.planKey && !t.debtId && !dailyCategoryIds.has(t.categoryId))
    .reduce((s, t) => s + t.amount, 0);

  const free = wallet - obligations - debtsDue - eventsReserve - dailyReserve;
  const freeAtMorning = free + spentToday;
  const perDay = freeAtMorning > 0 ? roundForCurrency(Math.floor(freeAtMorning / period.daysLeft), currency, 'floor') : 0;
  const leftToday = perDay - spentToday;

  // Прогноз: если тратить «сверх плана» в том же темпе, сколько останется к выплате.
  const periodExtra = state.transactions
    .filter((t) => t.type === 'expense' && isWallet(t.accountId) && !t.planKey && !t.debtId && !dailyCategoryIds.has(t.categoryId)
      && t.date >= period.start && t.date <= todayIso)
    .reduce((s, t) => s + t.amount, 0);
  const avgPerDay = Math.round(periodExtra / period.daysElapsed);
  const forecast = roundForCurrency(freeAtMorning - avgPerDay * period.daysLeft, currency);

  return {
    period,
    currency,
    wallet,
    savings,
    obligations,
    obligationItems,
    debtsDue,
    debtsDueList,
    eventsReserve,
    eventsReserveList,
    dailyReserve,
    dailyRows,
    free,
    perDay,
    spentToday,
    leftToday,
    avgPerDay,
    forecast,
    leftover: leftoverSuggestion(state, todayIso, period, walletIds),
    pending: pendingItems(items),
    planItems: items,
  };
}

/**
 * «Остаток прошлого периода»: в первые дни после выплаты предлагаем перевести
 * в копилку то, что осталось с прошлого раза. Ключ `leftover:<начало периода>` — один раз за период.
 */
const LEFTOVER_DAYS = 3;
export const leftoverKey = (period) => `leftover:${period.start}`;

export function leftoverSuggestion(state, todayIso, period = getPeriod(state, todayIso), walletIds) {
  if (period.mode !== 'payday' || period.daysElapsed > LEFTOVER_DAYS) return null;
  const key = leftoverKey(period);
  if (state.skips.includes(key) || findByPlanKey(state, key)) return null;
  const ids = walletIds || state.accounts.filter((a) => a.type === 'wallet').map((a) => a.id);
  const before = state.transactions.filter((t) => t.date < period.start);
  const amount = ids.reduce((s, id) => s + accountBalance(state, id, before), 0);
  if (before.length === 0 || amount <= 0) return null;
  return { key, amount: roundForCurrency(amount, state.settings.currency, 'floor') };
}

/** Перевести остаток прошлого периода в копилку (можно поправить сумму). Повторно не сработает. */
export function saveLeftover(state, { amount, goalId = null } = {}, now = new Date()) {
  const todayIso = todayISO(now);
  const suggestion = leftoverSuggestion(state, todayIso);
  if (!suggestion) fail('plan_item_not_found');
  const savingsId = state.accounts.find((a) => a.type === 'savings')?.id;
  return addTransaction(state, {
    type: 'transfer', accountId: 'wallet', toAccountId: savingsId, amount: amount ?? suggestion.amount,
    goalId, planKey: suggestion.key, date: todayIso,
  }, now);
}
