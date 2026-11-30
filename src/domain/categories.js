/**
 * Категории для листа ввода: сначала те, которыми пользовался недавно, потом остальные
 * в обычном порядке. Так частые траты («Обеды», «Транспорт») всегда под пальцем.
 */
export function categoriesFor(state, kind) {
  const lastUsed = new Map();
  for (const t of state.transactions) {
    if (!t.categoryId) continue;
    const prev = lastUsed.get(t.categoryId);
    if (!prev || t.createdAt > prev) lastUsed.set(t.categoryId, t.createdAt);
  }
  const list = state.categories.filter((c) => c.kind === kind && !c.hidden);
  const used = list.filter((c) => lastUsed.has(c.id)).sort((a, b) => (lastUsed.get(a.id) < lastUsed.get(b.id) ? 1 : -1));
  const rest = list.filter((c) => !lastUsed.has(c.id));
  return [...used, ...rest];
}

export const findCategory = (state, id) => state.categories.find((c) => c.id === id) || null;

/** Шаблон быстрой траты из операции: «сделать шаблоном» в истории. */
export function templateFromTransaction(state, tx) {
  const category = findCategory(state, tx.categoryId);
  return {
    name: tx.note || '',
    icon: category?.icon || '⚡',
    amount: tx.amount,
    categoryId: tx.categoryId || 'other',
    accountId: tx.accountId,
  };
}
