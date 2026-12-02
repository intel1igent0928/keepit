import { fail } from './errors.js';
import { uid } from './ids.js';
import { isISODate, todayISO } from './dates.js';
import { isValidAmount } from './money.js';
import { touch } from './state.js';
import { freeSavings, goalSaved } from './savings.js';

/**
 * Журнал операций — единственный источник правды о деньгах.
 * Баланс любого счёта = сумма его операций. Ничего не начисляется «виртуально».
 *
 * Типы:
 *  income   — деньги пришли на accountId
 *  expense  — деньги ушли с accountId
 *  transfer — accountId → toAccountId (например, кошелёк → копилка)
 *  allocate — внутри копилки: fromGoalId (null = свободные) → goalId (null = свободные); баланс не меняет
 */
export const TX_TYPES = ['income', 'expense', 'transfer', 'allocate'];

const EDITABLE = ['amount', 'date', 'accountId', 'toAccountId', 'categoryId', 'note', 'goalId', 'fromGoalId'];

export function accountBalance(state, accountId, transactions = state.transactions) {
  let sum = 0;
  for (const tx of transactions) {
    if (tx.type === 'income' && tx.accountId === accountId) sum += tx.amount;
    else if (tx.type === 'expense' && tx.accountId === accountId) sum -= tx.amount;
    else if (tx.type === 'transfer') {
      if (tx.accountId === accountId) sum -= tx.amount;
      if (tx.toAccountId === accountId) sum += tx.amount;
    }
  }
  return sum;
}

export function balances(state) {
  return Object.fromEntries(state.accounts.map((a) => [a.id, accountBalance(state, a.id)]));
}

export const findByPlanKey = (state, planKey) =>
  planKey ? state.transactions.find((t) => t.planKey === planKey) : undefined;

/** Проверяет весь журнал после изменения: счета без минуса, цели, долги. */
function validateLedger(state, transactions) {
  for (const acc of state.accounts) {
    if (!acc.allowNegative && accountBalance(state, acc.id, transactions) < 0) {
      fail('insufficient_funds', { accountId: acc.id });
    }
  }
  for (const g of state.goals) {
    if (goalSaved(state, g.id, transactions) < 0) fail('exceeds_goal', { goalId: g.id });
  }
  if (freeSavings(state, transactions) < 0) fail('exceeds_free_savings');
  for (const d of state.debts) {
    const repaid = transactions
      .filter((t) => t.debtId === d.id && t.debtRole === 'repayment')
      .reduce((s, t) => s + t.amount, 0);
    if (repaid > d.amount) fail('exceeds_remaining', { debtId: d.id });
  }
}

function validateShape(state, tx) {
  if (!TX_TYPES.includes(tx.type)) fail('invalid_type');
  if (!isValidAmount(tx.amount)) fail('amount_invalid');
  if (!isISODate(tx.date)) fail('date_invalid');
  const hasAccount = (id) => state.accounts.some((a) => a.id === id);
  if (!hasAccount(tx.accountId)) fail('account_not_found');
  if (tx.type === 'transfer') {
    if (!hasAccount(tx.toAccountId)) fail('account_not_found');
    if (tx.toAccountId === tx.accountId) fail('same_account');
  }
  if (tx.type === 'allocate' && (tx.goalId ?? null) === (tx.fromGoalId ?? null)) fail('same_goal');
}

/** Обычную трату или доход нельзя записать «на завтра» — только плановые пункты (у них есть planKey). */
function checkNotFuture(tx, now) {
  if (!tx.planKey && tx.date > todayISO(now)) fail('date_in_future');
}

/**
 * Добавить операцию. Если такая уже есть в журнале (тот же planKey или тот же id),
 * вторая НЕ создаётся (duplicate: true) — так исключены двойные списания
 * от двойного нажатия или повторного подтверждения. Лист ввода создаёт id заранее,
 * поэтому двойной тап по «Сохранить» тоже даёт одну запись.
 */
