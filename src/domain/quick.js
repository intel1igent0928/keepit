import { fail } from './errors.js';
import { addTransaction } from './ledger.js';

/**
 * Быстрая трата по шаблону: «🍽 Обед 35 000» — одно нажатие = одна запись.
 * overrides — если сумма в этот раз другая.
 */
export function applyTemplate(state, templateId, overrides = {}, now = new Date()) {
  const tpl = state.templates.find((t) => t.id === templateId);
  if (!tpl) fail('not_found');
  return addTransaction(state, {
    type: 'expense',
    amount: overrides.amount ?? tpl.amount,
    accountId: overrides.accountId || tpl.accountId || 'wallet',
    categoryId: tpl.categoryId,
    note: overrides.note ?? tpl.name ?? '',
    date: overrides.date,
  }, now);
}
