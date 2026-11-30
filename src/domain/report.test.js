import { describe, expect, it } from 'vitest';
import { exportBackup, filterTransactions, groupByDay, parseBackup, periodAt, toCSV } from './report.js';
import { addTransaction } from './ledger.js';
import { createStore } from '../store/store.js';
import { createActions } from '../store/actions.js';
import { at, M, makeState } from './testkit.js';

function sample() {
  let s = makeState({
    incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(4_000_000), days: [25], active: true, accountId: 'wallet', categoryId: 'salary' }],
  });
  const add = (input, day) => { s = addTransaction(s, input, at(day)).state; };
  add({ type: 'income', amount: M(4_000_000), accountId: 'wallet', categoryId: 'salary', date: '2026-10-25' }, '2026-10-25');
  add({ type: 'expense', amount: M(30_000), accountId: 'wallet', categoryId: 'food', note: 'Пицца', date: '2026-11-20' }, '2026-11-20');
  add({ type: 'expense', amount: M(20_000), accountId: 'wallet', categoryId: 'transport', note: 'Такси', date: '2026-11-26' }, '2026-11-26');
  add({ type: 'expense', amount: M(15_000), accountId: 'wallet', categoryId: 'food', note: 'Кофе', date: '2026-11-26' }, '2026-11-26');
  add({ type: 'transfer', amount: M(100_000), accountId: 'wallet', toAccountId: 'savings', date: '2026-11-27' }, '2026-11-27');
  return s;
}

describe('5.3 операции: периоды, фильтры, экспорт', () => {
  it('листаем периоды от зарплаты до зарплаты', () => {
    const s = sample();
    expect(periodAt(s, '2026-11-30', 0)).toMatchObject({ start: '2026-11-25', end: '2026-12-25' });
    expect(periodAt(s, '2026-11-30', -1)).toMatchObject({ start: '2026-10-25', end: '2026-11-25' });
    expect(periodAt(s, '2026-11-30', 1)).toMatchObject({ start: '2026-12-25', end: '2027-01-25' });
  });

  it('фильтры: период, тип, категория, счёт, поиск', () => {
    const s = sample();
    const cur = { from: '2026-11-25', to: '2026-12-25' };
    expect(filterTransactions(s, cur).map((t) => t.note || t.type)).toEqual(['transfer', 'Кофе', 'Такси']);
    expect(filterTransactions(s, { ...cur, type: 'expense' })).toHaveLength(2);
    expect(filterTransactions(s, { categoryId: 'food' }).map((t) => t.note)).toEqual(['Кофе', 'Пицца']);
    expect(filterTransactions(s, { accountId: 'savings' })).toHaveLength(1); // перевод в копилку
    expect(filterTransactions(s, { query: 'такс' }).map((t) => t.note)).toEqual(['Такси']);
    const byCategory = filterTransactions(s, { query: 'транспорт' }, (t) => `${t.note} ${t.categoryId === 'transport' ? 'Транспорт' : ''}`);
    expect(byCategory).toHaveLength(1);
  });

  it('группировка по дням с итогами', () => {
    const days = groupByDay(filterTransactions(sample(), { from: '2026-11-26', to: '2026-11-27' }));
    expect(days).toEqual([expect.objectContaining({ date: '2026-11-26', expense: M(35_000), income: 0 })]);
  });

  it('CSV экранирует кавычки, запятые и переносы', () => {
    expect(toCSV([['Дата', 'Заметка'], ['2026-11-26', 'Кофе, "большой"\nс собой']]))
      .toBe('Дата,Заметка\r\n2026-11-26,"Кофе, ""большой""\nс собой"');
  });
});

describe('5.7 настройки: резервная копия и валюта', () => {
  it('экспорт → импорт возвращает те же данные', () => {
    const s = sample();
    const back = parseBackup(exportBackup(s), at('2026-11-30'));
    expect(back.transactions).toEqual(s.transactions);
    expect(back.incomePlans).toEqual(s.incomePlans);
  });

  it('битый или чужой файл не принимаем', () => {
    expect(() => parseBackup('не json')).toThrow('backup_invalid');
    expect(() => parseBackup(JSON.stringify({ app: 'other', state: {} }))).toThrow('backup_invalid');
    expect(() => parseBackup(JSON.stringify({ app: 'keepit', state: { schemaVersion: 2 } }))).toThrow('backup_invalid');
  });

  it('Баг #17: смена валюты не стирает данные — меняется только значок', () => {
    const store = createStore(sample());
    const actions = createActions(store, { clock: () => at('2026-11-30') });
    const before = store.get().transactions;
    actions.updateSettings({ currency: 'USD' });
    expect(store.get().settings.currency).toBe('USD');
    expect(store.get().transactions).toEqual(before);
  });
});
