import { accountBalance } from '../domain/ledger.js';
import { addDays, todayISO } from '../domain/dates.js';
import { uid } from '../domain/ids.js';
import { categoriesFor } from '../domain/categories.js';
import { EMPTY, inputFromMinor, inputToMinor } from './amountInput.js';

/**
 * Черновик листа «Операция» — то, что человек сейчас вводит.
 * id создаётся при открытии листа: повторное «Сохранить» с тем же id журнал не продублирует.
 */
const walletId = (state) => state.accounts.find((a) => a.type === 'wallet')?.id;
const savingsId = (state) => state.accounts.find((a) => a.type === 'savings')?.id;

export function newDraft(state, { type = 'expense', todayIso = todayISO() } = {}) {
  const draft = {
    id: uid(),
    editing: false,
    type,
    amount: EMPTY,
    categoryId: null,
    date: todayIso,
    accountId: walletId(state),
    toAccountId: null,
    goalId: null,
    note: '',
    planKey: null,
    debtId: null,
  };
  return withType(state, draft, type);
}

/** Смена вкладки Расход / Доход / Перевод: подставляем разумные счёт и категорию. */
export function withType(state, draft, type) {
  const next = { ...draft, type };
  if (type === 'transfer') {
    next.categoryId = null;
    if (!next.toAccountId || next.toAccountId === next.accountId) {
      next.accountId = walletId(state);
      next.toAccountId = savingsId(state);
    }
  } else {
    next.toAccountId = null;
    next.goalId = null;
    const options = categoriesFor(state, type);
    if (!options.some((c) => c.id === next.categoryId)) next.categoryId = options[0]?.id ?? null;
  }
  return next;
}

/** Перевод: поменять направление «Кошелёк → Копилка» ↔ «Копилка → Кошелёк». */
export const flipTransfer = (draft) => ({ ...draft, accountId: draft.toAccountId, toAccountId: draft.accountId, goalId: null });

export function draftFromTx(state, tx) {
  return {
    id: tx.id,
    editing: true,
    type: tx.type,
    amount: inputFromMinor(tx.amount, state.settings.currency), // выделена: новая сумма набирается сразу, без стирания
    categoryId: tx.categoryId,
    date: tx.date,
    accountId: tx.accountId,
    toAccountId: tx.toAccountId,
    goalId: tx.goalId,
    note: tx.note || '',
    planKey: tx.planKey,
    debtId: tx.debtId,
  };
}

/** Что уйдёт в журнал (для новой операции — всё; для правки — только изменяемые поля). */
export function draftToInput(draft) {
  const base = {
    amount: inputToMinor(draft.amount),
    date: draft.date,
    accountId: draft.accountId,
    note: draft.note.trim(),
  };
  if (draft.type === 'transfer') Object.assign(base, { toAccountId: draft.toAccountId, goalId: draft.goalId });
  else if (draft.type !== 'allocate' && !draft.debtId) base.categoryId = draft.categoryId;
  return draft.editing ? base : { ...base, id: draft.id, type: draft.type };
}

/**
 * Проверки до сохранения (3.5):
 *   error       — нельзя сохранить: сумма 0, дата в будущем;
 *   warnNegative — можно, но спросим «уйти в минус?» (кошелёк станет меньше нуля).
 * Остальное (копилка без минуса, цели, долги) проверяет сам журнал и вернёт понятную ошибку.
 */
export function checkDraft(state, draft, todayIso = todayISO()) {
  const amount = inputToMinor(draft.amount);
  if (!(amount > 0)) return { error: 'amount_invalid', warnNegative: false };
  if (!draft.planKey && draft.date > todayIso) return { error: 'date_in_future', warnNegative: false };

  const account = state.accounts.find((a) => a.id === draft.accountId);
  if (!account?.allowNegative || (draft.type !== 'expense' && draft.type !== 'transfer')) {
    return { error: null, warnNegative: false };
  }
  const before = accountBalance(state, account.id);
  const after = accountBalance(state, account.id, state.transactions.filter((t) => t.id !== draft.id)) - amount;
  return { error: null, warnNegative: after < 0 && after < before };
}

/** Чипы даты: Сегодня / Вчера / другая. */
export const dateChoice = (date, todayIso) =>
  date === todayIso ? 'today' : date === addDays(todayIso, -1) ? 'yesterday' : 'other';