export function addTransaction(state, input, now = new Date()) {
  const existing = findByPlanKey(state, input.planKey) || (input.id && state.transactions.find((t) => t.id === input.id));
  if (existing) return { state, tx: existing, duplicate: true };
  const iso = now.toISOString();
  const tx = {
    id: input.id || uid(),
    type: input.type,
    amount: input.amount,
    accountId: input.accountId,
    toAccountId: input.toAccountId ?? null,
    categoryId: input.categoryId ?? null,
    goalId: input.goalId ?? null,
    fromGoalId: input.fromGoalId ?? null,
    debtId: input.debtId ?? null,
    debtRole: input.debtRole ?? null,
    planKey: input.planKey ?? null,
    note: input.note ?? '',
    date: input.date || todayISO(now),
    createdAt: iso,
    updatedAt: iso,
    // Откуда пришла: 'bot' — написана боту в чат («обед 50 тыс»). Поле есть только у таких.
    ...(input.source ? { source: input.source } : {}),
  };
  validateShape(state, tx);
  checkNotFuture(tx, now);
  const transactions = [...state.transactions, tx];
  validateLedger(state, transactions);
  return { state: touch({ ...state, transactions }, now), tx, duplicate: false };
}

/** Изменить сумму, дату, счёт, категорию, заметку. Ключ плана и связь с долгом не меняются. */
export function updateTransaction(state, id, patch, now = new Date()) {
  const old = state.transactions.find((t) => t.id === id);
  if (!old) fail('tx_not_found');
  const changes = Object.fromEntries(Object.entries(patch).filter(([k]) => EDITABLE.includes(k)));
  const tx = { ...old, ...changes, updatedAt: now.toISOString() };
  validateShape(state, tx);
  if (tx.date !== old.date) checkNotFuture(tx, now);
  const transactions = state.transactions.map((t) => (t.id === id ? tx : t));
  validateLedger(state, transactions);
  return { state: touch({ ...state, transactions }, now), tx };
}

/**
 * Удалить операцию. Возвращает удалённую — для кнопки «Отменить».
 * Если операция была подтверждением плана, пункт плана снова станет «ожидается».
 */
export function deleteTransaction(state, id, now = new Date()) {
  const removed = state.transactions.find((t) => t.id === id);
  if (!removed) fail('tx_not_found');
  const transactions = state.transactions.filter((t) => t.id !== id);
  validateLedger(state, transactions);
  return { state: touch({ ...state, transactions }, now), removed };
}

/** Вернуть удалённые операции (Отменить). */
export function restoreTransactions(state, txs, now = new Date()) {
  const ids = new Set(state.transactions.map((t) => t.id));
  const keys = new Set(state.transactions.map((t) => t.planKey).filter(Boolean));
  const toAdd = txs.filter((t) => !ids.has(t.id) && !(t.planKey && keys.has(t.planKey)));
  const transactions = [...state.transactions, ...toAdd];
  validateLedger(state, transactions);
  return { state: touch({ ...state, transactions }, now) };
}

/** Перевод кошелёк → копилка (или обратно). goalId — в какую цель / из какой цели. */
export function transfer(state, { from, to, amount, goalId = null, date, note }, now = new Date()) {
  return addTransaction(state, { type: 'transfer', accountId: from, toAccountId: to, amount, goalId, date, note }, now);
}

/** Перераспределить деньги внутри копилки между целями (null = свободные деньги). */
export function allocate(state, { fromGoalId = null, toGoalId = null, amount, accountId, date }, now = new Date()) {
  const savingsId = accountId || state.accounts.find((a) => a.type === 'savings')?.id;
  return addTransaction(state, { type: 'allocate', accountId: savingsId, fromGoalId, goalId: toGoalId, amount, date }, now);
}

/** Сортировка: новые сверху (по дате, затем по времени создания). */
export const sortTransactions = (txs) =>
  [...txs].sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1));
