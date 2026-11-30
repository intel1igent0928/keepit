import { fail } from './errors.js';
import { uid } from './ids.js';
import { isValidAmount } from './money.js';
import { todayISO } from './dates.js';
import { addTransaction, updateTransaction } from './ledger.js';
import { touch } from './state.js';

/**
 * Долги.
 *  iOwe      — я должен (взял в долг)
 *  owedToMe  — мне должны (дал в долг)
 *
 * affectsBalance: true  — деньги реально прошли через кошелёк при создании
 *                         (взял → кошелёк +, дал → кошелёк −);
 *                 false — «старый» долг, был до приложения, баланс не трогаем.
 * Раньше создание долга баланс не меняло, а возврат — менял: деньги появлялись «из воздуха».
 *
 * Возвраты — обычные операции с debtId и debtRole 'repayment': их видно в журнале, можно исправить.
 */

export function debtRepaid(state, debtId) {
  return state.transactions
    .filter((t) => t.debtId === debtId && t.debtRole === 'repayment')
    .reduce((s, t) => s + t.amount, 0);
}

export function debtRemaining(state, debt) {
  if (debt.writtenOff) return 0;
  return Math.max(0, debt.amount - debtRepaid(state, debt.id));
}

export function createDebt(state, input, now = new Date()) {
  if (!['iOwe', 'owedToMe'].includes(input.direction)) fail('invalid_type');
  if (!isValidAmount(input.amount)) fail('amount_invalid');
  if (!input.person?.trim()) fail('name_required');
  const date = input.date || todayISO(now);
  const debt = {
    id: uid(),
    direction: input.direction,
    person: input.person.trim(),
    amount: input.amount,
    date,
    dueDate: input.dueDate || null,
    note: input.note || '',
    affectsBalance: input.affectsBalance !== false,
    accountId: input.accountId || 'wallet',
    writtenOff: false,
    createdAt: now.toISOString(),
  };
  let next = { ...state, debts: [...state.debts, debt] };
  if (debt.affectsBalance) {
    next = addTransaction(next, {
      type: debt.direction === 'iOwe' ? 'income' : 'expense',
      amount: debt.amount, accountId: debt.accountId, categoryId: 'debt',
      debtId: debt.id, debtRole: 'principal', date, note: debt.note,
    }, now).state;
  }
  return { state: touch(next, now), debt };
}

/** Вернуть часть или весь долг. Больше остатка вернуть нельзя. */
export function repayDebt(state, debtId, { amount, date, accountId, note } = {}, now = new Date()) {
  const debt = state.debts.find((d) => d.id === debtId);
  if (!debt) fail('not_found');
  if (!isValidAmount(amount)) fail('amount_invalid');
  if (amount > debtRemaining(state, debt)) fail('exceeds_remaining', { debtId });
  return addTransaction(state, {
    type: debt.direction === 'iOwe' ? 'expense' : 'income',
    amount, accountId: accountId || debt.accountId, categoryId: 'debt',
    debtId, debtRole: 'repayment', date: date || todayISO(now), note: note || '',
  }, now);
}

/** Изменить долг. Если меняется сумма и долг влиял на баланс — меняется и исходная операция. */
export function updateDebt(state, debtId, patch, now = new Date()) {
  const debt = state.debts.find((d) => d.id === debtId);
  if (!debt) fail('not_found');
  const next = { ...debt, ...pick(patch, ['person', 'amount', 'dueDate', 'note']) };
  if (!isValidAmount(next.amount)) fail('amount_invalid');
  if (next.amount < debtRepaid(state, debtId)) fail('less_than_repaid');
  let s = { ...state, debts: state.debts.map((d) => (d.id === debtId ? next : d)) };
  const principal = s.transactions.find((t) => t.debtId === debtId && t.debtRole === 'principal');
  if (principal && principal.amount !== next.amount) {
    s = updateTransaction(s, principal.id, { amount: next.amount }, now).state;
  }
  return { state: touch(s, now), debt: next };
}

/** «Простить» / списать остаток без денег. */
export function writeOffDebt(state, debtId, now = new Date()) {
  return {
    state: touch({ ...state, debts: state.debts.map((d) => (d.id === debtId ? { ...d, writtenOff: true } : d)) }, now),
  };
}

/** Удалить долг целиком (ошибся при вводе) вместе с его операциями. Возвращает всё удалённое для «Отменить». */
export function deleteDebt(state, debtId, now = new Date()) {
  const debt = state.debts.find((d) => d.id === debtId);
  if (!debt) fail('not_found');
  const removedTxs = state.transactions.filter((t) => t.debtId === debtId);
  return {
    state: touch({
      ...state,
      debts: state.debts.filter((d) => d.id !== debtId),
      transactions: state.transactions.filter((t) => t.debtId !== debtId),
    }, now),
    removed: { debt, transactions: removedTxs },
  };
}

/** «Отменить» после deleteDebt. */
export function restoreDebt(state, removed, now = new Date()) {
  if (state.debts.some((d) => d.id === removed.debt.id)) return { state };
  const ids = new Set(state.transactions.map((t) => t.id));
  return {
    state: touch({
      ...state,
      debts: [...state.debts, removed.debt],
      transactions: [...state.transactions, ...removed.transactions.filter((t) => !ids.has(t.id))],
    }, now),
  };
}

export function debtsSummary(state) {
  const rows = state.debts.map((d) => {
    const repaid = debtRepaid(state, d.id);
    const remaining = debtRemaining(state, d);
    return { ...d, repaid, remaining, closed: remaining === 0 };
  });
  const open = rows.filter((d) => !d.closed);
  const sum = (list) => list.reduce((s, d) => s + d.remaining, 0);
  const iOwe = open.filter((d) => d.direction === 'iOwe');
  const owedToMe = open.filter((d) => d.direction === 'owedToMe');
  return { iOwe, owedToMe, closed: rows.filter((d) => d.closed), totalIOwe: sum(iOwe), totalOwedToMe: sum(owedToMe) };
}

const pick = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => keys.includes(k)));
