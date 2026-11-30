import { fail } from './errors.js';
import { addDays } from './dates.js';
import { sortTransactions } from './ledger.js';
import { getPeriod } from './period.js';
import { SCHEMA_VERSION, touch } from './state.js';

/**
 * Период со сдвигом: 0 — текущий, −1 — прошлый, +1 — следующий.
 * Для экрана «Операции»: ‹ 25 окт – 24 ноя ›.
 */
export function periodAt(state, todayIso, offset = 0) {
  let p = getPeriod(state, todayIso);
  for (let i = 0; i > offset; i--) p = getPeriod(state, addDays(p.start, -1));
  for (let i = 0; i < offset; i++) p = getPeriod(state, p.end);
  return p;
}

/**
 * Фильтр операций (5.3): период, тип, категория, счёт, поиск.
 * label(tx) — текст, по которому ищем (заметка + название категории на языке пользователя).
 */
export function filterTransactions(state, { from, to, type, categoryId, accountId, query } = {}, label = (tx) => tx.note || '') {
  const q = query?.trim().toLowerCase();
  return sortTransactions(state.transactions).filter((tx) => {
    if (from && tx.date < from) return false;
    if (to && tx.date >= to) return false;
    if (type && tx.type !== type) return false;
    if (categoryId && tx.categoryId !== categoryId) return false;
    if (accountId && tx.accountId !== accountId && tx.toAccountId !== accountId) return false;
    if (q && !label(tx).toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Группировка по дням с итогом дня (расходы и доходы). */
export function groupByDay(txs) {
  const out = [];
  for (const tx of txs) {
    if (out.at(-1)?.date !== tx.date) out.push({ date: tx.date, items: [], expense: 0, income: 0 });
    const day = out.at(-1);
    day.items.push(tx);
    if (tx.type === 'expense') day.expense += tx.amount;
    if (tx.type === 'income') day.income += tx.amount;
  }
  return out;
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV для Excel / Google Таблиц. rows — массив массивов; первая строка — заголовки. */
export const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

/** Резервная копия (5.7): всё состояние в JSON. */
export const exportBackup = (state) => JSON.stringify({ app: 'keepit', exportedAt: new Date().toISOString(), state }, null, 1);

/** Разбор файла резервной копии. Неверный файл → backup_invalid, данные не трогаем. */
export function parseBackup(text, now = new Date()) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail('backup_invalid');
  }
  const s = data?.app === 'keepit' ? data.state : null;
  const ok = s && s.schemaVersion === SCHEMA_VERSION && s.settings && Array.isArray(s.accounts)
    && ['transactions', 'incomePlans', 'recurring', 'dailyBudgets', 'templates', 'goals', 'debts', 'plannedPayments', 'events', 'skips']
      .every((k) => Array.isArray(s[k]));
  if (!ok) fail('backup_invalid');
  return touch(s, now);
}
