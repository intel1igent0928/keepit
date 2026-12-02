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

/**
 * Подсказки для «Быстрых трат»: траты, которые повторялись (та же категория, сумма и подпись)
 * хотя бы дважды за последние 60 дней и ещё не стали быстрыми. Самые частые — первыми.
 */
export function suggestTemplates(state, todayIso, limit = 4) {
  const since = shiftIso(todayIso, -60);
  const groups = new Map();
  for (const tx of state.transactions) {
    if (tx.type !== 'expense' || tx.planKey || tx.debtId || tx.date < since) continue;
    const note = (tx.note || '').trim();
    const key = `${tx.categoryId}|${tx.amount}|${note.toLowerCase()}`;
    const g = groups.get(key) || { categoryId: tx.categoryId, amount: tx.amount, name: note, count: 0, last: '' };
    g.count += 1;
    if (tx.date > g.last) g.last = tx.date;
    groups.set(key, g);
  }
  const taken = new Set(state.templates.map((t) => `${t.categoryId}|${t.amount}`));
  return [...groups.values()]
    .filter((g) => g.count >= 2 && !taken.has(`${g.categoryId}|${g.amount}`))
    .sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : -1))
    .slice(0, limit)
    .map(({ categoryId, amount, name, count }) => ({ categoryId, amount, name, count }));
}

function shiftIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}
