import { diffDays, parseISO } from './dates.js';

const savingsIds = (state) => new Set(state.accounts.filter((a) => a.type === 'savings').map((a) => a.id));

/**
 * Сколько денег копилки «лежит» в цели.
 * Пополнения/снятия с goalId и перераспределения (type 'allocate') — всё из журнала.
 */
export function goalSaved(state, goalId, transactions = state.transactions) {
  const sav = savingsIds(state);
  let sum = 0;
  for (const tx of transactions) {
    if (tx.type === 'allocate') {
      if (tx.goalId === goalId) sum += tx.amount;
      if (tx.fromGoalId === goalId) sum -= tx.amount;
      continue;
    }
    if (tx.goalId !== goalId) continue;
    if (tx.type === 'transfer') {
      if (sav.has(tx.toAccountId)) sum += tx.amount;
      if (sav.has(tx.accountId)) sum -= tx.amount;
    } else if (sav.has(tx.accountId)) {
      sum += tx.type === 'income' ? tx.amount : -tx.amount;
    }
  }
  return sum;
}

export function savingsBalance(state, transactions = state.transactions) {
  const sav = savingsIds(state);
  let sum = 0;
  for (const tx of transactions) {
    if (tx.type === 'income' && sav.has(tx.accountId)) sum += tx.amount;
    else if (tx.type === 'expense' && sav.has(tx.accountId)) sum -= tx.amount;
    else if (tx.type === 'transfer') {
      if (sav.has(tx.toAccountId)) sum += tx.amount;
      if (sav.has(tx.accountId)) sum -= tx.amount;
    }
  }
  return sum;
}

/** Деньги копилки, не привязанные ни к одной (существующей) цели. Удалил цель — её деньги стали свободными. */
export function freeSavings(state, transactions = state.transactions) {
  const inGoals = state.goals.reduce((s, g) => s + goalSaved(state, g.id, transactions), 0);
  return savingsBalance(state, transactions) - inGoals;
}

/** Сколько откладывать в месяц, чтобы успеть к сроку. */
export function monthlyNeeded(remaining, deadline, todayIso) {
  if (!deadline || remaining <= 0) return 0;
  if (diffDays(deadline, todayIso) <= 0) return remaining;
  // Сколько месяцев «перешагнём» до срока = сколько раз успеем отложить. 30.11 → 30.05 = 6.
  const a = parseISO(todayIso);
  const b = parseISO(deadline);
  const months = Math.max(1, (b.y - a.y) * 12 + (b.m - a.m));
  return Math.ceil(remaining / months);
}

export function savingsSummary(state, todayIso) {
  const goals = state.goals.map((g) => {
    const saved = goalSaved(state, g.id);
    const remaining = Math.max(0, g.target - saved);
    return {
      ...g,
      saved,
      remaining,
      pct: g.target > 0 ? Math.min(100, Math.round((saved / g.target) * 100)) : 0,
      monthlyNeeded: monthlyNeeded(remaining, g.deadline, todayIso),
    };
  });
  return { balance: savingsBalance(state), free: freeSavings(state), goals };
}
